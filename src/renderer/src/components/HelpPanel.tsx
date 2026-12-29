import { useEffect, useState } from 'react'
import { getFileLink, resetShortcuts, setFileLink, setShortcut } from '../actions'
import { PRODUCT } from '../../../shared/product'
import { fileLinkWords, type FileLink } from '../../../shared/start'
import { capture, comboOf, commandFor, COMMANDS, GROUP_ORDER, KEY_PRESETS, keysFor, MAX_KEYS, pretty, RESERVED } from '../keymap'
import { setState, useStore } from '../store'
import { SectionHead } from './Section'

// The Help side: every keyboard shortcut and mouse trick, in one list you can search, and the
// place to change the keys. Click a key, press the one you want instead. The commands and their
// normal keys are in keymap.ts; the mouse tricks below are fixed (they are not keys of their own).
const MOUSE: { title: string; rows: [keys: string, what: string][] }[] = [
  {
    title: 'With the mouse on the timeline',
    rows: [
      ['Ctrl + drag a clip', 'Drag a copy of it; the clip itself stays'],
      ['Ctrl + drag an edge', 'Ripple trim, without changing tool'],
      ['Alt + click', 'Take one clip only, without its linked sound or picture'],
      ['Shift + click', 'Add a clip to the selection (also Ctrl + click)'],
      ['Drag on empty space', 'Select every clip the box touches'],
      ['Drag to the left or right end of the timeline', 'The timeline scrolls along and the drag goes on: a selection box, the playhead, a clip, In / Out or a marker reaches what was out of view'],
      ['Alt while dragging', 'Let go of snapping for this one drag'],
      ['Shift while dragging the playhead', 'The playhead clicks onto the cuts, the markers and In / Out when it comes near one'],
      ['Double-click a clip', 'Open its settings in the Clip tab'],
      ['Click a track name', 'Make it the track Insert and Overwrite use'],
      ['Click a marker', 'Name it, color it or delete it. Drag to move it'],
      ['Ctrl + mouse wheel', 'Zoom the timeline where the mouse is. On a trackpad: two fingers up or down with Ctrl held'],
      ['−, the slider, + and Fit, at the right above the timeline', 'Zoom the timeline without a mouse wheel'],
      ['Click the CC at the left of the captions', 'Hide the captions, or show them again'],
      ['Right-click a clip → Show in Media', 'Find the file the clip comes from in the Media tab']
    ]
  },
  {
    title: 'Program window, with the mouse',
    rows: [
      ['Ctrl + mouse wheel', 'Look closer or from further away, where the mouse is (the video does not change)'],
      ['Mouse wheel, once zoomed', 'Move the view up and down (with Shift: sideways)'],
      ['Drag with the middle mouse button', 'Move the view around'],
      ['Click Fit / the percent, next to Guides', 'Choose a size: Fit, 25%, 50%, 100% (real pixels), 200%, 400%'],
      ['Drag the selected clip in the picture', 'Move it (it clicks onto the centre; hold Alt to stop that). Drag a corner of its box to resize it'],
      ['Double-click the picture', 'Select the clip under the mouse, to move and resize it']
    ]
  },
  {
    title: 'A 3D shot, with the mouse in the picture',
    rows: [
      ['Double-click the picture', 'Select the 3D shot under the playhead. From then on the mouse works on it'],
      ['Drag the picture', 'The camera goes around what it looks at, and higher or lower'],
      ['Shift + drag the picture', 'Move what the camera looks at'],
      ['Mouse wheel over the picture', 'The camera comes closer or goes further away'],
      ['Drag something in the shot', 'Move it over the ground. It is then the one the Clip tab shows'],
      ['Alt + drag something', 'Turn it'],
      ['Shift + drag something', 'Lift it off the ground or lower it']
    ]
  },
  {
    title: 'Source monitor, with the mouse',
    rows: [
      ['Double-click a file in Media', 'Open it in the Source monitor'],
      ['Drag a file or a sequence from Media onto a track', 'It lands on that track and replaces what is there. Its other half (the sound of a video, the picture when dropped on a sound track) goes where there is room, so nothing else is replaced'],
      ['Double-click an empty part of the Media list', 'Choose files to import (in the empty part of a folder: into that folder)'],
      ['Drag the picture', 'Drop the marked part on the timeline (hold Ctrl to insert)'],
      ['Click a monitor', 'Give it the keyboard: playing, stepping and In / Out go there']
    ]
  },
  {
    title: 'The side panels (Clip, Sound, Captions, LUTs, Help)',
    rows: [
      ['Click a heading (Fades, Color, Mask ...)', 'Fold that group of settings away, or show it again. It is remembered'],
      ['Alt + click a heading', 'Fold or show every group of that panel at once'],
      ['Click the number beside a slider', 'Type the value yourself'],
      ['Right-click Open… in the top bar', 'The projects you had open lately, and the start screen'],
      ['Double-click a slider', 'Put it back']
    ]
  },
  {
    title: 'Sound (the yellow line on a clip)',
    rows: [
      ['Drag the line', 'Make the clip louder or quieter'],
      ['Ctrl + click the line', 'Add a volume keyframe'],
      ['Drag a point', 'Move a keyframe in time and level'],
      ['Alt + click a point', 'Remove it (also double-click)'],
      ['Shift while dragging', 'Fine steps']
    ]
  },
  {
    title: 'Sliders',
    rows: [
      ['Click the number beside a slider', 'Type the number yourself (Enter takes it, Esc leaves it). It may go past the ends of the slider'],
      ['Double-click a slider', 'Put it back to normal'],
      ['◇ next to a slider', 'Add or remove a keyframe at the playhead']
    ]
  },
  {
    title: 'Color wheels (Clip tab, under Color)',
    rows: [
      ['Press or drag inside a wheel', 'Push that color into the dark parts (Shadows), the middle (Midtones) or the bright parts (Highlights). Further from the middle is stronger'],
      ['Shift while dragging', 'Fine steps'],
      ['Double-click a wheel', 'Take its color off']
    ]
  },
  {
    title: 'Always the same',
    rows: [['Esc', 'Cancel what is going on, or clear the selection']]
  }
]

export function HelpPanel() {
  const keys = useStore((s) => s.keys)
  const showKeys = useStore((s) => s.showKeys)
  const [find, setFind] = useState('')
  // the key being changed: which command, which of its keys (past the end = a new one)
  const [edit, setEdit] = useState<{ id: string; index: number } | null>(null)
  // a key that belongs to another command, waiting for a yes
  const [clash, setClash] = useState<{ id: string; index: number; combo: string; other: string } | null>(null)
  const [msg, setMsg] = useState('')

  const say = (work: Promise<unknown>) => work.catch((e) => setMsg(String((e as Error).message || e)))
  const assign = (id: string, index: number, combo: string | null) => {
    const now = [...keysFor(id, keys)]
    if (combo === null) now.splice(index, 1)
    else if (index < now.length) now[index] = combo
    else now.push(combo)
    setMsg('')
    say(setShortcut({ command: id, keys: [...new Set(now)] }))
  }

  // while a key is being changed, the next key press is the answer (and the editor's shortcuts stand still)
  useEffect(() => {
    if (!edit) return
    capture.on = true
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setEdit(null)
      const combo = comboOf(e)
      if (!combo) return // only Ctrl / Shift / Alt so far: keep waiting
      if (RESERVED[combo]) return setMsg(`${pretty(combo)} cannot be used: ${RESERVED[combo]}.`)
      const other = commandFor(combo, keys)
      setEdit(null)
      if (other && other.id !== edit.id) setClash({ id: edit.id, index: edit.index, combo, other: other.id })
      else assign(edit.id, edit.index, combo)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      capture.on = false
      window.removeEventListener('keydown', onKey, true)
    }
  }, [edit, keys])

  const q = find.trim().toLowerCase()
  const hit = (text: string) => !q || text.toLowerCase().includes(q)
  const groups = GROUP_ORDER.map((g) => ({
    title: g,
    rows: COMMANDS.filter((c) => c.group === g && hit(`${c.label} ${g} ${keysFor(c.id, keys).map(pretty).join(' ')}`))
  })).filter((g) => g.rows.length)
  const mouse = MOUSE.map((g) => ({ ...g, rows: g.rows.filter(([k, w]) => hit(`${k} ${w} ${g.title}`)) })).filter((g) => g.rows.length)
  const changed = Object.keys(keys).length
  const preset = KEY_PRESETS.find((p) => JSON.stringify(p.overrides) === JSON.stringify(keys))
  const nameOf = (id: string) => COMMANDS.find((c) => c.id === id)?.label || id

  return (
    <div className="inspector help-panel">
      <input className="help-find" placeholder="Find a shortcut (for example: ripple, marker, zoom)" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="insp-row help-top">
        <select
          value={preset ? preset.id : 'custom'}
          title="A ready-made set of keys"
          onChange={(e) => {
            if (e.target.value !== 'custom') say(resetShortcuts({ preset: e.target.value }))
            setState({ status: 'Shortcuts changed' })
          }}
        >
          {!preset && <option value="custom">Your own keys ({changed} changed)</option>}
          {KEY_PRESETS.map((p) => (
            <option key={p.id} value={p.id} title={p.what}>
              {p.name}
            </option>
          ))}
        </select>
        <button disabled={!changed} title="Put every shortcut back to the editor's normal keys" onClick={() => say(resetShortcuts({}))}>
          Reset all
        </button>
      </div>
      <label className="help-showkeys" title="A small label on the tools and the main buttons with the key that does the same. Switch it off once you know them.">
        <input
          type="checkbox"
          checked={showKeys}
          onChange={(e) => {
            setState({ showKeys: e.target.checked })
            void window.api.setShowKeys(e.target.checked) // (kept with the editor, for every project)
          }}
        />{' '}
        Show each button's key on the button
      </label>
      <p className="muted small">
        Click a key to change it, then press the key you want. <b>+</b> gives a command a second key. Your keys are saved with the editor and work in every project.
      </p>
      {msg && <p className="warn small">{msg}</p>}
      {clash && (
        <div className="ask help-clash">
          <div className="ask-text">
            <b>{pretty(clash.combo)}</b> is already used for “{nameOf(clash.other)}”. Use it for “{nameOf(clash.id)}” instead?
          </div>
          <div className="ask-options">
            <button
              className="primary"
              onClick={() => {
                assign(clash.id, clash.index, clash.combo)
                setClash(null)
              }}
            >
              Yes, move it
            </button>
            <button onClick={() => setClash(null)}>Keep it as it is</button>
          </div>
        </div>
      )}
      {groups.length + mouse.length === 0 && <div className="empty">Nothing matches "{find}".</div>}
      {groups.map((g) => (
        <div key={g.title}>
          <SectionHead id={`help: ${g.title}`} open={!!find.trim()}>{g.title}</SectionHead>
          {g.rows.map((c) => {
            const mine = keysFor(c.id, keys)
            return (
              <div className={`help-row ${keys[c.id] ? 'changed' : ''}`} key={c.id} data-command={c.id}>
                <span className="help-keylist">
                  {mine.map((k, i) =>
                    edit?.id === c.id && edit.index === i ? (
                      <span className="help-keys waiting" key={i}>
                        Press a key…
                        <button
                          title="Take this key away"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setEdit(null)
                            assign(c.id, i, null)
                          }}
                        >
                          ✕
                        </button>
                      </span>
                    ) : (
                      <button className="help-keys" key={i} title="Click, then press the key you want (Esc cancels)" onClick={(e) => (e.currentTarget.blur(), setMsg(''), setClash(null), setEdit({ id: c.id, index: i }))}>
                        {pretty(k)}
                      </button>
                    )
                  )}
                  {edit?.id === c.id && edit.index >= mine.length ? (
                    <span className="help-keys waiting">Press a key…</span>
                  ) : (
                    mine.length < MAX_KEYS && (
                      <button className="help-add" title={mine.length ? 'Give it another key as well' : 'Give it a key'} onClick={(e) => (e.currentTarget.blur(), setMsg(''), setClash(null), setEdit({ id: c.id, index: mine.length }))}>
                        {mine.length ? '+' : '+ key'}
                      </button>
                    )
                  )}
                  {keys[c.id] && (
                    <button className="help-add" title={`Back to normal: ${c.keys.map(pretty).join(', ')}`} onClick={() => say(resetShortcuts({ command: c.id }))}>
                      ↺
                    </button>
                  )}
                </span>
                <span className="help-what">{c.label}</span>
              </div>
            )
          })}
        </div>
      ))}
      {mouse.map((g) => (
        <div key={g.title}>
          <SectionHead id={`help: ${g.title}`} open={!!find.trim()}>{g.title}</SectionHead>
          {g.rows.map(([k, what]) => (
            <div className="help-row" key={k + what}>
              <span className="help-keylist">
                <span className="help-keys fixed">{k}</span>
              </span>
              <span className="help-what">{what}</span>
            </div>
          ))}
        </div>
      ))}
      {!find.trim() && <ProjectFiles />}
      {!find.trim() && (
        <div>
          <SectionHead id="help: about">About this editor</SectionHead>
          <div className="help-about">
            <p>
              This editor is <b>free software</b> under the GNU General Public License, version 3 or later: you may use it, copy it, change it and pass it on. It comes with no warranty. The videos you make with it and
              your project files are yours alone.
            </p>
            <p>
              It reads, converts and exports video and sound with <b>FFmpeg</b> (ffmpeg.org), a separate program under the same licence, turns speech into text with whisper.cpp and OpenAI&apos;s Whisper model, and is
              built with Electron and React.
            </p>
            <p>The licence texts, and the list of everyone whose work is in it, are in the &quot;licenses&quot; folder next to the program (THIRD-PARTY.txt is the place to start).</p>
            <Lives />
          </div>
        </div>
      )}
    </div>
  )
}

// Project files and Windows: whether a double-click on a project starts the editor, and the
// button that sets it up or takes it away again (main/filetype.ts). Not shown where it cannot
// be set (another system than Windows).
function ProjectFiles() {
  const [link, setLink] = useState<FileLink | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void getFileLink().then(setLink)
  }, [])
  if (!link || !link.can) return null
  const set = async (on: boolean) => {
    setBusy(true)
    try {
      setLink(await setFileLink({ on }))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <SectionHead id="help: project files">Project files in Windows</SectionHead>
      <div className="help-about help-link" data-link={link.state}>
        <p>{fileLinkWords(link, PRODUCT)}</p>
        <p>
          {link.state !== 'ours' && (
            <button disabled={busy} data-link-set="on" onClick={() => void set(true)}>
              {link.state === 'other' ? 'Use this copy instead' : 'Open projects with a double-click'}
            </button>
          )}
          {link.state !== 'none' && (
            <button disabled={busy} data-link-set="off" onClick={() => void set(false)} title="Windows forgets that project files belong to the editor. Your project files stay exactly as they are.">
              Take it away again
            </button>
          )}
        </p>
      </div>
    </div>
  )
}

// Which version this is and where the editor lives (its page: newer versions, the source code,
// and the place to say that something does not work). The address is main's; the button asks
// main to open it and hands nothing over.
function Lives() {
  const [info, setInfo] = useState<{ version: string; home: string } | null>(null)
  useEffect(() => {
    void window.api.getStart().then((s) => setInfo({ version: s.version, home: s.home }))
  }, [])
  if (!info) return null
  return (
    <p className="help-lives" data-version={info.version} data-home={info.home}>
      This is <b>version {info.version}</b>.
      {info.home && (
        <>
          {' '}
          The editor lives at <b>{info.home}</b>: newer versions are there under &quot;Releases&quot;, next to its source code, and &quot;Issues&quot; is the place to say that something does not work.{' '}
          <button data-home-open onClick={() => void window.api.openHome()}>
            Open that page
          </button>
        </>
      )}
    </p>
  )
}
