import { useState } from 'react'
import { Note, noteUnanswered, noteWaiting } from '../../../shared/project'
import { activeRules, Rule, sameRule } from '../../../shared/rules'
import { addRule, deleteNote, removeRule, sendNotes, updateNote, updateRule } from '../actions'
import { engine, mediaUrl } from '../engine'
import { setState, useStore, noAi } from '../store'
import { formatTC } from '../time'

const NO_NOTES: Note[] = []

// what went wrong, in the status line (a rule without words, a rule said twice ...)
const tell = (e: unknown) => setState({ status: String((e as Error)?.message || e) })

// Rules for every video: what the AI should remember from one video to the next. A note is about
// one frame of one video; a rule is kept with the editor and handed to the AI every time it works.
function Rules() {
  const rules = useStore((s) => s.rules)
  const [open, setOpen] = useState<boolean | null>(null) // null = open as soon as there is a rule
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const shown = open ?? rules.length > 0
  const on = activeRules(rules).length
  const add = () => {
    if (!text.trim()) return
    try {
      addRule({ text })
      setText('')
    } catch (e) {
      tell(e)
    }
  }
  const saveEdit = () => {
    if (!editing) return
    try {
      if (editing.text.trim()) updateRule({ id: editing.id, text: editing.text })
      setEditing(null)
    } catch (e) {
      tell(e)
    }
  }
  const row = (r: Rule, i: number) => (
    <div key={r.id} className={`rule ${r.off ? 'off' : ''}`} data-rule={r.id}>
      <input
        type="checkbox"
        checked={!r.off}
        onChange={(e) => updateRule({ id: r.id, on: e.target.checked })}
        title={r.off ? 'Switched off: the AI is not told this. Tick to switch it on again.' : 'The AI is told this every time. Untick to switch it off without losing it.'}
      />
      {editing?.id === r.id ? (
        <input
          className="rule-edit"
          autoFocus
          value={editing.text}
          onChange={(e) => setEditing({ id: r.id, text: e.target.value })}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') saveEdit()
            else if (e.key === 'Escape') setEditing(null)
          }}
          onBlur={saveEdit}
        />
      ) : (
        <span className="rule-text" onClick={() => setEditing({ id: r.id, text: r.text })} title={`Click to change the words.${r.from === 'note' ? ' Kept from a note.' : r.from === 'ai' ? ' Written down by the AI when you asked it to remember.' : ''}${r.added ? ` Since ${r.added}.` : ''}`}>
          <span className="rule-n">{i + 1}.</span> {r.text}
        </span>
      )}
      <button className="chip" title="Take this rule away" onClick={() => removeRule(r.id)}>
        ×
      </button>
    </div>
  )
  return (
    <div className={`rules ${shown ? 'open' : ''}`}>
      <button className="rules-head" onClick={() => setOpen(!shown)} title="What the AI should remember from one video to the next">
        <span>{shown ? '▾' : '▸'} Rules for every video</span>
        <span className="muted">{rules.length ? (on === rules.length ? `${on}` : `${on} of ${rules.length} on`) : 'none yet'}</span>
      </button>
      {shown && (
        <div className="rules-body">
          <div className="rules-why">
            A note is about one moment of one video. A rule is remembered: the AI reads these every time it works in the editor, on any project.
            For example: Captions are always yellow. They are kept with the editor on this computer, not in the project file.
          </div>
          {rules.map(row)}
          <div className="rule-add">
            <input
              value={text}
              placeholder="Add a rule"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') add()
              }}
            />
            <button disabled={!text.trim()} onClick={add}>
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// Notes pinned to frames. The user adds them from the viewer (the Note button);
// the AI reads them, fixes what they ask for, and writes a reply.
export function NotesPanel() {
  const notes = useStore((s) => s.project.notes) || NO_NOTES
  const rules = useStore((s) => s.rules)
  const fps = useStore((s) => s.project.settings.fps)
  const file = useStore((s) => s.file)
  const dir = file ? file.replace(/[\\/][^\\/]*$/, '') : null
  const listening = useStore((s) => s.aiListening)
  const agent = useStore((s) => s.agent)
  const none = useStore(noAi)
  const helperName = agent.helper === 'claude' ? 'Claude Code' : agent.helper === 'codex' ? 'Codex' : null
  const live = listening || !!helperName
  const queuedIds = useStore((s) => s.notesQueued)
  const hold = agent.send !== 'now'
  const to = listening ? 'the AI in your chat' : helperName
  const waiting = notes.filter((n) => noteWaiting(n) && !queuedIds.includes(n.id))
  const unanswered = notes.filter((n) => noteUnanswered(n) && !queuedIds.includes(n.id))
  const send = (a: Parameters<typeof sendNotes>[0]) => {
    try {
      sendNotes(a)
    } catch (err) {
      tell(err)
    }
  }

  return (
    <div className="notes-list">
      <div className="notes-top">
        <button onClick={() => setState({ noteMode: true })} title="N">
          ◯ Add a note at the playhead
        </button>
      </div>
      {/* (rules are what an AI is told: with no AI here and none written, the list would only be in the way) */}
      {!(none && rules.length === 0) && <Rules />}
      <div className={`watch ${live ? 'on' : ''}`}>
        {live && hold ? (
          <span>
            ● Notes wait here while you go through the edit. <b>Send notes</b> hands them to {to} together
            {agent.busy && !listening ? ' (it is working now; what you send goes next)' : ''}.
          </span>
        ) : listening ? (
          <span>● The AI in your chat is watching. New notes go to it right away.</span>
        ) : helperName ? (
          <span>
            ● New notes go straight to {helperName}
            {agent.busy ? ' (working now; more notes wait their turn)' : ''}.
          </span>
        ) : none ? (
          <span>No AI is connected, so notes stay here as your own list of things to fix. Press Done on one when you have dealt with it.</span>
        ) : (
          <span>
            Notes are not being sent to an AI. In the Working with AI panel, set “New notes go to” to Claude Code or Codex; then leave your notes
            and send them together when you have been through the edit.
          </span>
        )}
        {live && waiting.length > 0 && (
          <button className="primary send-notes" onClick={() => send({})} title={`Hand ${waiting.length === 1 ? 'the note that is waiting' : `all ${waiting.length} waiting notes`} to ${to}. It reads ${waiting.length === 1 ? 'it' : 'them all'} and the whole timeline first, then works through ${waiting.length === 1 ? 'it' : 'them'}.`}>
            Send {waiting.length === 1 ? '1 note' : `${waiting.length} notes`} to {to}
          </button>
        )}
        {live && unanswered.length > 0 && (
          <button className="chip send-again" onClick={() => send({ unanswered: true })} title="These were handed to the AI and no answer came back (it was stopped, or it could not finish). Send them once more.">
            Send again: {unanswered.length} without an answer
          </button>
        )}
      </div>
      {notes.length === 0 && (
        <div className="empty">
          No notes yet. Stop on a frame, press <b>N</b>, circle what is wrong and type what should change.{' '}
          {none ? 'They are kept with the project as your list of things to fix.' : 'The AI reads these notes and answers each one.'}
        </div>
      )}
      {notes.map((n, i) => {
        const kept = rules.some((r) => sameRule(r.text, n.text))
        return (
          <div key={n.id} className={`note ${n.resolved ? 'done' : ''}`} onClick={() => engine.seek(n.time)} title="Click to go to this frame">
            <div className="note-head">
              <span className="note-badge">{i + 1}</span>
              <span className="tc">{formatTC(n.time, fps)}</span>
              {n.author === 'ai' && <span className="tag">from the AI</span>}
              {n.resolved && <span className="tag ok">done</span>}
              <span className="grow" />
              {n.author !== 'ai' && !(none && !kept) && (
                <button
                  className={`chip keep ${kept ? 'on' : ''}`}
                  disabled={kept}
                  title={kept ? 'This is one of your rules for every video (the list is at the top of this tab).' : 'Keep these words as a rule for every video: the AI will read them every time, not only for this note.'}
                  onClick={(e) => {
                    e.stopPropagation()
                    try {
                      addRule({ text: n.text, from: 'note' })
                    } catch (err) {
                      tell(err)
                    }
                  }}
                >
                  {kept ? '✓ A rule' : 'Remember'}
                </button>
              )}
              <button
                className="chip"
                onClick={(e) => {
                  e.stopPropagation()
                  updateNote(n.id, { resolved: !n.resolved })
                }}
              >
                {n.resolved ? 'Reopen' : 'Done'}
              </button>
              <button
                className="chip"
                title="Delete this note"
                onClick={(e) => {
                  e.stopPropagation()
                  deleteNote(n.id)
                }}
              >
                ×
              </button>
            </div>
            {/* (where the note is on its way to an AI, on a line of its own: the row above is full.
                With no AI on this computer a note is only the owner's own list, and nothing shows.) */}
            {!none && (queuedIds.includes(n.id) || noteWaiting(n) || noteUnanswered(n)) && (
              <div className="note-way">
                {queuedIds.includes(n.id) ? (
                  <span className="tag going" title="Sent. The AI picks it up as soon as it has finished what it is doing.">going next</span>
                ) : noteWaiting(n) ? (
                  <span className="tag waiting" title="Not handed to an AI yet. It goes with Send notes.">waiting</span>
                ) : (
                  <span className="tag" title="Handed to the AI. Its reply shows under the note when it comes.">sent, no answer yet</span>
                )}
                {live && noteWaiting(n) && !queuedIds.includes(n.id) && waiting.length > 1 && (
                  <button
                    className="send-one"
                    title={`Hand only this note to ${to} now; the others keep waiting.`}
                    onClick={(e) => {
                      e.stopPropagation()
                      send({ ids: [n.id] })
                    }}
                  >
                    Send only this one
                  </button>
                )}
              </div>
            )}
            <div className="note-body">
              {n.image && dir && <img src={mediaUrl(`${dir}/${n.image}`)} alt="" />}
              <div className="note-text">{n.text}</div>
            </div>
            {n.reply && (
              <div className="note-reply">
                <b>Reply:</b> {n.reply}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
