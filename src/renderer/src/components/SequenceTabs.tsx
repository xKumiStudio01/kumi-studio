import { useState } from 'react'
import { allSequences, openInfo, sequenceDuration } from '../../../shared/sequences'
import { deleteSequence, nestSequence, newSequence, openSequence, renameSequence } from '../actions'
import { openMenu } from '../menu'
import { setState, useStore } from '../store'
import { formatDuration } from '../time'

// The row above the timeline: one tab per sequence. Click a tab to open that sequence,
// double-click its name to rename it, + for a new one.
export function SequenceTabs() {
  const project = useStore((s) => s.project)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [text, setText] = useState('')
  const all = allSequences(project)
  const open = openInfo(project).id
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
      {all.map((s) => (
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
              'sep',
              { label: 'Delete this sequence', danger: true, disabled: all.length < 2, why: all.length < 2 ? 'A project needs at least one sequence' : undefined, run: () => deleteSequence({ id: s.id }) }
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
          {all.length > 1 && renaming !== s.id && (
            <button
              className="seq-x"
              title="Delete this sequence (the media stays in the project)"
              onClick={(e) => {
                e.stopPropagation()
                if (confirm(`Delete the sequence "${s.name}"? Its timeline is removed; the media files stay in the project.`)) tell(() => deleteSequence({ id: s.id }))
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
      {all.length > 1 && <span className="muted small seq-hint">To use one sequence inside another, drag it from the Media tab onto the timeline.</span>}
    </div>
  )
}
