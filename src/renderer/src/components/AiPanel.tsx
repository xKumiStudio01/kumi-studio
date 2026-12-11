import { useEffect, useRef, useState } from 'react'
import { answerQuestion } from '../actions'
import { ActivityItem, noAi, Question, setState, useStore } from '../store'
import { activeRules } from '../../../shared/rules'

const NAMES = { claude: 'Claude Code', codex: 'Codex' } as const

const ICON: Record<ActivityItem['kind'], string> = { ai: '🤖', action: '▸', change: '✎', question: '?', answer: '↩', note: '◯' }
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function QuestionCard({ q }: { q: Question }) {
  const [text, setText] = useState('')
  const send = () => {
    if (text.trim()) answerQuestion(q.id, text.trim())
  }
  return (
    <div className="ask">
      <div className="ask-title">The AI is asking</div>
      <div className="ask-text">{q.text}</div>
      {q.options.length > 0 && (
        <div className="ask-options">
          {q.options.map((o) => (
            <button key={o} className="primary" onClick={() => answerQuestion(q.id, o)}>
              {o}
            </button>
          ))}
        </div>
      )}
      <div className="ask-free">
        <input
          value={text}
          placeholder={q.options.length ? 'Or type your own answer' : 'Type your answer'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button disabled={!text.trim()} onClick={send}>
          Send
        </button>
      </div>
    </div>
  )
}

// What the AI is doing on this project, its questions, and a rough token count.
export function AiPanel() {
  const activity = useStore((s) => s.activity)
  const questions = useStore((s) => s.questions)
  const usage = useStore((s) => s.usage)
  const listening = useStore((s) => s.aiListening)
  const agent = useStore((s) => s.agent)
  const rulesOn = useStore((s) => activeRules(s.rules).length)
  const none = useStore(noAi)
  const feedRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = feedRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [activity.length])

  const tokens = usage.textTokens + usage.imageTokens

  useEffect(() => {
    window.api.getAgent().then((a) => setState({ agent: a, agentLoaded: true }))
  }, [])
  const pick = async (kind: 'off' | 'claude' | 'codex') => setState({ agent: await window.api.setAiHelper(kind) })

  return (
    <div className={`panel ai ${questions.length ? 'asking' : ''}`}>
      <div className="panel-head">
        <span>Working with AI</span>
        <span className={listening || agent.busy ? 'ok' : 'muted'}>
          {agent.busy ? `● ${NAMES[agent.busy]} is working` : listening ? '● watching for notes' : none ? 'not connected' : usage.calls ? 'connected' : 'idle'}
        </span>
      </div>
      {none && (
        <div className="ai-none">
          <b>No AI is connected, and you do not need one.</b>
          <p>Everything in the editor works by hand: cutting, titles, captions, color, sound and export.</p>
          <p>
            If you would like one to help with an edit later, install Claude Code or Codex and it will show up here. The guide that came with the
            editor says how to connect it.
          </p>
          <button onClick={() => setState({ rightTab: 'help' })} title="Every keyboard shortcut and mouse trick">
            Show me the keys instead
          </button>
        </div>
      )}
      <div className="helper" style={none ? { display: 'none' } : undefined}>
        <label title="The editor starts this AI in the background and hands it your notes. No chat needs to be open.">
          New notes go to
          <select value={agent.helper} onChange={(e) => pick(e.target.value as 'off' | 'claude' | 'codex')}>
            <option value="off">nobody (wait for me to ask)</option>
            <option value="claude" disabled={!agent.available.claude && agent.helper !== 'claude'}>
              Claude Code{agent.available.claude ? '' : ' (not installed)'}
            </option>
            <option value="codex" disabled={!agent.available.codex && agent.helper !== 'codex'}>
              Codex{agent.available.codex ? '' : ' (not installed)'}
            </option>
          </select>
        </label>
        {agent.busy && (
          <button className="chip" onClick={() => window.api.stopAgent()} title="Stop the AI's current run">
            Stop
          </button>
        )}
      </div>
      <div className="helper send" style={none ? { display: 'none' } : undefined}>
        <label title="Together: leave notes while you watch the edit, then press Send notes; the AI reads them all and works through them in one go. Right away: every note starts the AI the moment you save it.">
          Send them
          <select value={agent.send} onChange={async (e) => setState({ agent: await window.api.setNoteSending(e.target.value as 'hold' | 'now') })}>
            <option value="hold">together, when I press Send notes</option>
            <option value="now">each one right away</option>
          </select>
        </label>
      </div>
      {rulesOn > 0 && (
        <div className="helper-rules">
          The AI is told your {rulesOn === 1 ? 'rule' : `${rulesOn} rules`} for every video.{' '}
          <button onClick={() => setState({ sideTab: 'notes' })} title="The list is at the top of the Notes tab">
            Show
          </button>
        </div>
      )}
      {agent.needsLogin && (
        <div className="ask">
          <div className="ask-title">One-time sign-in needed</div>
          <div className="ask-text">
            {NAMES[agent.needsLogin]} has to be signed in once before the editor can start it. This opens its own sign-in window; the editor never
            sees your password.
          </div>
          <button className="primary" onClick={async () => setState({ agent: await window.api.agentLogin(agent.needsLogin!) })}>
            Sign in to {NAMES[agent.needsLogin]}
          </button>
        </div>
      )}
      {questions.map((q) => (
        <QuestionCard key={q.id} q={q} />
      ))}
      <div className="feed" ref={feedRef}>
        {activity.length === 0 && !none && (
          <div className="empty">
            Nothing yet. When Claude or Codex works on this project, each thing it does shows up here, and its questions appear at the top of this
            panel.
          </div>
        )}
        {activity.map((a) => (
          <div key={a.id} className={`act ${a.kind}`}>
            <span className="act-icon">{ICON[a.kind]}</span>
            <span className="act-text">{a.text}</span>
            <span className="act-time">{clock(a.at)}</span>
          </div>
        ))}
      </div>
      <div
        className="meter"
        style={none ? { display: 'none' } : undefined}
        title="A rough estimate of what the editor has sent to the AI since the app opened: project data it read and pictures it looked at. The AI's own thinking and replies are not counted, so your real usage is higher."
      >
        <span>
          Sent to the AI: about <b>{tokens.toLocaleString()}</b> tokens
        </span>
        <span className="muted">
          {usage.calls} requests · {usage.images} pictures
        </span>
        {agent.runs > 0 && (
          <span title="Token count reported by Claude Code / Codex for the runs the editor started from your notes. Cached re-reads of the same text are left out; they are billed at a small fraction.">
            Notes handled by AI: <b>{agent.runs}</b> · <b>{agent.tokens.toLocaleString()}</b> tokens used
          </span>
        )}
      </div>
    </div>
  )
}
