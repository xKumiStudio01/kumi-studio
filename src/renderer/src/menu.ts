// Right-click menus. A menu is a plain list of entries; whatever is right-clicked builds its list
// and calls openMenu. ContextMenu.tsx shows it. Every item runs a command that already exists
// (the same ones the buttons, the keys and the AI use), and shows that command's key next to it.
import { clipEnd, isDrawn } from '../../shared/project'
import { addScene,
  addAdjustment,
  addMarker,
  addText,
  copyClips,
  cutClips,
  cutScenes,
  cutTime,
  freezeFrame,
  hasClipboard,
  linkClips,
  markSelection,
  openSequence,
  pasteClipboard,
  remove,
  insertTemplate,
  saveTemplate,
  sequenceFromClips,
  setClipsEnabled,
  setDissolve,
  setMask,
  setSpeed,
  toggleReverse,
  showInMedia,
  split,
  unlinkClips
} from './actions'
import { engine } from './engine'
import { hintFor } from './keymap'
import { withClipColor, withFx } from './ops'
import { commit, getState, setState } from './store'

export interface MenuItem {
  label: string
  run?: () => unknown
  hint?: string // the key that does the same, shown on the right
  disabled?: boolean
  danger?: boolean // deletes something
  checked?: boolean
  why?: string // a tooltip (say, why it is greyed out)
}
export type MenuEntry = MenuItem | 'sep' | { title: string }

// Show a menu where the mouse is. Lines with nothing between them are tidied away.
export function openMenu(e: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, entries: (MenuEntry | null | false | undefined)[]): void {
  e.preventDefault()
  e.stopPropagation()
  const items: MenuEntry[] = []
  for (const it of entries) {
    if (!it) continue
    if (it === 'sep' && (!items.length || items[items.length - 1] === 'sep' || (typeof items[items.length - 1] === 'object' && 'title' in (items[items.length - 1] as object)))) continue
    items.push(it)
  }
  while (items.length && items[items.length - 1] === 'sep') items.pop()
  if (items.some((it) => it !== 'sep' && !('title' in it))) setState({ contextMenu: { x: e.clientX, y: e.clientY, items } })
}
export const closeMenu = (): void => {
  if (getState().contextMenu) setState({ contextMenu: null })
}

const key = (id: string): string => hintFor(id, getState().keys)
const showClipTab = (focusName = false) => {
  setState({ sideTab: 'clip' })
  if (focusName)
    window.setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>('.clip-name-input')
      el?.focus()
      el?.select()
    }, 60)
}

// A clip on the timeline (it is selected before this is called). time: where the mouse was.
export function clipMenu(clipId: string, time: number): (MenuEntry | null)[] {
  const s = getState()
  const p = s.project
  const c = p.clips.find((x) => x.id === clipId)
  if (!c) return []
  const sel = s.selection.includes(clipId) ? s.selection : [clipId]
  const picked = p.clips.filter((x) => sel.includes(x.id))
  const m = p.media.find((x) => x.id === c.mediaId)
  const video = p.tracks.find((t) => t.id === c.trackId)?.kind === 'video'
  const fps = p.settings.fps
  const inside = time > c.start + 0.5 / fps && time < clipEnd(c) - 0.5 / fps
  const anyOff = picked.some((x) => x.off)
  const linked = picked.some((x) => x.linkId)
  const file = !isDrawn(c)
  const speed = c.freeze ? 0 : c.speed || 1
  const name = c.kind === 'text' ? `Title: ${(c.text?.text || '').split('\n')[0].slice(0, 28)}` : c.kind === 'shape' ? c.shape?.name || 'Shape' : c.kind === 'scene' ? c.name || c.scene?.name || '3D shot' : c.kind === 'adjust' ? c.name || 'Adjustment layer' : c.name || m?.name || 'Clip'
  const speedItem = (label: string, value: number): MenuItem => ({ label, checked: Math.abs(speed - value) < 0.001, run: () => setSpeed({ speed: value }) })
  return [
    { title: picked.length > 1 ? `${picked.length} clips` : name },
    { label: 'Cut', hint: key('cut'), run: () => cutClips({}) },
    { label: 'Copy', hint: key('copy'), run: () => copyClips({}) },
    { label: 'Paste here', hint: key('paste'), disabled: !hasClipboard(), why: hasClipboard() ? undefined : 'Nothing has been copied yet', run: () => pasteClipboard({ at: time }) },
    'sep',
    {
      label: 'Split here',
      hint: key('split'),
      disabled: !inside,
      run: () => {
        engine.seek(time)
        split()
      }
    },
    file && video && m?.kind === 'video' && !m.sequenceId && !c.freeze
      ? { label: 'Cut at scene changes', disabled: !!c.reverse, why: c.reverse ? 'Not for a clip that plays backwards' : 'For a film that came as one file: finds the cuts inside this clip and cuts it there, sound included, so every shot is a clip of its own', run: () => cutScenes() }
      : null,
    { label: 'Delete (leaves a gap)', hint: key('delete'), danger: true, run: () => remove(false) },
    { label: 'Ripple delete (closes the gap)', hint: key('rippleDelete'), danger: true, run: () => remove(true) },
    'sep',
    { label: anyOff ? 'Turn back on' : 'Turn off', hint: key('toggleClip'), run: () => setClipsEnabled({ on: anyOff }) },
    { label: 'Rename…', run: () => showClipTab(true) },
    {
      label: picked.length > 1 ? 'Mark these clips as a section' : 'Mark this clip as a section',
      why: 'A marker that covers it, with room for a name and notes',
      run: () => {
        const from = Math.min(...picked.map((x) => x.start))
        const to = Math.max(...picked.map((x) => clipEnd(x)))
        const r = addMarker({ time: from, end: to })
        window.dispatchEvent(new CustomEvent('vedit-marker-open', { detail: r.id })) // open it, ready for a name and notes
      }
    },
    { label: picked.length > 1 ? 'In and Out around these clips' : 'In and Out around this clip', hint: key('markSelection'), why: 'Marks the stretch they cover as the In / Out range, for example to export just that part', run: () => void markSelection({ ids: sel }) },
    linked ? { label: 'Unlink picture and sound', hint: key('link'), run: () => unlinkClips({}) } : picked.length > 1 ? { label: 'Link these clips', hint: key('link'), run: () => linkClips({}) } : null,
    'sep',
    video && c.kind !== 'adjust' ? { label: 'Cross dissolve at its start', hint: key('dissolve'), run: () => setDissolve({ ids: [clipId] }) } : null,
    file && video && m?.kind === 'video' && !m.sequenceId ? { label: 'Freeze frame here', disabled: !inside, run: () => freezeFrame({ at: time, id: clipId }) } : null,
    file && m?.kind !== 'image' ? speedItem('Speed: half (50%)', 0.5) : null,
    file && m?.kind !== 'image' ? speedItem('Speed: normal (100%)', 1) : null,
    file && m?.kind !== 'image' ? speedItem('Speed: double (200%)', 2) : null,
    file && m && m.kind !== 'image' && !m.sequenceId && !c.freeze ? { label: 'Play backwards', hint: key('reverse'), checked: !!c.reverse, why: 'From its end to its start, at the speed it has', run: () => toggleReverse() } : null,
    'sep',
    picked.some((x) => x.color || x.fx)
      ? {
          label: 'Reset color and effects',
          run: () => {
            const ids = new Set(sel)
            commit(withFx(withClipColor(getState().project, ids, null), ids, null))
          }
        }
      : null,
    picked.some((x) => x.mask) ? { label: 'Take the mask off', run: () => setMask({ ids: sel, off: true }) } : null,
    'sep',
    { label: picked.length > 1 ? 'Make a sequence from these clips' : 'Make a sequence from this clip', why: 'Puts them in a sequence of their own and leaves that sequence here as one clip', run: () => sequenceFromClips({}) },
    {
      label: picked.length > 1 ? 'Save these clips as a template' : 'Save this clip as a template',
      why: 'Keeps them, as they are now, for reuse in any project. Templates are in the Media tab.',
      run: () => {
        saveTemplate({})
        setState({ sideTab: 'media' })
      }
    },
    m?.sequenceId ? { label: 'Open this sequence', run: () => openSequence({ id: m.sequenceId! }) } : null,
    'sep',
    file && m ? { label: 'Show in Media', why: 'Finds the file this clip comes from in the Media tab: selects it, opens its folder and scrolls to it', run: () => showInMedia({ id: clipId }) } : null,
    { label: 'Show its settings (Clip tab)', run: () => showClipTab() }
  ]
}

// An empty spot on a track. time: where the mouse was.
export function laneMenu(trackId: string, time: number): (MenuEntry | null)[] {
  const p = getState().project
  const t = p.tracks.find((x) => x.id === trackId)
  if (!t) return []
  // a stretch with nothing on any track around the mouse can be closed up
  const covered = p.clips.some((c) => c.start <= time + 1e-6 && clipEnd(c) > time + 1e-6)
  const from = Math.max(0, ...p.clips.filter((c) => clipEnd(c) <= time + 1e-6).map((c) => clipEnd(c)))
  const after = p.clips.filter((c) => c.start >= time - 1e-6).map((c) => c.start)
  const to = after.length ? Math.min(...after) : -1
  const gap = !covered && to > from + 1e-6
  const onTrack = p.clips.filter((c) => c.trackId === trackId).map((c) => c.id)
  const none = !hasClipboard()
  return [
    { title: `${t.name} at ${time.toFixed(2)}s` },
    { label: 'Paste here', hint: key('paste'), disabled: none, why: none ? 'Nothing has been copied yet' : undefined, run: () => pasteClipboard({ at: time }) },
    { label: 'Paste here and make room for it', hint: key('pasteInsert'), disabled: none, why: 'Everything after this point moves later by the length of what is pasted, so nothing gets covered', run: () => pasteClipboard({ at: time, insert: true }) },
    'sep',
    { label: 'Add a marker here', hint: key('addMarker'), run: () => addMarker({ time }) },
    t.kind === 'video' ? { label: 'Add a title here', hint: key('addText'), run: () => addText({ time }) } : null,
    t.kind === 'video' ? { label: 'Add an adjustment layer here', run: () => addAdjustment({ time }) } : null,
    t.kind === 'video' ? { label: 'Add a 3D shot here', why: 'A small scene with a camera and stand-ins, to work a shot out before it is filmed or generated', run: () => addScene({ time }) } : null,
    ...(t.kind === 'video' ? getState().templates.slice(0, 8).map((tp) => ({ label: `Add the template "${tp.name}" here`, run: () => insertTemplate({ template: tp.id, time, track: t.id }) })) : []),
    'sep',
    { label: 'Close this gap', disabled: !gap, why: gap ? 'Moves everything after the gap earlier, on every track' : 'Only where no track has a clip, and something comes after', run: () => cutTime([{ start: from, end: to }], 'Closed a gap') },
    { label: `Select everything on ${t.name}`, disabled: !onTrack.length, run: () => setState({ selection: onTrack }) },
    { label: 'Move the playhead here', run: () => engine.seek(time) }
  ]
}
