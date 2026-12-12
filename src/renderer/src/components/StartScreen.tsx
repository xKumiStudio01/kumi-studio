import markUrl from '../assets/mark.svg?url'
import { useEffect, useRef, useState } from 'react'
import { PRODUCT, TAGLINE } from '../../../shared/product'
import { folderName, whenWords } from '../../../shared/start'
import { discardRecovery, loadStart, newProject, open, restoreRecovery, setFileLink } from '../actions'
import { getState, setState, useStore } from '../store'

// The first thing a person sees: start a project, open one, pick up one from lately, or find
// out how an AI can join (which nobody needs to). It lies over the whole editor and goes away
// with any of its buttons, with Esc, and by itself the moment a project is opened or changed
// some other way (a project file double-clicked in Windows, an AI at work).
// Nothing here is a setting of a project: it only starts things the editor already does.

const close = () => setState({ startScreen: false })

// (the editor's mark: a lone star cut in two. It is the same drawing as the program's icon;
// both are made from packaging/icon/mark.cjs, so change it there and never here.)
function Mark() {
  return <img className="start-mark" src={markUrl} alt="" aria-hidden="true" draggable={false} />
}

export function StartScreen() {
  const info = useStore((s) => s.start)
  const recovery = useStore((s) => s.recovery)
  const agent = useStore((s) => s.agent)
  const [pair, setPair] = useState(false)
  const [said, setSaid] = useState('')
  const first = useRef<HTMLButtonElement>(null)

  // a project was opened or changed by some other way while this was up: step aside
  const sig = useStore((s) => `${s.file}|${s.past.length}|${s.project.media.length}|${s.project.clips.length}|${s.project.name}`)
  const was = useRef(sig)
  useEffect(() => {
    if (sig !== was.current) close()
  }, [sig])

  useEffect(() => {
    void loadStart()
    first.current?.focus()
  }, [])

  const fresh = () => {
    const s = getState()
    if (s.file || s.dirty || s.project.media.length || s.project.clips.length) {
      newProject() // (asks first when there is unsaved work)
      if (getState().dirty) return
    }
    close()
  }
  const pick = async () => {
    if (await open()) close()
  }
  const openIt = async (file: string, name: string) => {
    setSaid('')
    try {
      if (await open(file)) close()
    } catch {
      setSaid(`“${name}” could not be opened: its file is not where it was.`)
      void loadStart()
    }
  }
  const forget = async (file: string) => setState({ start: await window.api.forgetRecent(file) })
  const atStart = async (on: boolean) => {
    const now = await window.api.setStartShown(on)
    const s = getState().start
    if (s) setState({ start: { ...s, atStart: now } })
  }

  const found = [agent.available.claude && 'Claude Code', agent.available.codex && 'Codex'].filter(Boolean) as string[]
  const recent = info?.recent || []

  return (
    <div className="start" role="dialog" aria-label="Start">
      <div className="start-card">
        <div className="start-head">
          <Mark />
          <div>
            <h1>{PRODUCT}</h1>
            <p>{TAGLINE}</p>
          </div>
        </div>

        {recovery && (
          <div className="start-recovery">
            <span>
              {recovery.closedUnsaved ? `You closed “${recovery.project.name}” without ever saving it to a file.` : `The editor did not close normally last time. Unsaved work on “${recovery.project.name}” was kept.`}
            </span>
            <button
              className="primary"
              onClick={() => {
                void restoreRecovery().then(close)
              }}
            >
              Restore it
            </button>
            <button onClick={discardRecovery}>No, thanks</button>
          </div>
        )}

        {info?.link.ask && (
          <div className="start-recovery start-link">
            <span>
              <b>Open projects with a double-click?</b> Windows can start {PRODUCT} when you double-click a project file (it ends in .vedit), and show the star on those files. You can change it later in Help.
            </span>
            <button className="primary" data-start="link-yes" onClick={() => void setFileLink({ on: true })}>
              Yes, set it up
            </button>
            <button data-start="link-no" onClick={() => void setFileLink({ on: false })}>
              No, thanks
            </button>
          </div>
        )}

        <div className="start-cols">
          <div className="start-do">
            <button ref={first} className="start-big primary" data-start="new" onClick={fresh}>
              <b>New project</b>
              <span>Start with an empty timeline. Drop your video in and cut.</span>
            </button>
            <button className="start-big" data-start="open" onClick={pick}>
              <b>Open a project…</b>
              <span>A project file (it ends in .vedit) from this computer or a drive.</span>
            </button>
            <button className={pair ? 'start-big on' : 'start-big'} data-start="pair" onClick={() => setPair(!pair)}>
              <b>Pair with an AI</b>
              <span>Optional. Everything in the editor works by hand without one.</span>
            </button>
            {pair && (
              <div className="start-pair">
                {found.length ? (
                  <p>
                    <b>{found.join(' and ')}</b> {found.length > 1 ? 'are' : 'is'} on this computer, so the editor can hand your notes over by itself.
                  </p>
                ) : (
                  <p>
                    <b>No AI program was found on this computer</b>, and nothing is missing without one. To try it, install Claude Code or Codex: the editor finds it by itself the next
                    time it starts.
                  </p>
                )}
                <ol>
                  <li>Stop on a frame, press Note, circle what should change and say it in your own words.</li>
                  <li>In the AI panel on the right, choose who your notes go to.</li>
                  <li>Press Send notes. The AI edits the same project, and every change can be undone.</li>
                </ol>
                <p className="start-quiet">A chat you already use can join too: the guide that came with the editor says how, under “Connecting Claude Code or Codex”.</p>
                <button
                  data-start="ai-panel"
                  onClick={() => {
                    setState({ rightTab: 'ai' })
                    close()
                  }}
                >
                  Show me the AI panel
                </button>
              </div>
            )}
          </div>

          <div className="start-recent">
            <div className="start-title">Recent projects</div>
            {recent.length === 0 && <p className="start-quiet">The projects you open or save will be listed here.</p>}
            {recent.map((r) => (
              <div className={r.missing ? 'start-row gone' : 'start-row'} key={r.file} data-recent={r.name}>
                <button
                  className="start-open"
                  disabled={!!r.missing}
                  title={r.missing ? `${r.file}\nThe file is not where it was: moved, renamed, or on a drive that is not connected.` : r.file}
                  onClick={() => openIt(r.file, r.name)}
                >
                  <b>{r.name}</b>
                  <span>{folderName(r.file)}</span>
                </button>
                <span className="start-when">{r.missing ? 'not found' : whenWords(r.at)}</span>
                <button className="start-forget" title="Take it off this list. The project file stays where it is." onClick={() => forget(r.file)}>
                  ×
                </button>
              </div>
            ))}
            {said && <p className="start-said">{said}</p>}
          </div>
        </div>

        <div className="start-foot">
          <label title="Untick it and the editor opens straight on an empty project. Right-click Open… in the top bar to see this screen again.">
            <input type="checkbox" checked={info ? info.atStart : true} onChange={(e) => void atStart(e.target.checked)} />
            Show this when the editor starts
          </label>
          <span className="start-quiet">{info ? `Version ${info.version} · ` : ''}free software, GPL 3</span>
          <button data-start="close" onClick={close} title="Go to the editor (Esc)">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
