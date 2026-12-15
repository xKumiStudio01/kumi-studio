import { useState } from 'react'
import { allSequences, openInfo, sequenceDuration, shownSequences } from '../../../shared/sequences'
import { closeSequence, deleteSequence, nestSequence, newSequence, openSequence, renameSequence } from '../actions'
import { openMenu } from '../menu'
import { setState, useStore } from '../store'
import { formatDuration } from '../time'

// The row above the timeline: one tab per sequence. Click a tab to open that sequence,
// double-click its name to rename it, + for a new one. The × on a tab CLOSES the tab and keeps
// the sequence (it stays in the Media tab, where a double-click opens it again): it used to
// delete the sequence, and an owner who only wanted a shorter row lost a cut that way. Deleting
// is in the right-click menu, here and in the Media tab, and asks first.
export function SequenceTabs() {
  const project = useStore((s) => s.project)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [text, setText] = useState('')
  const all = allSequences(project)
  const tabs = shownSequences(project)
  const away = all.length - tabs.length
  const open = openInfo(project).id
  const lastTab = 'This is the only tab left'
  const remove = (s: { id: string; name: string }) => {
    if (confirm(`Delete the sequence "${s.name}" for good? Its timeline is removed; the media files stay in the project.\n\nTo only put it away, close its tab instead: it stays in the Media tab.`)) tell(() => deleteSequence({ id: s.id }))
  }
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }
  const finish = (id: string) => {
    const name = text.trim()
    setRenaming(null)
    if (name) tell(() => renameSequence({ id, name }))
  }
  return (
    <div className="seq-tabs">
      <span className="seq-label">Sequences</span>
      {tabs.map((s) => (
        <div
          key={s.id}
          className={`seq-tab ${s.id === open ? 'on' : ''}`}
          onClick={() => s.id !== open && tell(() => openSequence({ id: s.id }))}
          onDoubleClick={() => {
            setRenaming(s.id)
            setText(s.name)
          }}
          onContextMenu={(e) =>
            openMenu(e, [
              { title: s.name },
              { label: 'Open it', disabled: s.id === open, run: () => openSequence({ id: s.id }) },
              {
                label: 'Rename…',
                run: () => {
                  setRenaming(s.id)
                  setText(s.name)
                }
              },
              {
                label: 'Make a copy',
                run: () => {
                  if (s.id !== open) openSequence({ id: s.id })
                  newSequence({ copy: true })
                }
              },
              { label: 'Put it in the open sequence at the playhead', disabled: s.id === open, why: s.id === open ? 'This is the open sequence' : undefined, run: () => nestSequence({ sequence: s.id }) },
              { label: 'Close this tab (it stays in Media)', disabled: tabs.length < 2, why: tabs.length < 2 ? lastTab : 'The sequence is kept. Double-click it in the Media tab to open it again.', run: () => tell(() => closeSequence({ id: s.id })) },
              'sep',
              { label: 'Delete this sequence…', danger: true, disabled: all.length < 2, why: all.length < 2 ? 'A project needs at least one sequence' : undefined, run: () => remove(s) }
            ])
          }
          title={`${s.name} · ${s.settings.width}×${s.settings.height} · ${s.settings.fps} fps · ${formatDuration(sequenceDuration(s))}\n${s.id === open ? 'This is the sequence you are working in.' : 'Click to open it.'} Double-click to rename it.`}
        >
          {renaming === s.id ? (
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={() => finish(s.id)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') finish(s.id)
                else if (e.key === 'Escape') setRenaming(null)
              }}
            />
          ) : (
            <span className="seq-name">{s.name}</span>
          )}
          {tabs.length > 1 && renaming !== s.id && (
            <button
              className="seq-x"
              title={'Close this tab. The sequence is kept: double-click it in the Media tab to open it again.\n(To delete a sequence, right-click its tab.)'}
              onClick={(e) => {
                e.stopPropagation()
                tell(() => closeSequence({ id: s.id }))
              }}
            >
              ×
            </button>
          )}
        </div>
      ))}
      <button className="seq-add" onClick={() => tell(() => newSequence({}))} title="A new, empty sequence with the same size and frame rate. All sequences share the project's media.">
        + New
      </button>
      <button className="seq-add" onClick={() => tell(() => newSequence({ copy: true }))} title="A copy of this sequence to try another cut in, leaving this one as it is">
        + Copy of this one
      </button>
      {away > 0 && (
        <button
          className="seq-add seq-away"
          title={'Sequences whose tab is closed. They are kept, and listed in the Media tab too.\nClick to choose one to open.'}
          onClick={(e) =>
            openMenu(e, [
              { title: 'Open a closed sequence' },
              ...all.filter((s) => s.closed).map((s) => ({ label: s.name, why: `${formatDuration(sequenceDuration(s))} long. It opens in a tab again.`, run: () => tell(() => openSequence({ id: s.id })) }))
            ])
          }
        >
          {away} closed ▾
        </button>
      )}
      {all.length > 1 && <span className="muted small seq-hint">To use one sequence inside another, drag it from the Media tab onto the timeline.</span>}
    </div>
  )
}
