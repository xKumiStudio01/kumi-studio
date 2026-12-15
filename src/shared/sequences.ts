// Several sequences (timelines) in one project.
//
// The OPEN sequence is the project's own top level (settings, tracks, clips, markers, In / Out,
// notes, captions), exactly as before there were sequences, so everything that edits a timeline
// works on it unchanged. The other sequences wait in project.sequences. Opening one swaps the two.
// Media, folders and transcripts are shared by all of them.
//
// Once a project has two or more sequences, each has a stand-in in the media list (a MediaItem with
// sequenceId). Putting that item on a timeline is how one sequence is used inside another: to the
// timeline it is a clip like any other, with a picture and sound, as long as the sequence.
import { Captions, Clip, clipEnd, emptyProject, Marker, MediaItem, newId, Note, Project, ProjectSettings, Track } from './project'

export interface Sequence {
  id: string
  name: string
  settings: ProjectSettings
  tracks: Track[]
  clips: Clip[]
  inPoint?: number | null
  outPoint?: number | null
  notes?: Note[]
  markers?: Marker[]
  captions?: Captions
  closed?: boolean // its tab is put away: the sequence is kept, and listed in the Media tab (never set on the open one)
}
export const SEQUENCE_PATH = 'sequence://' // what a stand-in has for a file path
export const MAX_NEST = 4 // sequences inside sequences, this deep at most
export const isSequenceMedia = (m?: { sequenceId?: string } | null): boolean => !!m?.sequenceId

// the open sequence's id, name and place in the row of tabs (a project from before sequences has one, unnamed)
export const openInfo = (p: Project): { id: string; name: string; at: number } => p.sequence || { id: 'seq_1', name: 'Sequence 1', at: 0 }

// The open sequence as a record like the others.
export function currentSequence(p: Project): Sequence {
  const o = openInfo(p)
  const s: Sequence = { id: o.id, name: o.name, settings: p.settings, tracks: p.tracks, clips: p.clips }
  if (p.inPoint != null) s.inPoint = p.inPoint
  if (p.outPoint != null) s.outPoint = p.outPoint
  if (p.notes) s.notes = p.notes
  if (p.markers) s.markers = p.markers
  if (p.captions) s.captions = p.captions
  return s
}
// Every sequence, in the order of the tabs.
export function allSequences(p: Project): Sequence[] {
  const others = p.sequences || []
  const at = Math.max(0, Math.min(others.length, openInfo(p).at))
  return [...others.slice(0, at), currentSequence(p), ...others.slice(at)]
}
// The ones that have a tab: every sequence that was not put away (the open one always has one).
export const shownSequences = (p: Project): Sequence[] => allSequences(p).filter((s) => !s.closed)
// the tab to go to when the one at `at` goes away: the nearest one showing before it, else after it
const nearestShown = (all: Sequence[], at: number): Sequence | undefined =>
  all.slice(0, at).reverse().find((s) => !s.closed) || all.slice(at + 1).find((s) => !s.closed)
export const sequenceDuration =(s: { clips: Clip[] }): number => s.clips.reduce((d, c) => Math.max(d, clipEnd(c)), 0)
export function findSequence(p: Project, ref?: string | null): Sequence | undefined {
  if (!ref) return undefined
  const all = allSequences(p)
  const key = String(ref).toLowerCase()
  return all.find((s) => s.id === ref) || all.find((s) => s.name.toLowerCase() === key)
}

const standInId = (seqId: string) => `seqm_${seqId}`
function standIn(s: Sequence, old?: MediaItem): MediaItem {
  return {
    ...(old || {}),
    id: old?.id || standInId(s.id),
    name: s.name,
    path: SEQUENCE_PATH + s.id,
    kind: 'video',
    duration: Math.round(sequenceDuration(s) * 1e6) / 1e6,
    width: s.settings.width,
    height: s.settings.height,
    fps: s.settings.fps,
    hasVideo: true,
    hasAudio: true,
    sequenceId: s.id
  }
}
// Keeps the stand-ins in step: one per sequence while there are two or more (none otherwise), each
// with its sequence's name, size and length. Returns the same project when nothing had to change.
export function withSequenceMedia(p: Project): Project {
  const all = allSequences(p)
  const want = all.length > 1 ? all : []
  const have = p.media.filter((m) => m.sequenceId)
  const next: MediaItem[] = []
  let changed = have.length !== want.length
  for (const s of want) {
    const old = have.find((m) => m.sequenceId === s.id)
    const m = standIn(s, old)
    if (!old || JSON.stringify(old) !== JSON.stringify(m)) changed = true
    next.push(m)
  }
  if (!changed) return p
  return { ...p, media: [...next, ...p.media.filter((m) => !m.sequenceId)] }
}

// The project with another sequence open (the one that was open is put away).
export function withOpenSequence(p: Project, id: string): Project {
  const all = allSequences(p)
  const at = all.findIndex((s) => s.id === id)
  if (at < 0 || id === openInfo(p).id) return p
  const s = all[at]
  const next: Project = { ...p, settings: s.settings, tracks: s.tracks, clips: s.clips, sequence: { id: s.id, name: s.name, at }, sequences: all.filter((x) => x.id !== id) }
  next.inPoint = s.inPoint ?? null
  next.outPoint = s.outPoint ?? null
  for (const key of ['notes', 'markers', 'captions'] as const) {
    if (s[key]) (next as unknown as Record<string, unknown>)[key] = s[key]
    else delete next[key]
  }
  return next
}

const uniqueName = (p: Project, wanted: string): string => {
  const names = new Set(allSequences(p).map((s) => s.name.toLowerCase()))
  if (!names.has(wanted.toLowerCase())) return wanted
  for (let i = 2; ; i++) if (!names.has(`${wanted} ${i}`.toLowerCase())) return `${wanted} ${i}`
}
// A new sequence, opened. copy: start as a copy of the open one (its clips get ids of their own);
// otherwise empty, with the open sequence's size and frame rate unless `settings` says otherwise.
export function withNewSequence(p: Project, a: { name?: string; copy?: boolean; settings?: Partial<ProjectSettings> } = {}): { project: Project; id: string } {
  const all = allSequences(p)
  const cur = currentSequence(p)
  const id = newId('seq')
  const name = uniqueName(p, (a.name || '').trim() || (a.copy ? `${cur.name} copy` : `Sequence ${all.length + 1}`))
  let s: Sequence
  if (a.copy) {
    const copy: Sequence = JSON.parse(JSON.stringify(cur))
    const ids = new Map<string, string>()
    const links = new Map<string, string>()
    for (const c of copy.clips) ids.set(c.id, newId('c'))
    for (const c of copy.clips) {
      c.id = ids.get(c.id)!
      if (c.linkId) {
        if (!links.has(c.linkId)) links.set(c.linkId, newId('l'))
        c.linkId = links.get(c.linkId)!
      }
      if (c.duck?.under) c.duck.under = c.duck.under.map((x) => ids.get(x) || x)
    }
    s = { ...copy, id, name }
  } else {
    const { master: _master, ...size } = cur.settings // (its own mixer starts fresh)
    s = { id, name, settings: { ...size, ...(a.settings || {}) }, tracks: emptyProject().tracks, clips: [] }
  }
  // the row of tabs: the new one goes right after the open one
  const at = Math.min(all.length, openInfo(p).at + 1)
  const order = [...all]
  order.splice(at, 0, s)
  const o = openInfo(p)
  const withIt: Project = { ...p, sequence: { ...o, at: order.findIndex((x) => x.id === o.id) }, sequences: order.filter((x) => x.id !== o.id) }
  return { project: withSequenceMedia(withOpenSequence(withIt, id)), id }
}
export function withSequenceName(p: Project, id: string, name: string): Project {
  const clean = name.trim()
  if (!clean) return p
  const o = openInfo(p)
  const next = id === o.id ? { ...p, sequence: { ...o, name: clean } } : { ...p, sequences: (p.sequences || []).map((s) => (s.id === id ? { ...s, name: clean } : s)) }
  return withSequenceMedia(next)
}

// The sequences a sequence uses inside it, directly or further down.
export function sequencesInside(p: Project, id: string, seen = new Set<string>()): Set<string> {
  const all = allSequences(p)
  const s = all.find((x) => x.id === id)
  if (!s) return seen
  const byMedia = new Map(p.media.filter((m) => m.sequenceId).map((m) => [m.id, m.sequenceId!]))
  for (const c of s.clips) {
    const inner = byMedia.get(c.mediaId)
    if (inner && !seen.has(inner)) {
      seen.add(inner)
      sequencesInside(p, inner, seen)
    }
  }
  return seen
}
// The sequences that have this one inside them (directly).
export function sequencesUsing(p: Project, id: string): Sequence[] {
  const stand = p.media.find((m) => m.sequenceId === id)
  if (!stand) return []
  return allSequences(p).filter((s) => s.id !== id && s.clips.some((c) => c.mediaId === stand.id))
}
// How many levels of sequences are inside this one, along its deepest chain (0 = none; a loop = Infinity).
export function levelsInside(p: Project, id: string, path = new Set<string>()): number {
  if (path.has(id)) return Infinity
  const s = allSequences(p).find((x) => x.id === id)
  if (!s) return 0
  const byMedia = new Map(p.media.filter((m) => m.sequenceId).map((m) => [m.id, m.sequenceId!]))
  const inner = new Set(s.clips.map((c) => byMedia.get(c.mediaId)).filter((x): x is string => !!x))
  path.add(id)
  let most = 0
  for (const i of inner) most = Math.max(most, 1 + levelsInside(p, i, path))
  path.delete(id)
  return most
}
// How many levels of sequences this one is inside of (0 = no sequence uses it).
export function levelsAbove(p: Project, id: string, path = new Set<string>()): number {
  if (path.has(id)) return Infinity
  path.add(id)
  let most = 0
  for (const u of sequencesUsing(p, id)) most = Math.max(most, 1 + levelsAbove(p, u.id, path))
  path.delete(id)
  return most
}
const tooDeep = (levels: number): string =>
  `Sequences can be inside each other ${MAX_NEST} levels deep at most${Number.isFinite(levels) ? `, and this would make it ${levels}` : ''}. Put the clips of one of them straight on a timeline instead.`
// Why `inner` cannot go inside the open sequence (null = it can).
export function nestProblem(p: Project, inner: string): string | null {
  const open = openInfo(p).id
  if (inner === open) return 'A sequence cannot be put inside itself.'
  if (sequencesInside(p, inner).has(open)) return 'That sequence already has this one inside it, so it cannot go inside this one.'
  // (counted from the outermost sequence the open one is used in: that is the one that must still play and export)
  const levels = levelsAbove(p, open) + 1 + levelsInside(p, inner)
  if (levels > MAX_NEST) return tooDeep(levels)
  return null
}
// The same question about a project as it stands (after a paste, or after clips were grouped into
// a sequence): is the open sequence part of a loop, or of a chain that is too deep? null = fine.
export function nestTrouble(p: Project): string | null {
  const open = openInfo(p).id
  const inside = levelsInside(p, open)
  if (!Number.isFinite(inside)) return 'That would put a sequence inside itself.'
  const levels = levelsAbove(p, open) + inside
  return levels > MAX_NEST ? tooDeep(levels) : null
}
// Put a sequence's tab away. NOTHING of it is removed: it stays in the project, in the Media tab
// and inside every sequence that uses it, and opening it (withOpenSequence) brings the tab back.
// The open one: the nearest sequence that still has a tab is opened first. Not the last tab.
export function withSequenceClosed(p: Project, id: string): Project {
  const all = allSequences(p)
  const at = all.findIndex((s) => s.id === id)
  if (at < 0) throw new Error('No such sequence.')
  if (all[at].closed) return p
  let next = p
  if (id === openInfo(p).id) {
    const to = nearestShown(all, at)
    if (!to) throw new Error(all.length < 2 ? 'This is the only sequence, so its tab stays.' : 'This is the only tab left. Open another sequence first (double-click it in the Media tab), then close this one.')
    next = withOpenSequence(p, to.id)
  }
  return withSequenceMedia({ ...next, sequences: (next.sequences || []).map((s) => (s.id === id ? { ...s, closed: true } : s)) })
}
// Remove a sequence. Not the last one, and not one that another sequence uses.
export function withoutSequence(p: Project, id: string): Project {
  const all = allSequences(p)
  if (all.length < 2) throw new Error('A project needs at least one sequence.')
  if (!all.some((s) => s.id === id)) throw new Error('No such sequence.')
  const users = sequencesUsing(p, id)
  if (users.length) throw new Error(`"${all.find((s) => s.id === id)!.name}" is used inside ${users.map((s) => `"${s.name}"`).join(', ')}. Take it out of there first.`)
  let next = p
  if (id === openInfo(p).id) {
    // the open one: open its neighbour first (one that has a tab, when there is one)
    const at = all.findIndex((s) => s.id === id)
    next = withOpenSequence(p, (nearestShown(all, at) || all[at > 0 ? at - 1 : 1]).id)
  }
  const rest = (next.sequences || []).filter((s) => s.id !== id)
  const order = allSequences({ ...next, sequences: rest })
  const o = openInfo(next)
  return withSequenceMedia({ ...next, sequences: rest, sequence: { ...o, at: order.findIndex((s) => s.id === o.id) } })
}
