import { useEffect, useRef, useState } from 'react'
import { lutsOf, projectDuration } from '../../shared/project'
import { Bin } from './components/Bin'
import { NotesPanel } from './components/Notes'
import { AiPanel } from './components/AiPanel'
import { Inspector } from './components/Inspector'
import { MOTION_PRESETS } from './motion-text'
import { SHAPE_PRESETS } from './shapes'
import { CaptionsPanel } from './components/Captions'
import { TranscriptPanel } from './components/Transcript'
import { Viewer } from './components/Viewer'
import { Timeline } from './components/Timeline'
import { SourceMonitor } from './components/SourceMonitor'
import { sourcePlayer } from './source'
import { capture, COMMANDS, commandFor, comboOf, hintFor } from './keymap'
import { SoundPanel } from './components/SoundPanel'
import { HelpPanel } from './components/HelpPanel'
import { Meters } from './components/Meters'
import { PackageDialog, RelinkDialog, SettingsDialog } from './components/Dialogs'
import { ExportDialog } from './components/ExportDialog'
import { SequenceTabs } from './components/SequenceTabs'
import { ContextMenu } from './components/ContextMenu'
import { CurveEditor } from './components/CurveEditor'
import { Mixer } from './components/Mixer'
import { ProxyBanner } from './components/ProxyBanner'
import { loadTemplates, loadRules, loadVideoStyles, loadGuides, setGuides, loadLuts, addLut, loadStart, showStart } from './actions'
import { StartScreen } from './components/StartScreen'
import { PRODUCT } from '../../shared/product'
import { folderName } from '../../shared/start'
import { openMenu } from './menu'
import { VersionsDialog } from './components/Versions'
import { StylesDialog } from './components/VideoStyles'
import { LutPanel } from './components/LutPanel'
import { toggleReverse } from './actions'
import { addMedia, addText, clearRange, discardRecovery, restoreRecovery, loadStyles, goToIn, goToOut, jumpEdit, markIn, markOut, markSelection, newProject, open, reloadFromDisk, remove, save, setRange, split, stepFrames, setDissolve, listStyles, linkClips, setLinkedSelection, unlinkClips, addShape, addMarker, goToMarker, insertFromSource, rippleToPlayhead, setSourceMarks, shuttle, loadKeys, loadExportPresets, copyClips, cutClips, pasteClipboard, setClipsEnabled, setSnap, addAdjustment } from './actions'
import { engine } from './engine'
import { getState, redo, setState, undo, useStore, noAi } from './store'

import { fitZoom, zoomIn, zoomOut } from './zoom'

// ---- what every shortcut does. The keys themselves are in keymap.ts and can be changed in the Help tab. ----
// Playing, stepping and marking go to the monitor that has the keyboard (the one clicked last).
const inSource = () => !!getState().source && getState().activeMonitor === 'source'
const sourceMedia = () => getState().project.media.find((m) => m.id === getState().source)
let helpBack: 'ai' | 'sound' = 'ai' // where the Help key goes back to
const RUN: Record<string, () => void> = {
  play: () => (inSource() ? sourcePlayer.toggle() : engine.toggle()),
  shuttleForward: () => shuttle(1),
  shuttleStop: () => shuttle(0),
  shuttleBack: () => shuttle(-1),
  stepBack: () => (inSource() ? sourcePlayer.step(-1) : stepFrames(-1)),
  stepForward: () => (inSource() ? sourcePlayer.step(1) : stepFrames(1)),
  step10Back: () => (inSource() ? sourcePlayer.step(-10) : stepFrames(-10)),
  step10Forward: () => (inSource() ? sourcePlayer.step(10) : stepFrames(10)),
  prevCut: () => jumpEdit(-1),
  nextCut: () => jumpEdit(1),
  goStart: () => (inSource() ? sourcePlayer.seek(0) : engine.seek(0)),
  goEnd: () => (inSource() ? sourcePlayer.seek(sourcePlayer.duration) : engine.seek(projectDuration(getState().project))),
  split: () => split(),
  delete: () => remove(false),
  rippleDelete: () => remove(true),
  trimBefore: () => void rippleToPlayhead('before'),
  trimAfter: () => void rippleToPlayhead('after'),
  copy: () => void copyClips(),
  cut: () => void cutClips(),
  paste: () => void pasteClipboard(),
  pasteInsert: () => void pasteClipboard({ insert: true }),
  toggleClip: () => void setClipsEnabled(),
  snap: () => void setSnap(),
  undo: () => undo(),
  redo: () => redo(),
  'tool.select': () => setState({ tool: 'select' }),
  'tool.ripple': () => setState({ tool: 'ripple' }),
  'tool.roll': () => setState({ tool: 'roll' }),
  'tool.slip': () => setState({ tool: 'slip' }),
  'tool.slide': () => setState({ tool: 'slide' }),
  'tool.razor': () => setState({ tool: 'razor' }),
  insert: () => void insertFromSource({ mode: 'insert' }),
  overwrite: () => void insertFromSource({ mode: 'overwrite' }),
  markIn: () => (inSource() ? void setSourceMarks({ in: sourcePlayer.time }) : markIn()),
  markOut: () => (inSource() ? void setSourceMarks({ out: sourcePlayer.time + 1 / sourcePlayer.fps }) : markOut()),
  goToIn: () => (inSource() ? sourcePlayer.seek(sourceMedia()?.markIn ?? 0) : goToIn()),
  goToOut: () => (inSource() ? sourcePlayer.seek((sourceMedia()?.markOut ?? sourcePlayer.duration) - 1 / sourcePlayer.fps) : goToOut()),
  clearIn: () => (inSource() ? void setSourceMarks({ in: null }) : setRange({ in: null })),
  clearOut: () => (inSource() ? void setSourceMarks({ out: null }) : setRange({ out: null })),
  clearRange: () => (inSource() ? void setSourceMarks({ in: null, out: null }) : clearRange()),
  markSelection: () => void markSelection(),
  addMarker: () => void addMarker(),
  nextMarker: () => goToMarker(1),
  prevMarker: () => goToMarker(-1),
  addNote: () => setState({ noteMode: true }),
  addText: () => void addText(),
  dissolve: () => void setDissolve({ duration: 1 }),
  link: () => {
    // link / unlink the selected clips
    const st = getState()
    if (st.project.clips.some((c) => st.selection.includes(c.id) && c.linkId)) unlinkClips()
    else linkClips()
  },
  reverse: () => toggleReverse(),
  selectAll: () => setState({ selection: getState().project.clips.map((c) => c.id) }),
  zoomIn: () => zoomIn(),
  zoomOut: () => zoomOut(),
  fit: () => fitZoom(),
  findMedia: () => setState({ sideTab: 'media', mediaFocus: getState().mediaFocus + 1 }),
  guides: () => void setGuides(),
  help: () => {
    const now = getState().rightTab
    if (now === 'help') setState({ rightTab: helpBack })
    else {
      helpBack = now
      setState({ rightTab: 'help' })
    }
  },
  save: () => void save(false),
  saveAs: () => void save(true),
  open: () => void open(),
  import: () => void window.api.importMedia().then(addMedia),
  export: () => setState({ dialog: 'export' })
}

// The Save button says so when a save worked: "Saved ✓" in green for a moment. It shows every
// save that was asked for (the button, the key, Save As, an AI's save), not the quiet ones Live
// sync makes after each edit. Its hint says when the file was last written and what Live sync does.
const SAVED_SHOWN_MS = 1800
function SaveButton() {
  const shown = useStore((s) => s.saveShown)
  const savedAt = useStore((s) => s.savedAt)
  const file = useStore((s) => s.file)
  const dirty = useStore((s) => s.dirty)
  const liveSync = useStore((s) => s.liveSync)
  const keys = useStore((s) => s.keys)
  const [flash, setFlash] = useState(false)
  const first = useRef(shown)
  useEffect(() => {
    if (shown === first.current) return // (not at the start: only when a save has just worked)
    first.current = -1
    setFlash(true)
    const t = window.setTimeout(() => setFlash(false), SAVED_SHOWN_MS)
    return () => window.clearTimeout(t)
  }, [shown])
  const key = hintFor('save', keys)
  const when = savedAt ? `Last saved at ${new Date(savedAt).toLocaleTimeString()}.` : ''
  const state = !file
    ? 'This project has no file yet: Save asks where to keep it.'
    : dirty
      ? 'There are changes that are not in the file yet.'
      : `Everything is in the file. ${when}`
  const live = file && liveSync ? ' Live sync is on, so every change is also saved by itself as you work.' : ''
  return (
    <button className={flash ? 'save saved' : 'save'} onClick={() => save(false)} title={`Save the project${key ? ` (${key})` : ''}. ${state}${live}`}>
      {flash ? 'Saved ✓' : 'Save'}
    </button>
  )
}

// The short reminder at the bottom of the window, with the keys as they are set now.
function KeyHints() {
  const keys = useStore((s) => s.keys)
  const show: [string, string][] = [
    ['play', 'play'],
    ['split', 'split'],
    ['rippleDelete', 'ripple delete'],
    ['trimBefore', 'trim to playhead'],
    ['addMarker', 'marker'],
    ['markIn', 'In'],
    ['markOut', 'Out'],
    ['help', 'all shortcuts']
  ]
  return (
    <>
      {show
        .map(([id, what]) => [hintFor(id, keys), what])
        .filter(([k]) => k)
        .map(([k, what]) => `${k} ${what}`)
        .join(' · ')}
    </>
  )
}

// The little arrow next to Text: start a title from a style (ready-made or your own) or as an animated one.
function TextMenu() {
  const [open, setOpen] = useState(false)
  useStore((s) => s.styles)
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  const add = (a: { look?: string; motion?: string }) => {
    setOpen(false)
    try {
      addText(a)
      if (a.motion) engine.play()
    } catch (e) {
      setState({ status: String((e as Error).message) })
    }
  }
  return (
    <>
      <button className="arrow" title="Add a title from a style, or an animated one" onMouseDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}>
        ▾
      </button>
      {open && (
        <div className="menu" onMouseDown={(e) => e.stopPropagation()}>
          <div className="menu-head">Title styles</div>
          {listStyles().text.map((l) => (
            <button key={l.name} onClick={() => add({ look: l.name })}>
              {l.name}
              {l.saved ? <span className="muted"> · yours</span> : null}
            </button>
          ))}
          <div className="menu-head">Animated titles</div>
          {MOTION_PRESETS.map((p) => (
            <button key={p.name} title={`${p.what}\n${p.text}`} onClick={() => add({ motion: p.name })}>
              {p.name}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// The Shape button: a box, circle, line or one of the ready-made animated shapes, at the playhead.
function ShapeMenu() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  return (
    <span className="split-button">
      <button title="Add a shape at the playhead: a box, circle, line, gradient..." onMouseDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}>
        Shape ▾
      </button>
      {open && (
        <div className="menu" onMouseDown={(e) => e.stopPropagation()}>
          {SHAPE_PRESETS.map((p) => (
            <button
              key={p.name}
              title={p.what}
              onClick={() => {
                setOpen(false)
                try {
                  addShape({ preset: p.name })
                  if (p.keys) engine.play()
                } catch (e) {
                  setState({ status: String((e as Error).message) })
                }
              }}
            >
              {p.name}
              {p.keys ? <span className="muted"> · animated</span> : null}
            </button>
          ))}
          <div className="menu-sep" />
          <button
            title="A clip that puts its color and effects on everything under it, for as long as it lasts"
            onClick={() => {
              setOpen(false)
              try {
                addAdjustment({})
              } catch (e) {
                setState({ status: String((e as Error).message) })
              }
            }}
          >
            Adjustment layer
          </button>
        </div>
      )}
    </span>
  )
}

// A LUT that clips of this project ask for is not on this computer: say so once, at the top.
function LutBanner() {
  const luts = useStore((s) => s.luts)
  const project = useStore((s) => s.project)
  if (!luts) return null
  const have = new Set(luts.map((l) => l.name.toLowerCase()))
  const gone = [...new Set([...project.clips, ...(project.sequences || []).flatMap((q) => q.clips)].flatMap((c) => lutsOf(c.color).map((l) => l.name)).filter((n) => !have.has(n.toLowerCase())))]
  if (!gone.length) return null
  return (
    <div className="banner warn lut-banner">
      {gone.length === 1 ? `The LUT “${gone[0]}” is` : `${gone.length} LUTs (${gone.join(', ')}) are`} used in this project but not on this computer, so the clips show without {gone.length === 1 ? 'it' : 'them'}.
      <button
        title="Pick the .cube file again: it is copied into the editor's library, and the clips get their look back."
        onClick={() => addLut().then(() => setState({ sideTab: 'luts' })).catch((e) => setState({ status: String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }))}
      >
        Add the LUT file…
      </button>
    </div>
  )
}

export function App() {
  const file = useStore((s) => s.file)
  const name = useStore((s) => s.project.name)
  const dirty = useStore((s) => s.dirty)
  const offline = useStore((s) => s.offline)
  const liveSync = useStore((s) => s.liveSync)
  const externalPending = useStore((s) => s.externalPending)
  const status = useStore((s) => s.status)
  const dialog = useStore((s) => s.dialog)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const sideTab = useStore((s) => s.sideTab)
  const rightTab = useStore((s) => s.rightTab)
  const curvesOpen = useStore((s) => s.curves)
  const mixerOpen = useStore((s) => s.mixer)
  const source = useStore((s) => s.source)
  const asking = useStore((s) => s.questions.length > 0)
  // a question from the AI must never sit unseen behind the Sound settings
  useEffect(() => {
    if (asking) setState({ rightTab: 'ai' })
  }, [asking])
  const recovery = useStore((s) => s.recovery)
  const startScreen = useStore((s) => s.startScreen)
  // the projects opened lately, kept current for the start screen and for the menu on Open…
  useEffect(() => {
    void loadStart()
  }, [file])
  const linked = useStore((s) => s.linked)
  const userKeys = useStore((s) => s.keys)
  const showKeys = useStore((s) => s.showKeys)
  // a button's key, to show on the button (styles.css: button[data-key])
  const keyOf = (id: string) => hintFor(id, userKeys) || undefined

  // Unsaved work left behind by a start that did not end normally.
  useEffect(() => {
    window.api.getRecovery().then((r) => r && setState({ recovery: r }))
    loadStyles()
    loadKeys()
    loadExportPresets()
    loadTemplates()
    loadRules()
    loadVideoStyles()
    void window.api.getShowKeys().then((on) => setState({ showKeys: on }))
    // which AI programs are on this computer. With none, the right-hand side opens on Help (the
    // keys and mouse tricks) instead of a panel that waits for an AI that is not there.
    void window.api.getAgent().then((a) => {
      setState({ agent: a, agentLoaded: true })
      const s = getState()
      if (!a.available.claude && !a.available.codex && s.rightTab === 'ai' && noAi(s)) setState({ rightTab: 'help' })
    })
    loadGuides()
    void loadLuts()
  }, [])
  const openNotes = useStore((s) => (s.project.notes || []).filter((n) => !n.resolved).length)

  useEffect(() => {
    document.title = `${dirty ? '• ' : ''}${name} — ${PRODUCT}`
  }, [name, dirty])

  // (a line from an export that is waiting for something, such as a clip being turned round)
  useEffect(() => window.api.onExportNote((text) => setState({ status: text })), [])

  // Edits made outside the app (the AI agent, or a text editor) arrive here.
  useEffect(
    () =>
      window.api.onExternalChange(() => {
        if (getState().dirty) setState({ externalPending: true })
        else reloadFromDisk()
      }),
    []
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (capture.on) return // the Help tab is waiting for "press the key you want"
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      if (getState().dialog) {
        if (e.key === 'Escape') setState({ dialog: null })
        return
      }
      // the start screen lies over everything: no key reaches the editor under it, Esc closes it
      if (getState().startScreen) {
        if (e.key === 'Escape') setState({ startScreen: false })
        return
      }
      // two keys are fixed: Esc backs out of whatever is going on, F12 is for the developer tools
      if (e.key === 'Escape') {
        const st = getState()
        if (st.noteMode) setState({ noteMode: false })
        else if (st.maskDraw) setState({ maskDraw: null, maskPen: false, status: '' })
        else if (st.maskEdit) setState({ maskEdit: null })
        // (the box in the picture belongs to the selected clip now, so Esc lets go of the clip too: one Esc, no box)
        else if (st.moveClip) setState({ moveClip: null, selection: [] })
        else setState({ selection: [] })
        e.preventDefault()
        return
      }
      if (e.key === 'F12') {
        window.api.toggleDevTools()
        e.preventDefault()
        return
      }
      // everything else is a command with keys the user can change (keymap.ts, Help tab)
      const combo = comboOf(e)
      const cmd = combo ? commandFor(combo, getState().keys) : undefined
      if (!cmd) return
      e.preventDefault()
      try {
        RUN[cmd.id]?.()
      } catch (err) {
        setState({ status: String((err as Error).message || err) })
      }
    }
    // A slider, a tick box or a list keeps the keyboard after it was used, and the shortcuts are
    // switched off while one of those has it (so typing in a box never triggers them). So once such
    // a control has been set, it gives the keyboard back: Ctrl+Z, Space and the rest work at once.
    const letGo = (e: Event) => {
      const t = e.target
      if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && ['range', 'checkbox', 'radio'].includes(t.type))) t.blur()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('change', letGo)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('change', letGo)
    }
  }, [])

  return (
    <div className={showKeys ? 'app' : 'app no-keys'}>
      <div className="toolbar">
        <button onClick={newProject}>New</button>
        <button
          onClick={() => open()}
          title="Open a project. Right-click: the projects you had open lately, and the start screen"
          onContextMenu={(e) => {
            const recent = getState().start?.recent || []
            openMenu(e, [
              { title: 'Opened lately' },
              ...recent.map((r) => ({ label: r.name, hint: folderName(r.file), disabled: !!r.missing, why: r.missing ? 'Its file is not where it was' : undefined, run: () => void open(r.file) })),
              recent.length ? null : { label: 'Nothing yet', disabled: true, run: () => undefined },
              'sep',
              { label: 'Show the start screen', run: () => void showStart() }
            ])
          }}
        >
          Open…
        </button>
        <SaveButton />
        <button onClick={() => save(true)}>Save As…</button>
        <button onClick={() => setState({ dialog: 'versions' })} title="Earlier versions of this project. The editor keeps them by itself while you work, so you can go back to how it was an hour ago or yesterday.">
          Versions…
        </button>
        <span className="sep" />
        <button onClick={async () => addMedia(await window.api.importMedia())}>Import…</button>
        <button onClick={() => setState({ dialog: 'settings' })}>Sequence…</button>
        <span className="sep" />
        <button disabled={!canUndo} onClick={undo} title={`Undo the last change${keyOf('undo') ? ` (${keyOf('undo')})` : ''}`}>
          Undo
        </button>
        <button disabled={!canRedo} onClick={redo} title={`Redo what was undone${keyOf('redo') ? ` (${keyOf('redo')})` : ''}`}>
          Redo
        </button>
        <button onClick={split} data-key={keyOf('split')} title={`Cut the clips under the playhead in two there${keyOf('split') ? ` (${keyOf('split')})` : ''}`}>
          Split
        </button>
        <button
          className={linked ? 'on' : ''}
          onClick={() => setLinkedSelection(!linked)}
          title={
            linked
              ? 'Linked selection is ON: clicking a video clip also takes its own sound, and they move and trim together. Click to turn it off and handle them separately. (Alt+click a clip does it just once; Ctrl+L unlinks for good.)'
              : 'Linked selection is OFF: picture and sound are selected, moved and trimmed separately. Click to turn it back on.'
          }
        >
          {linked ? 'Linked' : 'Unlinked'}
        </button>
        <span className="split-button">
          <button onClick={() => addText()} data-key={keyOf('addText')} title={`Add text at the playhead${keyOf('addText') ? ` (${keyOf('addText')})` : ''}`}>
            Text
          </button>
          <TextMenu />
        </span>
        <ShapeMenu />
        <button onClick={() => setState({ dialog: 'styles' })} title="The look of the whole video in one step: captions, titles, title animation, transitions and color. Pick a ready-made style, or save this video's look as your own.">
          Styles…
        </button>
        <button onClick={fitZoom} title={`See the whole timeline${keyOf('fit') ? ` (${keyOf('fit')})` : ''}`}>
          Fit timeline
        </button>
        <span className="sep" />
        <button onClick={() => setState({ dialog: 'package' })}>Package Project…</button>
        <button className="primary" title={`Make the finished video file${keyOf('export') ? ` (${keyOf('export')})` : ''}`} onClick={() => setState({ dialog: 'export' })}>
          Export…
        </button>
        <span className="grow" />
        <label className="live" title="Saves every edit to the project file so the AI sees your changes, and loads the AI's changes live.">
          <input type="checkbox" checked={liveSync} onChange={(e) => setState({ liveSync: e.target.checked })} /> Live sync
        </label>
        <span className="file" title={file || 'Not saved yet'}>
          {dirty ? '● ' : ''}
          {file || 'Not saved yet — Save to turn on Live sync'}
        </span>
      </div>

      {offline.length > 0 && (
        <div className="banner warn">
          {offline.length} media file{offline.length > 1 ? 's are' : ' is'} offline.
          <button onClick={() => setState({ dialog: 'relink' })}>Find missing media…</button>
        </div>
      )}
      {recovery && (
        <div className="banner info">
          {recovery.closedUnsaved
            ? `You closed “${recovery.project.name}” without ever saving it to a file. A copy from `
            : `The editor did not close normally last time. Unsaved work on “${recovery.project.name}” from `}
          {new Date(recovery.savedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} was kept.
          <button className="primary" onClick={restoreRecovery}>
            Restore it
          </button>
          <button onClick={discardRecovery}>Discard</button>
        </div>
      )}
      <ProxyBanner />
      <LutBanner />
      {externalPending && (
        <div className="banner info">
          The project file was changed outside the app (the AI or another editor) while you had unsaved edits.
          <button onClick={reloadFromDisk}>Load their version</button>
          <button onClick={() => save(false)}>Keep mine (save over it)</button>
        </div>
      )}

      <div className="top">
        <div className="side">
          <div className="tabs">
            <button className={sideTab === 'media' ? 'on' : ''} onClick={() => setState({ sideTab: 'media' })}>
              Media
            </button>
            <button className={sideTab === 'notes' ? 'on' : ''} onClick={() => setState({ sideTab: 'notes' })}>
              Notes{openNotes ? ` (${openNotes})` : ''}
            </button>
            <button className={sideTab === 'clip' ? 'on' : ''} onClick={() => setState({ sideTab: 'clip' })} title="Text or color of the selected clip">
              Clip
            </button>
            <button className={sideTab === 'luts' ? 'on' : ''} onClick={() => setState({ sideTab: 'luts' })} title="LUT files: ready-made color looks. Add as many as you like, and switch them on and off for the selected clip">
              LUTs
            </button>
            <button className={sideTab === 'captions' ? 'on' : ''} onClick={() => setState({ sideTab: 'captions' })}>
              Captions
            </button>
            <button className={sideTab === 'transcript' ? 'on' : ''} onClick={() => setState({ sideTab: 'transcript' })} title="Edit by the words: delete words here to cut the video">
              Transcript
            </button>
          </div>
          {sideTab === 'media' ? <Bin /> : sideTab === 'notes' ? <NotesPanel /> : sideTab === 'clip' ? <Inspector /> : sideTab === 'luts' ? <LutPanel /> : sideTab === 'captions' ? <CaptionsPanel /> : <TranscriptPanel />}
        </div>
        <div className={`monitors ${source ? 'two' : ''}`}>
          {source && <SourceMonitor />}
          <Viewer />
        </div>
        <div className="rightcol">
          <div className="tabs">
            <button className={rightTab === 'ai' ? 'on' : ''} onClick={() => setState({ rightTab: 'ai' })} title="What the AI is doing on this project, and its questions">
              AI{asking ? ' ●' : ''}
            </button>
            <button className={rightTab === 'sound' ? 'on' : ''} onClick={() => setState({ rightTab: 'sound' })} title="Volume, loudness and ducking of the selected sound, and the loudness of the whole video">
              Sound
            </button>
            <button className={rightTab === 'help' ? 'on' : ''} data-key={keyOf('help')} onClick={() => setState({ rightTab: 'help' })} title={`Every keyboard shortcut and mouse trick${keyOf('help') ? ` (${keyOf('help')})` : ''}`}>
              Help
            </button>
          </div>
          {rightTab === 'sound' ? <SoundPanel /> : rightTab === 'help' ? <HelpPanel /> : <AiPanel />}
        </div>
      </div>
      <SequenceTabs />
      {curvesOpen && <CurveEditor />}
      {mixerOpen && <Mixer />}
      <div className="bottom" onMouseDownCapture={() => getState().activeMonitor !== 'program' && setState({ activeMonitor: 'program' })}>
        <Timeline />
        <Meters />
      </div>
      <div className="statusbar">
        <span>{status}</span>
        <span className="muted">
          <KeyHints /></span>
      </div>

      {dialog === 'relink' && <RelinkDialog />}
      {dialog === 'package' && <PackageDialog />}
      {dialog === 'export' && <ExportDialog />}
      <ContextMenu />
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'versions' && <VersionsDialog />}
      {dialog === 'styles' && <StylesDialog />}
      {startScreen && <StartScreen />}
    </div>
  )
}
