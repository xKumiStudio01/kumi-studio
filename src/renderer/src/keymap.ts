// Keyboard shortcuts as data. Every shortcut is a named command with its default keys; the user
// can give any command other keys (Help tab), and only those changes are saved (user/keys.json in
// the editor's folder, so they travel with it). What each command DOES is in App.tsx (RUN).
//
// A key is written like "S", "Ctrl+K", "Shift+ArrowLeft", "Ctrl+Shift+M", "Space", ",".
export interface Command {
  id: string
  group: string
  label: string
  keys: string[] // the default keys (first = the one shown in hints)
}

export const COMMANDS: Command[] = [
  { id: 'play', group: 'Playing', label: 'Play / pause', keys: ['Space'] },
  { id: 'shuttleForward', group: 'Playing', label: 'Play forwards. Press again to go faster (2×, 4×, 8×)', keys: ['L'] },
  { id: 'shuttleStop', group: 'Playing', label: 'Stop', keys: ['K'] },
  { id: 'shuttleBack', group: 'Playing', label: 'Play backwards (picture only). Press again to go faster', keys: ['J'] },
  { id: 'stepBack', group: 'Playing', label: 'One frame back', keys: ['ArrowLeft'] },
  { id: 'stepForward', group: 'Playing', label: 'One frame forward', keys: ['ArrowRight'] },
  { id: 'step10Back', group: 'Playing', label: 'Ten frames back', keys: ['Shift+ArrowLeft'] },
  { id: 'step10Forward', group: 'Playing', label: 'Ten frames forward', keys: ['Shift+ArrowRight'] },
  { id: 'prevCut', group: 'Playing', label: 'Jump to the cut before', keys: ['ArrowUp'] },
  { id: 'nextCut', group: 'Playing', label: 'Jump to the cut after', keys: ['ArrowDown'] },
  { id: 'goStart', group: 'Playing', label: 'Go to the start', keys: ['Home'] },
  { id: 'goEnd', group: 'Playing', label: 'Go to the end', keys: ['End'] },

  { id: 'split', group: 'Cutting and deleting', label: 'Split at the playhead', keys: ['S', 'Ctrl+K'] },
  { id: 'delete', group: 'Cutting and deleting', label: 'Delete the selected clips (leaves a gap)', keys: ['Delete', 'Backspace'] },
  { id: 'rippleDelete', group: 'Cutting and deleting', label: 'Ripple delete: delete the selected clips and close the gap', keys: ['Shift+Delete', 'Shift+Backspace'] },
  { id: 'trimBefore', group: 'Cutting and deleting', label: 'Remove from the cut before the playhead up to the playhead, and close the gap', keys: ['Q'] },
  { id: 'trimAfter', group: 'Cutting and deleting', label: 'Remove from the playhead to the next cut, and close the gap', keys: ['W'] },
  { id: 'copy', group: 'Cutting and deleting', label: 'Copy the selected clips', keys: ['Ctrl+C'] },
  { id: 'cut', group: 'Cutting and deleting', label: 'Cut the selected clips (copy them and take them off the timeline)', keys: ['Ctrl+X'] },
  { id: 'paste', group: 'Cutting and deleting', label: 'Paste at the playhead, over what is there', keys: ['Ctrl+V'] },
  { id: 'pasteInsert', group: 'Cutting and deleting', label: 'Paste at the playhead and push everything after it later', keys: ['Ctrl+Shift+V'] },
  { id: 'toggleClip', group: 'Cutting and deleting', label: 'Turn the selected clips off or back on (off: not shown, not heard, not exported)', keys: ['Shift+E'] },
  { id: 'undo', group: 'Cutting and deleting', label: 'Undo', keys: ['Ctrl+Z'] },
  { id: 'redo', group: 'Cutting and deleting', label: 'Redo', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'] },

  { id: 'tool.select', group: 'Timeline tools', label: 'Select: move clips, trim an edge', keys: ['V'] },
  { id: 'tool.ripple', group: 'Timeline tools', label: 'Ripple trim: drag an edge, everything after it moves along', keys: ['B'] },
  { id: 'tool.roll', group: 'Timeline tools', label: 'Roll: drag the cut between two clips', keys: ['R'] },
  { id: 'tool.slip', group: 'Timeline tools', label: 'Slip: drag a clip to show an earlier or later part of its footage', keys: ['Y'] },
  { id: 'tool.slide', group: 'Timeline tools', label: 'Slide: drag a clip between its neighbours', keys: ['U'] },
  { id: 'tool.razor', group: 'Timeline tools', label: 'Razor: click a clip to cut it there', keys: ['C'] },

  { id: 'insert', group: 'Source monitor', label: 'Insert the marked part at the playhead; everything after moves later', keys: [','] },
  { id: 'overwrite', group: 'Source monitor', label: 'Overwrite: put the marked part at the playhead over what is there', keys: ['.'] },

  { id: 'markIn', group: 'In / Out', label: 'Mark In (on the timeline, or on the file while the Source monitor has the keyboard)', keys: ['I'] },
  { id: 'markOut', group: 'In / Out', label: 'Mark Out', keys: ['O'] },
  { id: 'goToIn', group: 'In / Out', label: 'Go to In', keys: ['Shift+I'] },
  { id: 'goToOut', group: 'In / Out', label: 'Go to Out', keys: ['Shift+O'] },
  { id: 'clearIn', group: 'In / Out', label: 'Clear In', keys: ['Ctrl+Shift+I'] },
  { id: 'clearOut', group: 'In / Out', label: 'Clear Out', keys: ['Ctrl+Shift+O'] },
  { id: 'clearRange', group: 'In / Out', label: 'Clear In and Out', keys: ['Alt+X', 'Ctrl+Shift+X'] },
  { id: 'markSelection', group: 'In / Out', label: 'In and Out around the selected clips (nothing selected: the clip under the playhead)', keys: ['/'] },

  { id: 'addMarker', group: 'Markers and notes', label: 'Add a marker at the playhead', keys: ['M'] },
  { id: 'nextMarker', group: 'Markers and notes', label: 'Go to the next marker', keys: ['Shift+M'] },
  { id: 'prevMarker', group: 'Markers and notes', label: 'Go to the marker before', keys: ['Ctrl+Shift+M'] },
  { id: 'addNote', group: 'Markers and notes', label: 'Add a note: circle something in the picture for the AI', keys: ['N'] },

  { id: 'addText', group: 'Clips, titles and transitions', label: 'Add a title at the playhead', keys: ['T'] },
  { id: 'dissolve', group: 'Clips, titles and transitions', label: 'Cross dissolve on the selected clips, or on the nearest cut (pick another kind of transition in the Clip tab)', keys: ['Ctrl+D'] },
  { id: 'link', group: 'Clips, titles and transitions', label: 'Link / unlink the selected clips', keys: ['Ctrl+L'] },
  { id: 'reverse', group: 'Clips, titles and transitions', label: 'Reverse: the selected clips play backwards, or forwards again', keys: ['Shift+R'] },
  { id: 'selectAll', group: 'Clips, titles and transitions', label: 'Select every clip', keys: ['Ctrl+A'] },

  { id: 'snap', group: 'View', label: 'Snapping on / off', keys: ['Shift+S'] },
  { id: 'zoomIn', group: 'View', label: 'Zoom the timeline in', keys: ['=', '+'] },
  { id: 'zoomOut', group: 'View', label: 'Zoom the timeline out', keys: ['-'] },
  { id: 'fit', group: 'View', label: 'Fit the whole timeline in view', keys: ['\\'] },
  { id: 'findMedia', group: 'View', label: 'Search the Media tab', keys: ['Ctrl+F'] },
  { id: 'guides', group: 'View', label: 'Show or hide the guides over the picture (safe areas)', keys: ["'"] },
  { id: 'help', group: 'View', label: 'Show or hide the list of shortcuts', keys: ['F1', '?'] },

  { id: 'save', group: 'File', label: 'Save', keys: ['Ctrl+S'] },
  { id: 'saveAs', group: 'File', label: 'Save as', keys: ['Ctrl+Shift+S'] },
  { id: 'open', group: 'File', label: 'Open a project', keys: ['Ctrl+O'] },
  { id: 'import', group: 'File', label: 'Import media', keys: ['Ctrl+I'] },
  { id: 'export', group: 'File', label: 'Export', keys: ['Ctrl+M'] }
]
export const GROUP_ORDER = [...new Set(COMMANDS.map((c) => c.group))]
const BY_ID = new Map(COMMANDS.map((c) => [c.id, c]))
export const findCommand = (id: string) => BY_ID.get(id)

// Keys that always mean the same thing and cannot be given to a command.
export const RESERVED: Record<string, string> = { Escape: 'Esc always cancels or clears the selection', F12: 'F12 is kept for the developer tools' }
export const MAX_KEYS = 3 // keys one command can have

// The user's changes: command id -> its keys (an empty list = no key). Commands not in here use their defaults.
export type KeyOverrides = Record<string, string[]>

// Ready-made sets.
export const KEY_PRESETS: { id: string; name: string; what: string; overrides: KeyOverrides }[] = [
  { id: 'default', name: 'Editor default', what: 'Premiere keys, except S splits, N adds a note and R is the Roll tool.', overrides: {} },
  { id: 'premiere', name: 'Closer to Premiere', what: 'N is the Roll tool, the note moves to Shift+N, splitting is Ctrl+K only, and S turns snapping on and off.', overrides: { 'tool.roll': ['N'], addNote: ['Shift+N'], split: ['Ctrl+K'], snap: ['S'] } }
]

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'NumLock', 'ScrollLock', 'OS', 'ContextMenu', 'Dead', 'Unidentified', 'Process'])
// The key a keyboard event stands for ("Ctrl+Shift+M"), or null while only a modifier is down.
export function comboOf(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  const k = e.key
  if (!k || MODIFIER_KEYS.has(k)) return null
  const name = k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k
  const mods: string[] = []
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  // a symbol typed with Shift ("?", "+") already says so; letters and named keys carry Shift
  if (e.shiftKey && (k.length > 1 || k === ' ' || /[a-z]/i.test(k))) mods.push('Shift')
  return [...mods, name].join('+')
}
// Tidy a key somebody wrote by hand ("ctrl + shift + m" -> "Ctrl+Shift+M"); null if it is not one.
export function cleanCombo(text: string): string | null {
  const parts = String(text || '')
    .split('+')
    .map((x) => x.trim())
  if (String(text).trim() === '+') return '+'
  if (String(text).trim().endsWith('++') || /\+\s*\+$/.test(String(text))) parts.splice(parts.length - 2, 2, '+')
  const key = parts.pop()
  if (!key) return null
  const mods = new Set(parts.map((m) => m.toLowerCase()))
  for (const m of mods) if (!['ctrl', 'control', 'cmd', 'alt', 'shift'].includes(m)) return null
  const named = ['Escape', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Delete', 'Backspace', 'Enter', 'Tab', 'PageUp', 'PageDown', 'Insert', ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`)]
  const spoken: Record<string, string> = { esc: 'Escape', left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', del: 'Delete', spacebar: 'Space' }
  const name = named.find((n) => n.toLowerCase() === key.toLowerCase()) || spoken[key.toLowerCase()] || (key.length === 1 ? key.toUpperCase() : null)
  if (!name) return null
  const out: string[] = []
  if (mods.has('ctrl') || mods.has('control') || mods.has('cmd')) out.push('Ctrl')
  if (mods.has('alt')) out.push('Alt')
  if (mods.has('shift')) out.push('Shift')
  return [...out, name].join('+')
}
const PRETTY: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Backspace: 'Backspace', Delete: 'Delete', ' ': 'Space' }
// How a key is shown to people: "Ctrl + Shift + M", "←".
export function pretty(combo: string): string {
  if (combo === '+') return '+'
  const parts = combo.endsWith('++') ? [...combo.slice(0, -2).split('+'), '+'] : combo.split('+')
  return parts.map((p) => PRETTY[p] || p).join(' + ')
}

// The keys a command has now.
export function keysFor(id: string, overrides: KeyOverrides): string[] {
  const c = BY_ID.get(id)
  if (!c) return []
  return overrides[id] ? overrides[id] : c.keys
}
// The first key of a command, ready to show in a hint ("S"), or '' when it has none.
export const hintFor = (id: string, overrides: KeyOverrides): string => {
  const k = keysFor(id, overrides)[0]
  return k ? pretty(k) : ''
}
// Which command a key runs.
export function commandFor(combo: string, overrides: KeyOverrides): Command | undefined {
  return COMMANDS.find((c) => keysFor(c.id, overrides).includes(combo))
}
// Only what differs from the defaults is kept.
export function tidy(overrides: KeyOverrides): KeyOverrides {
  const out: KeyOverrides = {}
  for (const c of COMMANDS) {
    const k = overrides[c.id]
    if (!k) continue
    const clean = [...new Set(k)].slice(0, MAX_KEYS)
    if (clean.length !== c.keys.length || clean.some((x, i) => x !== c.keys[i])) out[c.id] = clean
  }
  return out
}
// Give a command a key (index: which of its keys to replace; past the end = add one; combo null = take that key away).
// A key can belong to one command only: `takenFrom` is the command that lost it.
export function withKeyFor(overrides: KeyOverrides, id: string, index: number, combo: string | null): { overrides: KeyOverrides; takenFrom?: Command } {
  const next: KeyOverrides = { ...overrides }
  let takenFrom: Command | undefined
  if (combo) {
    const other = commandFor(combo, overrides)
    if (other && other.id !== id) {
      takenFrom = other
      next[other.id] = keysFor(other.id, overrides).filter((k) => k !== combo)
    }
  }
  const mine = [...keysFor(id, overrides)]
  if (combo === null) mine.splice(index, 1)
  else if (!mine.includes(combo)) {
    if (index < mine.length) mine[index] = combo
    else mine.push(combo)
  }
  next[id] = mine.slice(0, MAX_KEYS)
  return { overrides: tidy(next), takenFrom }
}

// While the Help tab waits for "press the key you want", the editor's own shortcuts stand still.
export const capture = { on: false }
