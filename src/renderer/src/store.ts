import { useSyncExternalStore } from 'react'
import type { ExportPreset } from '../../shared/export-presets'
import { emptyProject, Project, StyleLibrary } from '../../shared/project'
import type { StartInfo } from '../../shared/start'
import type { AgentState } from '../../preload/index'

// What the AI is doing, shown in the "Working with AI" panel.

export interface ActivityItem {
  id: string
  at: number // Date.now()
  kind: 'ai' | 'action' | 'change' | 'question' | 'answer' | 'note'
  text: string
}
export interface Question {
  id: string
  text: string
  options: string[]
}
// Rough count of what the editor has sent to the AI this session.
export interface Usage {
  calls: number
  textTokens: number
  imageTokens: number
  images: number
}

// The timeline tools (same idea as Premiere's):
//   select  move clips, trim an edge (Ctrl on an edge = ripple)
//   ripple  trim an edge and everything after it moves along (ripple DELETE is Shift+Delete, not a tool)
//   roll    move the cut between two clips
//   slip    change which part of the footage a clip shows, in place
//   slide   move a clip between its neighbours
//   razor   click to cut a clip
export type Tool = 'select' | 'ripple' | 'roll' | 'slip' | 'slide' | 'razor'
export const TOOLS: { id: Tool; name: string; key: string; hint: string }[] = [
  { id: 'select', name: 'Select', key: 'V', hint: 'Move clips and trim their edges. Hold Ctrl on an edge for a ripple trim.' },
  { id: 'ripple', name: 'Ripple trim', key: 'B', hint: 'Drag an edge of a clip to trim it; everything after it moves along, so no gap opens. (To delete a clip and close the gap, select it and press Shift+Delete.)' },
  { id: 'roll', name: 'Roll', key: 'R', hint: 'Drag a cut between two clips: one gets longer, the other shorter. Nothing else moves.' },
  { id: 'slip', name: 'Slip', key: 'Y', hint: 'Drag a clip to change which part of its footage it shows. It stays where it is.' },
  { id: 'slide', name: 'Slide', key: 'U', hint: 'Drag a clip between its neighbours. They get longer and shorter to make room.' },
  { id: 'razor', name: 'Razor', key: 'C', hint: 'Click a clip to cut it there.' }
]
export interface EditorState {
  project: Project
  file: string | null
  dirty: boolean
  savedAt: number // when the project was last written to its file (ms; 0 = not since it was opened or started)
  saveShown: number // goes up each time a save that was ASKED for (Save, Save As, an AI's save) worked: the Save button shows it
  selection: string[] // clip ids
  offline: string[] // media ids whose file is missing
  zoom: number // timeline pixels per second
  past: Project[]
  future: Project[]
  liveSync: boolean // autosave every edit so the AI sees it
  externalPending: boolean // the file changed on disk while we had unsaved edits
  status: string
  dialog: null | 'relink' | 'package' | 'export' | 'settings' | 'versions' | 'styles'
  sideTab: 'media' | 'notes' | 'clip' | 'luts' | 'captions' | 'transcript'
  rightTab: 'ai' | 'sound' | 'help' // what the right-hand side shows
  startScreen: boolean // the start screen lies over the editor (components/StartScreen.tsx)
  start: StartInfo | null // what it lists: the projects opened lately, the version, "show at start"
  source: string | null // the media file open in the source monitor (its id), or none
  activeMonitor: 'program' | 'source' // which monitor the keyboard plays and marks (click one to choose)
  tool: Tool // what dragging on the timeline does
  snap: boolean // clips and edges click onto cuts, the playhead and markers while dragging
  showKeys: boolean // each button shows its key on it (Help has the switch; kept by main in the editor's settings.json)
  targets: { video: string; audio: string } // the tracks Insert and Overwrite put the picture and the sound on
  linked: boolean // linked selection: clicking a clip also takes the clips linked to it (its own sound)
  moveClip: string | null // the video / picture clip whose box is shown in the viewer for dragging (double-click it there)
  maskEdit: string | null // the clip whose mask can be dragged in the viewer ("Move in picture" in the Clip tab)
  sceneSubject: string | null // a 3D shot: the subject picked in the Clip tab or in the picture (its id)
  curves: boolean // the Curves panel is open (above the timeline)
  cleanTick: number // goes up whenever a noise-reduction job moves on (see clean.ts)
  proxyTick: number // the same for the lighter copies of heavy footage (see proxy.ts)
  lutTick: number // goes up when a LUT's table arrives or the library changes (see lut.ts)
  stableTick: number // goes up whenever a stabilizing job moves on (see stable.ts)
  reverseTick: number // the same for the backwards copies of clips that play in reverse (see reverse.ts)
  luts: { name: string; where: 'editor' | 'project'; size: number }[] | null // the LUT files there are to choose from (null = not asked yet)
  useProxies: boolean // the preview shows the lighter copies (off = the originals, to check sharpness)
  proxyOfferHidden: boolean // "Not now" on the offer to make lighter copies (until the editor is started again)
  guides: string[] // the guides chosen for the program monitor (see shared/guides.ts); a view aid, never exported
  guidesOn: boolean // ... and whether they are showing
  myGuides: import('../../shared/guides').Guide[] // the user's own guides (kept with the editor)
  mediaQuery: string // what is typed in the Media tab's search box
  folded: string[] // the groups of settings in the side panels that are folded away (see components/Section.tsx); a habit, kept on this computer
  mediaFocus: number // goes up when the search box should take the keyboard (Ctrl+F)
  mediaReveal: { id: string; tick: number } | null // "Show in Media": the file the Media tab should select and scroll to (tick: asked again)
  // How closely the program monitor looks at the frame: a view aid, never part of the video. null = the
  // whole frame fitted to the panel. zoom: 1 = one pixel of the frame is one pixel of the screen.
  // x, y: the point of the frame (0..1) that sits in the middle of the panel.
  programView: { zoom: number; x: number; y: number } | null
  mixer: boolean // the Mixer panel is open (above the timeline)
  mixerTrack: string | null // the track whose EQ and compressor the Mixer shows
  maskDraw: string | null // the clip a mask is being drawn on: each click in the viewer places a corner
  maskPen: boolean // drawing with the pen instead: hold the mouse button down and draw the outline in one go
  contextMenu: { x: number; y: number; items: import('./menu').MenuEntry[] } | null // the right-click menu that is open
  cutPreview: { start: number; end: number }[] // words picked in the Transcript tab: the stretches they would remove
  speech: null | { name: string; fraction: number; done: number; total: number } // a transcription in progress
  exportPresets: ExportPreset[] // the user's own export presets (the ready-made ones are in export-presets.ts)
  templates: import('../../shared/templates').Template[] // groups of clips saved for reuse (kept with the editor)
  rules: import('../../shared/rules').Rule[] // what an AI should remember for every video (kept with the editor)
  videoStyles: import('../../shared/video-styles').VideoStyle[] // the owner's own video styles (kept with the editor)
  keys: Record<string, string[]> // the user's own keyboard shortcuts (command id -> keys); see keymap.ts
  styles: StyleLibrary // the user's saved title and caption looks (kept with the editor, not in the project)
  recovery: null | { file: string | null; project: Project; savedAt: number; closedUnsaved?: boolean } // unsaved work found at start-up
  agent: AgentState // the editor's own AI helper (Claude Code / Codex started by the editor)
  agentLoaded: boolean // main has said which AI programs are on this computer (before that, `agent` is only a guess)
  aiListening: boolean // an AI is waiting for notes right now, so new notes reach it at once
  notesQueued: string[] // notes the owner has sent that no AI has picked up yet (it is busy with others)
  noteMode: boolean // the viewer is waiting for the user to circle something
  activity: ActivityItem[]
  questions: Question[] // questions from the AI that are waiting for an answer
  usage: Usage
}

// Which groups of settings are folded away is remembered on this computer (not in a project).
export const FOLD_KEY = 'vedit-folded'
// Someone who has never folded anything finds the groups a beginner rarely needs folded away
// (the owner's choice). A test copy starts with everything open: suites click on those settings.
export const FOLDED_FOR_BEGINNERS = ['blend mode', 'mask', 'stabilize']
function foldedAtStart(): string[] {
  const fresh = () => (window.api?.isTest ? [] : [...FOLDED_FOR_BEGINNERS])
  try {
    const raw = localStorage.getItem(FOLD_KEY)
    if (raw === null) return fresh()
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.map(String) : fresh()
  } catch {
    return fresh()
  }
}

let state: EditorState = {
  project: emptyProject(),
  file: null,
  dirty: false,
  savedAt: 0,
  saveShown: 0,
  selection: [],
  offline: [],
  zoom: 40,
  past: [],
  future: [],
  liveSync: true,
  externalPending: false,
  status: '',
  dialog: null,
  sideTab: 'media',
  rightTab: 'ai',
  startScreen: !!window.api?.startAtLaunch,
  start: null,
  source: null,
  activeMonitor: 'program',
  tool: 'select',
  snap: true,
  showKeys: true,
  targets: { video: 'V1', audio: 'A1' },
  linked: true,
  moveClip: null,
  maskEdit: null,
  sceneSubject: null,
  curves: false,
  cleanTick: 0,
  proxyTick: 0,
  lutTick: 0,
  stableTick: 0,
  reverseTick: 0,
  luts: null,
  useProxies: true,
  proxyOfferHidden: false,
  guides: [],
  guidesOn: false,
  myGuides: [],
  mediaQuery: '',
  folded: foldedAtStart(),
  mediaFocus: 0,
  mediaReveal: null,
  programView: null,
  mixer: false,
  mixerTrack: null,
  maskDraw: null,
  maskPen: false,
  contextMenu: null,
  cutPreview: [],
  speech: null,
  exportPresets: [],
  templates: [],
  rules: [],
  videoStyles: [],
  keys: {},
  styles: { text: [], captions: [] },
  recovery: null,
  agent: { helper: 'off', send: 'hold', available: { claude: false, codex: false }, busy: null, needsLogin: null, runs: 0, tokens: 0 },
  agentLoaded: false,
  aiListening: false,
  notesQueued: [],
  noteMode: false,
  activity: [],
  questions: [],
  usage: { calls: 0, textTokens: 0, imageTokens: 0, images: 0 }
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const getState = () => state
export function setState(patch: Partial<EditorState>): void {
  state = { ...state, ...patch }
  emit()
  if ('project' in patch && patch.dirty) scheduleAutosave()
  if ('project' in patch || 'dirty' in patch || 'file' in patch) scheduleRecovery()
}
export function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useStore<T>(sel: (s: EditorState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state))
}

let activitySeq = 0
export function logActivity(kind: ActivityItem['kind'], text: string): void {
  const item = { id: `act_${++activitySeq}`, at: Date.now(), kind, text }
  setState({ activity: [...state.activity.slice(-299), item] })
}

// ---- history ----
const LIMIT = 300
export function commit(next: Project, prev: Project = state.project): void {
  setState({ project: next, past: [...state.past.slice(-LIMIT), prev], future: [], dirty: true })
}
// Live update during a drag; the drag calls commit(final, before) on release.
export function setLive(next: Project): void {
  state = { ...state, project: next }
  emit()
}
export function undo(): void {
  const prev = state.past[state.past.length - 1]
  if (!prev) return
  setState({ project: prev, past: state.past.slice(0, -1), future: [state.project, ...state.future], dirty: true })
}
export function redo(): void {
  const next = state.future[0]
  if (!next) return
  setState({ project: next, past: [...state.past, state.project], future: state.future.slice(1), dirty: true })
}

// ---- autosave (Live sync) ----
let autosaveTimer: number | undefined
function scheduleAutosave(): void {
  if (!state.liveSync || !state.file) return
  window.clearTimeout(autosaveTimer)
  autosaveTimer = window.setTimeout(async () => {
    const { project, file } = state
    if (!file) return
    const saved = await window.api.saveProject(project, file)
    if (saved && state.project === project) setState({ dirty: false, savedAt: Date.now() })
  }, 600)
}

// ---- recovery copy of unsaved work ----
let recoveryTimer: number | undefined
function scheduleRecovery(): void {
  window.clearTimeout(recoveryTimer)
  recoveryTimer = window.setTimeout(() => {
    const s = state
    if (s.recovery) return // an older recovery copy is still waiting for the user's decision
    const hasContent = s.project.media.length > 0 || s.project.clips.length > 0
    if (hasContent && (s.dirty || !s.file)) window.api.saveRecovery({ file: s.file, project: s.project, savedAt: Date.now() })
    else window.api.clearRecovery()
  }, 1500)
}

// ---- playhead (separate store: changes every frame) ----
let playhead = { time: 0, playing: false }
const phListeners = new Set<() => void>()
export const getPlayhead = () => playhead
export function setPlayhead(patch: Partial<typeof playhead>): void {
  playhead = { ...playhead, ...patch }
  phListeners.forEach((l) => l())
}
export function usePlayhead() {
  return useSyncExternalStore(
    (l) => {
      phListeners.add(l)
      return () => phListeners.delete(l)
    },
    () => playhead
  )
}

// True on a computer with no AI to work with: neither Claude Code nor Codex is installed, no chat
// is watching for notes and no AI has said or asked anything since the editor opened. The editor is
// whole without one, so the panels then say so in plain words instead of waiting for an AI
// (a tester with no AI set up: noai-test).
export const noAi = (s: Pick<EditorState, 'agentLoaded' | 'agent' | 'aiListening' | 'activity' | 'questions'>): boolean =>
  s.agentLoaded && !s.agent.available.claude && !s.agent.available.codex && !s.aiListening && !s.questions.length && !s.activity.some((a) => a.kind === 'ai' || a.kind === 'question')
