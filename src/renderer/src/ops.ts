// Pure timeline operations. Each takes a project and returns a NEW project.
import { ClipLut, lutsOf, withLutList, localAtOffset, sourceOffset, speedAt, Clip, clipEnd, ClipColor, isDrawn, isNeutralColor, MediaItem, newId, Project, ShapeProps, sourceAt, TextAnim, TextProps, Track, Transform } from '../../shared/project'
import { isNeutralTransform, NEUTRAL_TRANSFORM } from '../../shared/motion'
import { KEY_PROPS, keyPropsOf, keyNear, MASK_KEY_FIELD, MASK_KEY_PROPS, shiftKeys, stretchKeys, transformAt, withKey, withoutKey } from '../../shared/keys'
import { CAM_FIELDS, camProp, cleanCamera, cleanSubject, sceneAt, SUB_FIELDS, subProp, type SceneCamera, type SceneProps, type SubField } from '../../shared/scene'
import type { Key, KeyProp } from '../../shared/project'
import { cleanFx, ClipFx, isNeutralFx } from '../../shared/fx'
import { BlendMode, BLEND_MODES } from '../../shared/blend'
import { cleanMask, ClipMask, DEFAULT_MASK } from '../../shared/mask'
import { allSequences, openInfo, Sequence, withSequenceMedia } from '../../shared/sequences'
import type { Template } from '../../shared/templates'
import { footageClips, footageEnd, MOTION_WORDS, styleLayerName, StylePart, VideoStyle } from '../../shared/video-styles'
import { cleanTransition, isPlainDissolve } from '../../shared/transitions'
import { mirrorOf, reverseIn } from '../../shared/reverse'

const EPS = 1e-6
const clone = (p: Project): Project => structuredClone(p)
export const frame = (p: Project) => 1 / p.settings.fps
export const snapToFrame = (t: number, fps: number) => Math.round(t * fps) / fps

export function trackOf(p: Project, id: string): Track | undefined {
  return p.tracks.find((t) => t.id === id)
}
const locked = (p: Project, trackId: string) => !!trackOf(p, trackId)?.locked

// Set (or with null, remove) the color correction of the given video clips.
export function withClipColor(src: Project, ids: Set<string>, color: ClipColor | null): Project {
  const video = new Set(src.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || !video.has(c.trackId)) return c
    const next: Clip = { ...c }
    if (!color || isNeutralColor(color)) delete next.color
    else next.color = { ...color }
    return next
  })
  return { ...src, clips }
}

// Change the LUTs of the given clips: `change` gets each clip's list and returns the new one.
// (Titles and shapes have no footage to put a LUT on.)
export function withClipLuts(src: Project, ids: Set<string>, change: (list: ClipLut[], c: Clip) => ClipLut[]): Project {
  let out = src
  for (const c of src.clips) {
    if (!ids.has(c.id) || c.kind === 'text' || c.kind === 'shape' || c.kind === 'scene') continue
    out = withClipColor(out, new Set([c.id]), withLutList({ brightness: 1, contrast: 1, saturation: 1, ...(c.color || {}) }, change(lutsOf(c.color), c)))
  }
  return out
}

// Position / size / crop / opacity of video and picture clips. null puts them back to "fit in the frame".
export function withTransform(src: Project, ids: Set<string>, patch: Partial<Transform> | null): Project {
  const video = new Set(src.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || !video.has(c.trackId) || isDrawn(c)) return c
    const next: Clip = { ...c }
    const t = patch ? { ...NEUTRAL_TRANSFORM, ...(c.transform || {}), ...patch } : null
    if (!t || isNeutralTransform(t)) delete next.transform
    else next.transform = t
    return next
  })
  return { ...src, clips }
}

// Fade in / fade out / cross dissolve (seconds; 0 removes it) and volume of any clips.
export function withFades(src: Project, ids: Set<string>, patch: { fadeIn?: number; fadeOut?: number; dissolve?: number; volume?: number }): Project {
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id)) return c
    const next: Clip = { ...c }
    for (const key of ['fadeIn', 'fadeOut', 'dissolve'] as const) {
      const v = patch[key]
      if (v === undefined) continue
      const max = key === 'dissolve' ? 10 : c.duration
      if (v > 0.001) next[key] = Math.round(Math.min(v, max) * 1000) / 1000
      else delete next[key]
    }
    if (patch.volume !== undefined) next.volume = Math.max(0, Math.min(4, patch.volume))
    return next
  })
  return { ...src, clips }
}

// Ids plus every clip linked to them (a video clip and its own audio move together).
// "Linked selection" (the toolbar switch): while it is off, a clip and the clips linked to it are
// handled one at a time, so the sound can be moved or trimmed apart from its picture.
let followLinks = true
export const setFollowLinks = (on: boolean): void => {
  followLinks = on
}
export function withLinks(p: Project, ids: string[]): string[] {
  return followLinks ? linkGroup(p, ids) : [...new Set(ids)]
}
// Ids plus every clip linked to them, whatever the switch says.
export function linkGroup(p: Project, ids: string[]): string[] {
  const set = new Set(ids)
  const links = new Set(p.clips.filter((c) => set.has(c.id) && c.linkId).map((c) => c.linkId))
  for (const c of p.clips) if (c.linkId && links.has(c.linkId)) set.add(c.id)
  return [...set]
}

// Overwrite: clear [start, end) on a track, trimming/splitting/removing what is there.
function clearRange(p: Project, trackId: string, start: number, end: number, exclude: Set<string>): void {
  const keep: Clip[] = []
  for (const c of p.clips) {
    if (c.trackId !== trackId || exclude.has(c.id)) {
      keep.push(c)
      continue
    }
    const cs = c.start
    const ce = clipEnd(c)
    if (ce <= start + EPS || cs >= end - EPS) keep.push(c)
    else if (cs >= start - EPS && ce <= end + EPS) continue // fully covered: removed
    else if (cs < start && ce > end) {
      keep.push({ ...c, duration: start - cs })
      keep.push({ ...c, id: newId('c'), linkId: undefined, start: end, in: sourceAt(c, end), duration: ce - end, keys: shiftKeys(c.keys, end - cs) })
    } else if (cs < start) keep.push({ ...c, duration: start - cs })
    else keep.push({ ...c, in: sourceAt(c, end), start: end, duration: ce - end, keys: shiftKeys(c.keys, end - cs) })
  }
  p.clips = keep
}

// Which of the two tracks handed to placeMedia the person POINTED AT (a track a file was dropped
// on, a track named in a command). 'both': picture and sound each replace what is on their track
// (the old behaviour, kept for a command that names both). 'none': nothing is replaced at all.
export type Pointed = 'video' | 'audio' | 'both' | 'none'
export interface Placed {
  project: Project
  ids: string[]
  replaced: string[] // the names of the tracks where something had to make room
  moved: { kind: 'video' | 'audio'; to: string; from: string; made: boolean }[] // a half that went somewhere else than asked: where, instead of where, and whether a track was added for it
}
// Put a whole media item on the timeline at `time`.
// THE RULE (a tester lost the sound under a clip he dropped on V2: drop-test): only the track that
// was pointed at gives way. The other half of the clip (its sound when it was dropped on a video
// track, its picture when dropped on a sound track) goes on the same row of the other kind when
// that stretch is free there, or when all that is there is the other half of the very clips being
// replaced (dropping on a clip replaces its picture and its own sound together). Otherwise it goes
// on the lowest unlocked track where the stretch is free, and when there is none, on a new track.
export function placeMedia(src: Project, m: MediaItem, time: number, videoTrackId = 'V1', audioTrackId = 'A1', pointed: Pointed = 'both'): Placed {
  const p = clone(src)
  if (p.clips.length === 0 && m.kind === 'video' && m.width && m.height) {
    // first clip sets the sequence to match it, like "new sequence from clip"
    p.settings = { width: m.width, height: m.height, fps: m.fps ? Math.round(m.fps * 1000) / 1000 : p.settings.fps }
  }
  const fps = p.settings.fps
  const start = snapToFrame(Math.max(0, time), fps)
  // floor, never round up: a clip can't be longer than its source
  const duration = Math.floor((m.kind === 'image' ? 5 : m.duration) * fps + 1e-6) / fps || frame(p)
  const end = start + duration
  const linkId = m.hasVideo && m.hasAudio ? newId('l') : undefined
  const ids: string[] = []
  const replaced: string[] = []
  const moved: Placed['moved'] = []
  const nameOf = (id: string) => trackOf(p, id)?.name || id
  const under = (trackId: string) => p.clips.filter((c) => c.trackId === trackId && clipEnd(c) > start + EPS && c.start < end - EPS)
  const add = (trackId: string) => {
    if (under(trackId).length) replaced.push(nameOf(trackId))
    clearRange(p, trackId, start, end, new Set())
    const c: Clip = { id: newId('c'), mediaId: m.id, trackId, start, in: 0, duration, volume: 1, linkId }
    p.clips.push(c)
    ids.push(c.id)
  }
  const rows = (kind: 'video' | 'audio') => p.tracks.filter((t) => t.kind === kind)
  const sameRow = (trackId: string, kind: 'video' | 'audio'): string | undefined => {
    const t = trackOf(p, trackId)
    return t ? rows(kind)[rows(t.kind).findIndex((x) => x.id === trackId)]?.id : undefined
  }
  // room for a half that was not pointed at: `first` are tried in order, then every track from the lowest
  const roomFor = (kind: 'video' | 'audio', asked: string, first: (string | undefined)[], hit: Clip[]): void => {
    const links = new Set(hit.map((c) => c.linkId).filter(Boolean))
    const tries = [...first, ...rows(kind).map((t) => t.id)].filter((id): id is string => !!id)
    let to: string | undefined
    for (const [i, id] of tries.entries()) {
      const t = trackOf(p, id)
      if (!t || t.kind !== kind || t.locked) continue
      const there = under(id)
      // (the other half of the clips being replaced gives way with them: only on the row that belongs to the track pointed at)
      if (!there.length || (i === 0 && links.size > 0 && there.every((c) => c.linkId && links.has(c.linkId)))) {
        to = id
        break
      }
    }
    let made = false
    if (!to) {
      to = pushTrack(p, kind).id
      made = true
    }
    if (to !== asked || made) moved.push({ kind, to: nameOf(to), from: nameOf(asked), made })
    add(to)
  }
  const givesWay = (kind: 'video' | 'audio') => pointed === 'both' || pointed === kind
  // the half that was pointed at first: what it replaces decides what its other half may replace
  const hit: Clip[] = []
  let videoOn: string | undefined
  if (m.hasVideo && givesWay('video') && !locked(p, videoTrackId)) {
    hit.push(...under(videoTrackId))
    add(videoTrackId)
    videoOn = videoTrackId
  }
  if (m.hasAudio && givesWay('audio') && !locked(p, audioTrackId)) {
    if (pointed === 'audio') hit.push(...under(audioTrackId))
    add(audioTrackId)
  }
  if (m.hasVideo && !givesWay('video')) {
    // dropped on a sound track: the picture wants the same row among the video tracks
    if (pointed === 'audio') roomFor('video', sameRow(audioTrackId, 'video') || videoTrackId, [sameRow(audioTrackId, 'video')], m.hasAudio && !locked(p, audioTrackId) ? hit : [])
    else roomFor('video', videoTrackId, [videoTrackId], [])
    videoOn = p.clips[p.clips.length - 1].trackId
  }
  if (m.hasAudio && !givesWay('audio')) {
    if (pointed === 'video') roomFor('audio', sameRow(videoTrackId, 'audio') || audioTrackId, [sameRow(videoTrackId, 'audio')], m.hasVideo ? hit : [])
    else roomFor('audio', audioTrackId, [audioTrackId, videoOn ? sameRow(videoOn, 'audio') : undefined], [])
  }
  // (picture first in the list of ids, as it always was)
  ids.sort((a, b) => Number(trackOf(p, p.clips.find((c) => c.id === b)!.trackId)?.kind === 'video') - Number(trackOf(p, p.clips.find((c) => c.id === a)!.trackId)?.kind === 'video'))
  return { project: p, ids, replaced, moved }
}

// Lay a file OVER the picture: an effect that was made outside the editor (a flare, a light leak,
// particles, an animated graphic) as a clip of its own, so its timing can still be changed.
// It never replaces anything: it goes on the lowest unlocked video track above everything that
// shows during its stretch (a new track when there is none), or on `track` when that stretch is
// free there. Its sound comes along only when asked for (an effect's file is usually silent).
export interface Overlaid {
  project: Project
  ids: string[] // the picture first, then its sound when that came along
  track: string // the name of the video track it went on
  made: boolean // a track was added for it
}
export function placeOverlay(src: Project, m: MediaItem, time: number, o: { duration?: number; blend?: BlendMode | null; name?: string; track?: string; sound?: boolean } = {}): Overlaid {
  if (!m.hasVideo) throw new Error(`"${m.name}" has no picture, so it cannot be laid over the picture.`)
  const p = clone(src)
  const fps = p.settings.fps
  const start = snapToFrame(Math.max(0, time), fps)
  const whole = m.kind === 'image' ? 36000 : Math.floor(m.duration * fps + 1e-6) / fps || frame(p)
  const asked = o.duration && o.duration > 0 ? Math.max(frame(p), Math.round(o.duration * fps) / fps) : m.kind === 'image' ? 5 : whole
  const duration = Math.min(asked, whole)
  const end = start + duration
  const under = (trackId: string) => p.clips.filter((c) => c.trackId === trackId && clipEnd(c) > start + EPS && c.start < end - EPS)
  const rows = p.tracks.filter((t) => t.kind === 'video')
  let to: Track | undefined
  let made = false
  if (o.track) {
    to = rows.find((t) => t.id === o.track)
    if (!to) throw new Error(`No video track "${o.track}".`)
    if (to.locked) throw new Error(`${to.name} is locked.`)
    if (under(to.id).length) throw new Error(`${to.name} is not free from ${start.toFixed(2)} to ${end.toFixed(2)} s. Leave "track" out and it goes on a free track above the picture.`)
  } else {
    // above the highest track that shows something during the stretch (V1 counts even when it is empty there)
    let top = 0
    rows.forEach((t, i) => {
      if (under(t.id).length) top = Math.max(top, i)
    })
    to = rows.slice(top + 1).find((t) => !t.locked)
    if (!to) {
      to = pushTrack(p, 'video')
      made = true
    }
  }
  const linkId = o.sound && m.hasAudio ? newId('l') : undefined
  const c: Clip = { id: newId('c'), mediaId: m.id, trackId: to.id, start, in: 0, duration, volume: 1, linkId }
  if (o.blend && o.blend !== 'normal' && BLEND_MODES.some((b) => b.id === o.blend)) c.blend = o.blend
  const name = (o.name || '').trim().slice(0, 80)
  if (name) c.name = name
  p.clips.push(c)
  const ids = [c.id]
  if (linkId) {
    const sound = p.tracks.find((t) => t.kind === 'audio' && !t.locked && !under(t.id).length) || pushTrack(p, 'audio')
    const s: Clip = { id: newId('c'), mediaId: m.id, trackId: sound.id, start, in: 0, duration, volume: 1, linkId }
    if (name) s.name = name
    p.clips.push(s)
    ids.push(s.id)
  }
  return { project: p, ids, track: to.name, made }
}

// Move clips by dt seconds, and optionally shift them across tracks of the grabbed kind.
export function moveClips(src: Project, ids: string[], dt: number, rowShift: { kind: 'video' | 'audio'; by: number } | null): Project {
  const p = clone(src)
  const set = new Set(ids)
  const moving = p.clips.filter((c) => set.has(c.id) && !locked(p, c.trackId))
  if (!moving.length) return src
  const minStart = Math.min(...moving.map((c) => c.start))
  dt = Math.max(dt, -minStart)
  const kindTracks = (k: 'video' | 'audio') => p.tracks.filter((t) => t.kind === k)
  for (const c of moving) {
    c.start = snapToFrame(c.start + dt, p.settings.fps)
    if (rowShift) {
      const tracks = kindTracks(rowShift.kind)
      const i = tracks.findIndex((t) => t.id === c.trackId)
      if (i >= 0) {
        const j = Math.min(tracks.length - 1, Math.max(0, i + rowShift.by))
        if (!tracks[j].locked) c.trackId = tracks[j].id
      }
    }
  }
  for (const c of moving) clearRange(p, c.trackId, c.start, clipEnd(c), set)
  return p
}

// Trim the left or right edge. Stops at neighbours and at the ends of the source media.
// solo: trim only this clip, not the clips linked to it.
export function trimClip(src: Project, id: string, edge: 'left' | 'right', dt: number, solo = false): Project {
  const p = clone(src)
  const ids = solo ? [id] : withLinks(p, [id])
  const targets = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c.trackId))
  const f = frame(p)
  const media = new Map(p.media.map((m) => [m.id, m]))
  for (const c of targets) {
    const others = p.clips.filter((o) => o.trackId === c.trackId && !ids.includes(o.id))
    const m = media.get(c.mediaId)
    const unlimited = !m || m.kind === 'image' || !!c.freeze
    if (edge === 'left') {
      const prevEnd = Math.max(0, ...others.filter((o) => clipEnd(o) <= c.start + EPS).map(clipEnd))
      // (how far the edge can go before the file's own start: also right when the speed changes along the clip)
      const minDt = Math.max(unlimited ? -c.start : localAtOffset(c, -c.in), prevEnd - c.start)
      dt = Math.max(dt, minDt)
      dt = Math.min(dt, c.duration - f)
    } else {
      const nextStart = Math.min(Infinity, ...others.filter((o) => o.start >= clipEnd(c) - EPS).map((o) => o.start))
      const maxDt = Math.min(unlimited ? Infinity : localAtOffset(c, m!.duration - c.in) - c.duration, nextStart - clipEnd(c))
      dt = Math.min(dt, maxDt)
      dt = Math.max(dt, f - c.duration)
    }
  }
  const fps = p.settings.fps
  for (const c of targets) {
    if (edge === 'left') {
      c.start = snapToFrame(c.start + dt, fps)
      c.in = Math.max(0, c.in + sourceOffset(c, dt)) // a freeze frame keeps its picture
      c.keys = shiftKeys(c.keys, dt) // keyframes stay on the same footage
      c.duration = snapToFrame(c.duration - dt, fps)
    } else c.duration = snapToFrame(c.duration + dt, fps)
  }
  return p
}

// Split at time t. Splits the given clips, or every clip under t when none are given.
export function splitAt(src: Project, t: number, ids: string[] = []): Project {
  const p = clone(src)
  const want = ids.length ? new Set(withLinks(p, ids)) : null
  const newLinks = new Map<string, string>()
  const added: Clip[] = []
  for (const c of p.clips) {
    if (want && !want.has(c.id)) continue
    if (locked(p, c.trackId)) continue
    if (t <= c.start + EPS || t >= clipEnd(c) - EPS) continue
    const offset = t - c.start
    let linkId = c.linkId
    if (linkId) {
      if (!newLinks.has(linkId)) newLinks.set(linkId, newId('l'))
      linkId = newLinks.get(linkId)
    }
    // the fade in stays with the first piece, the fade out goes with the second
    const { fadeIn: _fadeIn, dissolve: _dissolve, ...rest } = c
    added.push({ ...rest, id: newId('c'), start: t, in: c.in + sourceOffset(c, offset), duration: c.duration - offset, linkId, keys: shiftKeys(c.keys, offset) })
    c.duration = offset
    delete c.fadeOut
  }
  p.clips.push(...added)
  return p
}

// Add a text clip. Without a track it goes on the lowest video track that is free above whatever
// is already there at that time (a new track is added on top if needed), like Premiere's Type tool.
export function addTextClip(src: Project, time: number, duration: number, text: TextProps, trackId?: string): { project: Project; id: string } {
  return addDrawnClip(src, time, duration, { kind: 'text', text: { ...text } }, trackId)
}
// A shape clip lands like a title: on the lowest video track that is free above what is there.
export function addShapeClip(src: Project, time: number, duration: number, shape: ShapeProps, trackId?: string): { project: Project; id: string } {
  return addDrawnClip(src, time, duration, { kind: 'shape', shape: { ...shape } }, trackId)
}
// Change shape clips: any of their settings (see ShapeProps).
export function withShape(src: Project, ids: Set<string>, patch: Partial<ShapeProps>): Project {
  const clips = src.clips.map((c) => (ids.has(c.id) && c.kind === 'shape' && c.shape ? { ...c, shape: { ...c.shape, ...patch } } : c))
  return { ...src, clips }
}
function addDrawnClip(src: Project, time: number, duration: number, what: Pick<Clip, 'kind' | 'text' | 'shape' | 'adjust' | 'scene'>, trackId?: string): { project: Project; id: string } {
  const p = clone(src)
  const fps = p.settings.fps
  time = snapToFrame(Math.max(0, time), fps)
  duration = Math.max(1 / fps, snapToFrame(duration, fps))
  const end = time + duration
  const video = p.tracks.filter((t) => t.kind === 'video')
  let track = trackId ? video.find((t) => t.id === trackId && !t.locked) : undefined
  if (track) clearRange(p, track.id, time, end, new Set())
  else {
    const busy = (t: Track) => p.clips.some((c) => c.trackId === t.id && c.start < end - EPS && clipEnd(c) > time + EPS)
    let top = -1
    video.forEach((t, i) => {
      if (busy(t)) top = i
    })
    track = video.slice(top + 1).find((t) => !t.locked)
    if (!track) {
      let n = video.length + 1
      while (p.tracks.some((t) => t.id === `V${n}`)) n++
      track = { id: `V${n}`, kind: 'video', name: `V${n}`, muted: false, hidden: false, locked: false }
      p.tracks.splice(video.length, 0, track)
    }
  }
  const id = newId('c')
  p.clips.push({ id, mediaId: '', trackId: track.id, start: time, in: 0, duration, volume: 1, ...what })
  return { project: p, id }
}

// Change the text / look of text clips.
export function withText(src: Project, ids: Set<string>, patch: Partial<TextProps>): Project {
  const clips = src.clips.map((c) => (ids.has(c.id) && c.kind === 'text' && c.text ? { ...c, text: { ...c.text, ...patch } } : c))
  return { ...src, clips }
}

// Move everything that starts at or after `time` by `delta` seconds (unlocked tracks), along with notes and In/Out.
function shiftAfter(p: Project, time: number, delta: number, skip: Set<string>): void {
  const fps = p.settings.fps
  for (const c of p.clips) if (!skip.has(c.id) && !locked(p, c.trackId) && c.start >= time - EPS) c.start = snapToFrame(Math.max(0, c.start + delta), fps)
  const move = (t: number) => (t >= time - EPS ? snapToFrame(Math.max(0, t + delta), fps) : t)
  if (p.notes) for (const n of p.notes) n.time = move(n.time)
  if (p.markers)
    for (const m of p.markers) {
      m.time = move(m.time)
      if (m.end !== undefined) m.end = move(m.end)
    }
  if (p.inPoint != null) p.inPoint = move(p.inPoint)
  if (p.outPoint != null) p.outPoint = move(p.outPoint)
}

// Play clips faster or slower. The same stretch of footage is used, so the clip gets shorter or
// longer on the timeline. ripple: the clips after it move along (no gap, nothing covered);
// without it a faster clip leaves a gap and a slower one stops at the next clip.
export function withSpeed(src: Project, ids: string[], speed: number, ripple: boolean): Project {
  const p = clone(src)
  const fps = p.settings.fps
  const kindOf = (c: Clip) => p.media.find((m) => m.id === c.mediaId)?.kind
  const targets = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c.trackId) && !isDrawn(c) && !c.freeze && kindOf(c) !== 'image')
  // a video clip and its own sound change together; later clips first, so earlier moves do not disturb them
  const groups = new Map<string, Clip[]>()
  for (const c of targets) {
    const key = c.linkId || c.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(c)
  }
  const order = [...groups.values()].sort((a, b) => Math.min(...b.map((c) => c.start)) - Math.min(...a.map((c) => c.start)))
  for (const group of order) {
    const inGroup = new Set(group.map((c) => c.id))
    const oldEnd = Math.max(...group.map(clipEnd))
    for (const c of group) {
      const footage = sourceOffset(c, c.duration) // (what it shows now, also if its speed changed along the way)
      // an even speed replaces a speed that changed over the clip
      if (c.keys?.speed) {
        const { speed: _ramp, ...rest } = c.keys
        c.keys = Object.keys(rest).length ? rest : undefined
      }
      let length = Math.max(1 / fps, snapToFrame(footage / speed, fps))
      if (!ripple && length > c.duration) {
        const next = Math.min(Infinity, ...p.clips.filter((o) => o.trackId === c.trackId && !inGroup.has(o.id) && o.start >= clipEnd(c) - EPS).map((o) => o.start))
        length = Math.max(1 / fps, Math.min(length, next - c.start))
      }
      c.keys = stretchKeys(c.keys, length / c.duration) // keyframes keep their place in the footage
      c.duration = length
      if (Math.abs(speed - 1) < 1e-6) delete c.speed
      else c.speed = speed
      for (const key of ['fadeIn', 'fadeOut'] as const) if (c[key] && c[key]! > length) c[key] = length
    }
    const newEnd = Math.max(...group.map(clipEnd))
    if (ripple && Math.abs(newEnd - oldEnd) > EPS) shiftAfter(p, oldEnd, newEnd - oldEnd, inGroup)
  }
  return p
}

// Hold one frame: at time t the clip is cut, a still of that frame is put in for `duration`
// seconds, and everything after moves later to make room (on unlocked tracks).
export function insertFreeze(src: Project, clipId: string, t: number, duration: number): { project: Project; id: string } | null {
  const fps = src.settings.fps
  t = snapToFrame(t, fps)
  duration = Math.max(1 / fps, snapToFrame(duration, fps))
  const source = src.clips.find((c) => c.id === clipId)
  if (!source || isDrawn(source) || locked(src, source.trackId)) return null
  if (t < source.start - EPS || t > clipEnd(source) + EPS) return null
  const p = splitAt(src, t)
  shiftAfter(p, t, duration, new Set())
  const { linkId: _l, fadeIn: _fi, fadeOut: _fo, dissolve: _d, speed: _s, keys: _k, reverse: _r, ...look } = source
  const id = newId('c')
  let at = sourceAt(source, Math.min(t, clipEnd(source) - 1 / fps))
  // A clip that plays backwards: `at` is a moment of its file's mirror. The still reads the file itself,
  // so it gets the middle of the very frame that was showing (shared/reverse.ts: frame k is frame frames-1-k of the mirror).
  const sm = source.reverse ? src.media.find((m) => m.id === source.mediaId) : undefined
  if (sm) {
    const f = sm.kind === 'video' && sm.fps && sm.fps > 0 ? sm.fps : fps
    at = Math.max(0, mirrorOf(sm) - (Math.floor(at * f + 1e-6) + 0.5) / f)
  }
  const still: Clip = { ...look, id, start: t, in: at, duration, freeze: true }
  // an animated clip freezes where its move had got to
  if (source.keys) {
    const at = transformAt(source, t)
    if (isNeutralTransform(at)) delete still.transform
    else still.transform = at
  }
  p.clips.push(still)
  return { project: p, id }
}

// Make a freeze frame longer or shorter; the clips after it move along.
export function withFreezeLength(src: Project, id: string, duration: number): Project {
  const p = clone(src)
  const c = p.clips.find((x) => x.id === id)
  if (!c || !c.freeze || locked(p, c.trackId)) return src
  const fps = p.settings.fps
  const length = Math.max(1 / fps, snapToFrame(duration, fps))
  const oldEnd = clipEnd(c)
  if (Math.abs(length - c.duration) < EPS) return src
  shiftAfter(p, oldEnd, length - c.duration, new Set([c.id]))
  c.duration = length
  return p
}

// Keyframes of one property on the given clips. `change` gets a clip and its current keyframes and
// returns the new list (empty or undefined = no keyframes: the property goes back to its plain setting).
export function withKeys(src: Project, ids: Set<string>, prop: KeyProp, change: (c: Clip, keys: Key[]) => Key[] | undefined): Project {
  if (prop === 'speed') {
    // a clip and its own sound must keep the same speed: what changes on one changes on the other
    const links = new Set(src.clips.filter((c) => ids.has(c.id) && c.linkId).map((c) => c.linkId!))
    if (links.size) ids = new Set([...ids, ...src.clips.filter((c) => c.linkId && links.has(c.linkId)).map((c) => c.id)])
  }
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id)) return c
    const next = change(c, c.keys?.[prop] || [])
    const keys = { ...(c.keys || {}) }
    if (next && next.length) keys[prop] = next
    else delete keys[prop]
    const out: Clip = { ...c }
    if (Object.keys(keys).length) out.keys = keys
    else delete out.keys
    return out
  })
  return { ...src, clips }
}

// Move or resize one clip in the picture at timeline time `time`. A property that is animated gets
// a keyframe there (as dragging an animated clip does in Premiere); one that is not just changes.
// scale: video = its size (1 fits the frame); text = a multiplier on its size.
export function withPlace(src: Project, id: string, patch: { x?: number; y?: number; scale?: number; opacity?: number }, time: number): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip) return src
  let p = src
  const ids = new Set([id])
  const plain: Record<string, number> = {}
  for (const prop of ['x', 'y', 'scale', 'opacity'] as const) {
    const v = patch[prop]
    if (v === undefined) continue
    if (clip.keys?.[prop]?.length) p = withKeys(p, ids, prop, (c, keys) => withKey(keys, { t: time - c.start, v: Math.round(v * 10000) / 10000 }))
    else plain[prop] = v
  }
  if (!Object.keys(plain).length) return p
  if (clip.kind === 'shape') {
    const sh: Partial<ShapeProps> = {}
    if (plain.x !== undefined) sh.x = plain.x
    if (plain.y !== undefined) sh.y = plain.y
    if (plain.opacity !== undefined) sh.opacity = plain.opacity
    if (plain.scale !== undefined && clip.shape) {
      sh.w = Math.round(clip.shape.w * plain.scale * 10000) / 10000
      sh.h = Math.round(clip.shape.h * plain.scale * 10000) / 10000
    }
    return withShape(p, ids, sh)
  }
  if (clip.kind === 'text') {
    const t: Partial<TextProps> = {}
    if (plain.x !== undefined) t.x = plain.x
    if (plain.y !== undefined) t.y = plain.y
    if (plain.opacity !== undefined) t.opacity = plain.opacity
    if (plain.scale !== undefined && clip.text) t.size = Math.round(Math.max(1, Math.min(60, clip.text.size * plain.scale)) * 10) / 10
    return withText(p, ids, t)
  }
  return withTransform(p, ids, plain)
}

// Unlink: the given clips (and everything linked to them) become separate clips.
export function withoutLinks(src: Project, ids: string[]): Project {
  const group = new Set(linkGroup(src, ids))
  const clips = src.clips.map((c) => {
    if (!group.has(c.id) || !c.linkId) return c
    const { linkId: _linkId, ...rest } = c
    return rest
  })
  return { ...src, clips }
}
// Link: the given clips become one group that is selected, moved and trimmed together.
export function withLink(src: Project, ids: string[]): Project {
  const set = new Set(ids)
  const linkId = newId('l')
  return { ...src, clips: src.clips.map((c) => (set.has(c.id) && !isDrawn(c) ? { ...c, linkId } : c)) }
}

// The motion preset of text clips. null takes the animation off; a patch changes the preset or its colors.
export function withAnim(src: Project, ids: Set<string>, patch: Partial<TextAnim> | null): Project {
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || c.kind !== 'text') return c
    const next: Clip = { ...c }
    if (!patch) delete next.anim
    else {
      const merged = { ...(c.anim || { preset: '' }), ...patch }
      // one setting changed: the others stay. A different preset: the old preset's settings do not apply to it.
      if (patch.set && c.anim?.set && !(patch.preset && patch.preset !== c.anim.preset)) merged.set = { ...c.anim.set, ...patch.set }
      if (patch.preset && c.anim && patch.preset !== c.anim.preset && !patch.set) delete merged.set
      if (merged.set && !Object.keys(merged.set).length) delete merged.set
      if (!merged.preset) delete next.anim
      else next.anim = merged
    }
    return next
  })
  return { ...src, clips }
}

// Delete clips. Ripple closes the gap: on every track when the gap is clear across
// tracks, otherwise only on the tracks the deleted clips were on.
export function deleteClips(src: Project, ids: string[], ripple: boolean): Project {
  const p = clone(src)
  const del = new Set(withLinks(p, ids).filter((id) => !locked(p, p.clips.find((c) => c.id === id)!.trackId)))
  const removed = p.clips.filter((c) => del.has(c.id))
  if (!removed.length) return src
  p.clips = p.clips.filter((c) => !del.has(c.id))
  if (!ripple) return p
  const gs = Math.min(...removed.map((c) => c.start))
  const ge = Math.max(...removed.map(clipEnd))
  const len = ge - gs
  const blocked = p.clips.some((c) => c.start < ge - EPS && clipEnd(c) > gs + EPS)
  const tracks = blocked ? new Set(removed.map((c) => c.trackId)) : new Set(p.tracks.map((t) => t.id))
  for (const c of p.clips) {
    if (tracks.has(c.trackId) && !locked(p, c.trackId) && c.start >= ge - EPS) c.start = snapToFrame(c.start - len, p.settings.fps)
  }
  return p
}

// Remove stretches of time from the timeline and close the gaps (Premiere's "extract"), on every
// track that is not locked. Used by editing by transcript. Notes and the In/Out range move along.
export function cutRanges(src: Project, ranges: { start: number; end: number }[]): { project: Project; removed: number; cuts: { start: number; end: number }[] } {
  const fps = src.settings.fps
  const snapped = ranges
    .map((r) => ({ start: snapToFrame(Math.max(0, r.start), fps), end: snapToFrame(r.end, fps) }))
    .filter((r) => r.end - r.start >= 1 / fps - EPS)
    .sort((a, b) => a.start - b.start)
  const cuts: { start: number; end: number }[] = []
  for (const r of snapped) {
    const prev = cuts[cuts.length - 1]
    if (prev && r.start <= prev.end + EPS) prev.end = Math.max(prev.end, r.end)
    else cuts.push({ ...r })
  }
  if (!cuts.length) return { project: src, removed: 0, cuts: [] }
  let p = clone(src)
  const still = (c: Clip) => isDrawn(c) || p.media.find((m) => m.id === c.mediaId)?.kind === 'image'
  const same = (a: Clip, b: Clip) => JSON.stringify({ ...a, id: 0, start: 0, in: 0, duration: 0, linkId: 0 }) === JSON.stringify({ ...b, id: 0, start: 0, in: 0, duration: 0, linkId: 0 })
  // back to front, so the times of the earlier cuts stay true
  for (const r of [...cuts].reverse()) {
    const len = r.end - r.start
    p = splitAt(splitAt(p, r.start), r.end)
    p.clips = p.clips.filter((c) => locked(p, c.trackId) || !(c.start >= r.start - EPS && clipEnd(c) <= r.end + EPS))
    for (const c of p.clips) if (!locked(p, c.trackId) && c.start >= r.end - EPS) c.start = snapToFrame(c.start - len, fps)
    // a title or still picture that was only cut in two becomes one clip again
    for (const a of [...p.clips]) {
      if (!still(a) || Math.abs(clipEnd(a) - r.start) > EPS) continue
      const b = p.clips.find((x) => x !== a && x.trackId === a.trackId && Math.abs(x.start - r.start) < EPS && still(x) && same(a, x))
      if (!b) continue
      a.duration = snapToFrame(a.duration + b.duration, fps)
      p.clips = p.clips.filter((x) => x !== b)
    }
    const shift = (t: number) => (t >= r.end ? t - len : t > r.start ? r.start : t)
    if (p.notes) for (const n of p.notes) n.time = snapToFrame(shift(n.time), fps)
    if (p.markers)
      for (const m of p.markers) {
        m.time = snapToFrame(shift(m.time), fps)
        if (m.end !== undefined) {
          m.end = snapToFrame(shift(m.end), fps)
          if (m.end <= m.time + EPS) delete m.end // the whole section was cut away: a point is left
        }
      }
    if (p.inPoint != null) p.inPoint = snapToFrame(shift(p.inPoint), fps)
    if (p.outPoint != null) p.outPoint = snapToFrame(shift(p.outPoint), fps)
  }
  if (p.inPoint != null && p.outPoint != null && p.outPoint <= p.inPoint) {
    delete p.inPoint
    delete p.outPoint
  }
  return { project: p, removed: cuts.reduce((n, r) => n + r.end - r.start, 0), cuts }
}

export function editPoints(p: Project): number[] {
  const s = new Set<number>([0])
  for (const c of p.clips) {
    s.add(c.start)
    s.add(clipEnd(c))
  }
  return [...s].sort((a, b) => a - b)
}

export function clipAt(p: Project, trackId: string, t: number): Clip | undefined {
  return p.clips.find((c) => c.trackId === trackId && t >= c.start - EPS && t < clipEnd(c) - EPS)
}

// ================= source monitor: put a piece of a media file on the timeline =================
// The piece from `in` to `out` (seconds of the file) goes to `at` on the timeline.
//   insert:    everything from `at` on moves later to make room (clips under `at` are cut there)
//   overwrite: it replaces whatever is there on the tracks it lands on
// video / audio: the tracks to use; null leaves that part out (picture only, or sound only).
export function placePiece(
  src: Project,
  m: MediaItem,
  o: { in: number; out: number; at: number; mode: 'insert' | 'overwrite'; video?: string | null; audio?: string | null }
): { project: Project; ids: string[]; duration: number } {
  let p = clone(src)
  if (p.clips.length === 0 && m.kind === 'video' && m.width && m.height) {
    p.settings = { width: m.width, height: m.height, fps: m.fps ? Math.round(m.fps * 1000) / 1000 : p.settings.fps }
  }
  const fps = p.settings.fps
  const start = snapToFrame(Math.max(0, o.at), fps)
  const still = m.kind === 'image'
  const from = still ? 0 : Math.max(0, Math.min(o.in, m.duration))
  const to = still ? Math.max(o.out, o.in + 1 / fps) - o.in : Math.max(from, Math.min(o.out, m.duration))
  // whole frames, and never longer than the file
  const duration = Math.floor(((still ? to : to - from) + 1e-6) * fps) / fps
  if (!(duration >= 1 / fps - EPS)) return { project: src, ids: [], duration: 0 }
  const vTrack = o.video === null || !m.hasVideo ? null : trackOf(p, o.video || 'V1')
  const aTrack = o.audio === null || !m.hasAudio ? null : trackOf(p, o.audio || 'A1')
  const useV = vTrack && vTrack.kind === 'video' && !vTrack.locked ? vTrack.id : null
  const useA = aTrack && aTrack.kind === 'audio' && !aTrack.locked ? aTrack.id : null
  if (!useV && !useA) return { project: src, ids: [], duration: 0 }
  if (o.mode === 'insert') {
    p = splitAt(p, start)
    shiftAfter(p, start, duration, new Set())
  }
  const linkId = useV && useA ? newId('l') : undefined
  const ids: string[] = []
  for (const trackId of [useV, useA]) {
    if (!trackId) continue
    if (o.mode === 'overwrite') clearRange(p, trackId, start, start + duration, new Set())
    const c: Clip = { id: newId('c'), mediaId: m.id, trackId, start, in: from, duration, volume: 1, linkId }
    p.clips.push(c)
    ids.push(c.id)
  }
  return { project: p, ids, duration }
}

// ================= trim tools =================
// How far an edge of a clip can move before it runs out of footage (timeline seconds).
function footageRoom(p: Project, c: Clip): { before: number; after: number } {
  const m = p.media.find((x) => x.id === c.mediaId)
  if (!m || m.kind === 'image' || c.freeze || isDrawn(c)) return { before: Infinity, after: Infinity }
  return { before: Math.max(0, -localAtOffset(c, -c.in)), after: Math.max(0, localAtOffset(c, m.duration - c.in) - c.duration) }
}
const touchingBefore = (p: Project, c: Clip) => p.clips.find((o) => o.trackId === c.trackId && o.id !== c.id && Math.abs(clipEnd(o) - c.start) < 1e-4)
const touchingAfter = (p: Project, c: Clip) => p.clips.find((o) => o.trackId === c.trackId && o.id !== c.id && Math.abs(o.start - clipEnd(c)) < 1e-4)
function moveStart(c: Clip, dt: number, fps: number): void {
  // the clip starts dt later (or earlier) and shows the footage that belongs there
  c.start = snapToFrame(c.start + dt, fps)
  c.in = Math.max(0, c.in + sourceOffset(c, dt))
  c.keys = shiftKeys(c.keys, dt)
  c.duration = snapToFrame(c.duration - dt, fps)
}

// Ripple trim: make a clip longer or shorter at one edge, and everything after it moves along
// so no gap opens and nothing is covered. dt as in trimClip: at the start, positive = shorter;
// at the end, positive = longer. The clip's own start never moves.
export function rippleTrim(src: Project, id: string, edge: 'left' | 'right', dt: number, solo = false): Project {
  const p = clone(src)
  const ids = solo ? [id] : withLinks(p, [id])
  const targets = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c.trackId))
  if (!targets.length) return src
  const f = frame(p)
  const fps = p.settings.fps
  for (const c of targets) {
    const room = footageRoom(p, c)
    if (edge === 'left') dt = Math.min(Math.max(dt, -room.before), c.duration - f)
    else dt = Math.max(Math.min(dt, room.after), f - c.duration)
  }
  // how much longer the timeline gets (negative = shorter)
  let grow = edge === 'left' ? -dt : dt
  const oldEnd = Math.max(...targets.map(clipEnd))
  if (grow < 0) {
    // clips that move earlier must not run into clips that stay (on tracks the trimmed clips are not on)
    const own = new Set(targets.map((c) => c.trackId))
    for (const t of p.tracks) {
      if (own.has(t.id) || t.locked) continue
      const on = p.clips.filter((c) => c.trackId === t.id)
      const moving = on.filter((c) => c.start >= oldEnd - EPS)
      const staying = on.filter((c) => c.start < oldEnd - EPS)
      if (!moving.length || !staying.length) continue
      const gap = Math.min(...moving.map((c) => c.start)) - Math.max(...staying.map(clipEnd))
      grow = Math.max(grow, -Math.max(0, gap))
    }
  }
  grow = snapToFrame(grow, fps)
  if (Math.abs(grow) < EPS) return src
  dt = edge === 'left' ? -grow : grow
  const skip = new Set(targets.map((c) => c.id))
  shiftAfter(p, oldEnd, grow, skip)
  for (const c of targets) {
    if (edge === 'left') {
      // the start stays where it is: only the footage and the length change
      c.in = Math.max(0, c.in + sourceOffset(c, dt))
      c.keys = shiftKeys(c.keys, dt)
      c.duration = snapToFrame(c.duration - dt, fps)
    } else c.duration = snapToFrame(c.duration + dt, fps)
  }
  return p
}

// Roll: move the cut between a clip and the clip touching that edge. One gets longer, the other
// shorter by the same amount; nothing else on the timeline moves. dt: positive = the cut moves later.
export function rollEdit(src: Project, id: string, edge: 'left' | 'right', dt: number, solo = false): Project {
  const p = clone(src)
  const ids = solo ? [id] : withLinks(p, [id])
  const f = frame(p)
  const fps = p.settings.fps
  const pairs: { a?: Clip; b?: Clip }[] = []
  for (const c of p.clips.filter((x) => ids.includes(x.id) && !locked(p, x.trackId))) {
    // a = the clip before the cut, b = the clip after it
    pairs.push(edge === 'right' ? { a: c, b: touchingAfter(p, c) } : { a: touchingBefore(p, c), b: c })
  }
  if (!pairs.length) return src
  for (const { a, b } of pairs) {
    if (a) dt = Math.max(Math.min(dt, footageRoom(p, a).after), f - a.duration)
    if (b) dt = Math.min(Math.max(dt, -footageRoom(p, b).before), b.duration - f)
    // with no clip on the other side it is a plain trim: it may not run into the next clip
    if (a && !b) {
      const next = Math.min(Infinity, ...p.clips.filter((o) => o.trackId === a.trackId && o.start >= clipEnd(a) - EPS && o.id !== a.id).map((o) => o.start))
      dt = Math.min(dt, next - clipEnd(a))
    }
    if (b && !a) {
      const prev = Math.max(0, ...p.clips.filter((o) => o.trackId === b.trackId && clipEnd(o) <= b.start + EPS && o.id !== b.id).map(clipEnd))
      dt = Math.max(dt, prev - b.start)
    }
  }
  dt = snapToFrame(dt, fps)
  if (Math.abs(dt) < EPS) return src
  const done = new Set<string>()
  for (const { a, b } of pairs) {
    if (a && !done.has(a.id)) {
      a.duration = snapToFrame(a.duration + dt, fps)
      done.add(a.id)
    }
    if (b && !done.has(b.id)) {
      moveStart(b, dt, fps)
      done.add(b.id)
    }
  }
  return p
}

// Slip: the clip stays where it is and as long as it is, but shows an earlier or later part of
// its footage. dt: positive = later footage.
export function slipClip(src: Project, id: string, dt: number, solo = false): Project {
  const p = clone(src)
  const ids = solo ? [id] : withLinks(p, [id])
  const targets = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c.trackId) && !isDrawn(c) && !c.freeze && p.media.find((m) => m.id === c.mediaId)?.kind !== 'image')
  if (!targets.length) return src
  for (const c of targets) {
    const room = footageRoom(p, c)
    dt = Math.max(-room.before, Math.min(room.after, dt))
  }
  dt = snapToFrame(dt, p.settings.fps)
  if (Math.abs(dt) < EPS) return src
  for (const c of targets) c.in = Math.max(0, c.in + dt * speedAt(c, 0)) // (slipping: the same stretch of time, earlier or later in the file)
  return p
}

// Slide: the clip moves earlier or later between its neighbours, keeping its own footage and
// length. The clip before it gets longer or shorter at its end, the clip after it at its start.
export function slideClip(src: Project, id: string, dt: number, solo = false): Project {
  const p = clone(src)
  const ids = solo ? [id] : withLinks(p, [id])
  const targets = p.clips.filter((c) => ids.includes(c.id) && !locked(p, c.trackId))
  if (!targets.length) return src
  const f = frame(p)
  const fps = p.settings.fps
  const sets = targets.map((c) => ({ c, a: touchingBefore(p, c), b: touchingAfter(p, c) }))
  for (const { c, a, b } of sets) {
    if (a) dt = Math.max(Math.min(dt, footageRoom(p, a).after), f - a.duration)
    else {
      // nothing touching before: it can move left only into the empty space there
      const prev = Math.max(0, ...p.clips.filter((o) => o.trackId === c.trackId && clipEnd(o) <= c.start + EPS && o.id !== c.id).map(clipEnd))
      dt = Math.max(dt, prev - c.start)
    }
    if (b) dt = Math.min(Math.max(dt, -footageRoom(p, b).before), b.duration - f)
    else {
      const next = Math.min(Infinity, ...p.clips.filter((o) => o.trackId === c.trackId && o.start >= clipEnd(c) - EPS && o.id !== c.id).map((o) => o.start))
      dt = Math.min(dt, next - clipEnd(c))
    }
  }
  dt = snapToFrame(dt, fps)
  if (Math.abs(dt) < EPS) return src
  const moved = new Set(targets.map((c) => c.id))
  const done = new Set<string>()
  for (const { c, a, b } of sets) {
    if (a && !moved.has(a.id) && !done.has(a.id)) {
      a.duration = snapToFrame(a.duration + dt, fps)
      done.add(a.id)
    }
    if (b && !moved.has(b.id) && !done.has(b.id)) {
      moveStart(b, dt, fps)
      done.add(b.id)
    }
    c.start = snapToFrame(c.start + dt, fps)
  }
  return p
}

// ================= markers =================
export function withMarker(src: Project, time: number, patch: { name?: string; color?: string; end?: number; note?: string } = {}): { project: Project; id: string } {
  const t = snapToFrame(Math.max(0, time), src.settings.fps)
  const have = (src.markers || []).find((m) => Math.abs(m.time - t) < 0.5 / src.settings.fps)
  if (have) {
    const next = { ...have, ...patch }
    return { project: { ...src, markers: (src.markers || []).map((m) => (m.id === have.id ? next : m)) }, id: have.id }
  }
  const id = newId('k')
  const markers = [...(src.markers || []), { id, time: t, ...patch }].sort((a, b) => a.time - b.time)
  return { project: { ...src, markers }, id }
}
export function withoutMarker(src: Project, id: string): Project {
  const markers = (src.markers || []).filter((m) => m.id !== id)
  const next: Project = { ...src, markers }
  if (!markers.length) delete next.markers
  return next
}

// ================= copy, cut, paste, drag a copy =================
// What is on the clipboard: the clips, the media files they use (so a paste into another project
// can bring them along), which kind of track each came from, and where the earliest one started.
export interface ClipboardData {
  clips: Clip[]
  media: MediaItem[]
  kinds: Record<string, 'video' | 'audio'>
  origin: number
  length: number
}
export function copyOf(src: Project, ids: string[]): ClipboardData | null {
  const set = new Set(ids)
  const clips = src.clips.filter((c) => set.has(c.id))
  if (!clips.length) return null
  const used = new Set(clips.map((c) => c.mediaId))
  const origin = Math.min(...clips.map((c) => c.start))
  return {
    clips: structuredClone(clips),
    media: structuredClone(src.media.filter((m) => used.has(m.id))),
    kinds: Object.fromEntries(clips.map((c) => [c.trackId, trackOf(src, c.trackId)?.kind || 'video'])),
    origin,
    length: Math.max(...clips.map(clipEnd)) - origin
  }
}
// Put the clipboard on the timeline with its earliest clip at `at`, each clip on the track it came
// from (or the first track of that kind, when that track is not in this project).
// overwrite: it replaces what is there. insert: everything from `at` on moves later first.
export function pasteClips(src: Project, data: ClipboardData, at: number, mode: 'overwrite' | 'insert'): { project: Project; ids: string[] } {
  let p = clone(src)
  const fps = p.settings.fps
  const start = snapToFrame(Math.max(0, at), fps)
  // the media files: the ones already in the project are reused (same id, or the same file)
  const mediaId = new Map<string, string>()
  for (const m of data.media) {
    const have = p.media.find((x) => x.id === m.id) || p.media.find((x) => x.path.replace(/\\/g, '/').toLowerCase() === m.path.replace(/\\/g, '/').toLowerCase())
    if (have) mediaId.set(m.id, have.id)
    else {
      const { binId: _bin, ...rest } = m
      p.media.push({ ...rest })
      mediaId.set(m.id, m.id)
    }
  }
  const trackFor = (c: Clip): string | null => {
    const kind = data.kinds[c.trackId] || 'video'
    const same = p.tracks.find((t) => t.id === c.trackId && t.kind === kind)
    const t = same || p.tracks.find((x) => x.kind === kind)
    return t && !t.locked ? t.id : null
  }
  if (mode === 'insert') {
    p = splitAt(p, start)
    shiftAfter(p, start, snapToFrame(data.length, fps), new Set())
  }
  const links = new Map<string, string>()
  const ids: string[] = []
  const added: Clip[] = []
  for (const c of data.clips) {
    const trackId = trackFor(c)
    if (!trackId) continue
    const copy: Clip = { ...structuredClone(c), id: newId('c'), trackId, start: snapToFrame(start + (c.start - data.origin), fps) }
    if (c.mediaId) copy.mediaId = mediaId.get(c.mediaId) || c.mediaId
    if (c.linkId) {
      if (!links.has(c.linkId)) links.set(c.linkId, newId('l'))
      copy.linkId = links.get(c.linkId)
    }
    delete copy.dissolve // a dissolve belongs to the cut it sat on
    added.push(copy)
  }
  // a link with only one clip left is no link
  for (const c of added) if (c.linkId && added.filter((x) => x.linkId === c.linkId).length < 2) delete c.linkId
  const mine = new Set(added.map((c) => c.id))
  for (const c of added) {
    if (mode === 'overwrite') clearRange(p, c.trackId, c.start, clipEnd(c), mine)
    p.clips.push(c)
    ids.push(c.id)
  }
  return { project: p, ids }
}
// Drag a copy: the clips stay where they are and copies of them land `dt` seconds away
// (and, with rowShift, on other tracks), replacing what is there.
export function duplicateClips(src: Project, ids: string[], dt: number, rowShift: { kind: 'video' | 'audio'; by: number } | null): { project: Project; ids: string[] } {
  const data = copyOf(src, ids)
  if (!data) return { project: src, ids: [] }
  const p = clone(src)
  const links = new Map<string, string>()
  const copies: Clip[] = data.clips
    .filter((c) => !locked(p, c.trackId))
    .map((c) => {
      const copy: Clip = { ...c, id: newId('c') }
      if (c.linkId) {
        if (!links.has(c.linkId)) links.set(c.linkId, newId('l'))
        copy.linkId = links.get(c.linkId)
      }
      delete copy.dissolve
      return copy
    })
  if (!copies.length) return { project: src, ids: [] }
  for (const c of copies) if (c.linkId && copies.filter((x) => x.linkId === c.linkId).length < 2) delete c.linkId
  p.clips.push(...copies)
  const newIds = copies.map((c) => c.id)
  // the copies are moved like any clips (they clear the place they land on, each other aside)
  const moved = moveClips(p, newIds, dt, rowShift)
  return { project: moved, ids: newIds }
}

// ================= turning clips off, naming them =================
export function withClipsOff(src: Project, ids: string[], off: boolean): Project {
  const set = new Set(ids)
  return {
    ...src,
    clips: src.clips.map((c) => {
      if (!set.has(c.id) || !!c.off === off) return c
      const next: Clip = { ...c }
      if (off) next.off = true
      else delete next.off
      return next
    })
  }
}
export function withClipName(src: Project, ids: string[], name: string): Project {
  const set = new Set(ids)
  const clean = name.trim().slice(0, 80)
  return {
    ...src,
    clips: src.clips.map((c) => {
      if (!set.has(c.id)) return c
      const next: Clip = { ...c }
      if (clean) next.name = clean
      else delete next.name
      return next
    })
  }
}

// ================= tracks =================
// A new empty track: a video track goes on top of the other video tracks, an audio track at the bottom.
export function addTrack(src: Project, kind: 'video' | 'audio'): { project: Project; id: string } {
  const p = clone(src)
  return { project: p, id: pushTrack(p, kind).id }
}
// (the same, on a project that is already a copy)
function pushTrack(p: Project, kind: 'video' | 'audio'): Track {
  const letter = kind === 'video' ? 'V' : 'A'
  let n = p.tracks.filter((t) => t.kind === kind).length + 1
  while (p.tracks.some((t) => t.id === `${letter}${n}` || t.name === `${letter}${n}`)) n++
  const track: Track = { id: `${letter}${n}`, kind, name: `${letter}${n}`, muted: false, hidden: false, locked: false }
  if (kind === 'video') p.tracks.splice(p.tracks.filter((t) => t.kind === 'video').length, 0, track)
  else p.tracks.push(track)
  return track
}
// Take a track away. An empty one just goes; one with clips needs `withClips` (the clips go with it).
// The last track of a kind always stays.
export function removeTrack(src: Project, id: string, withClips = false): Project {
  const t = trackOf(src, id)
  if (!t) throw new Error(`No track "${id}".`)
  if (src.tracks.filter((x) => x.kind === t.kind).length <= 1) throw new Error(`${t.name} is the only ${t.kind} track: one always stays.`)
  const count = src.clips.filter((c) => c.trackId === id).length
  if (count && !withClips) throw new Error(`${t.name} still has ${count} clip${count === 1 ? '' : 's'} on it. Move or delete them first.`)
  return { ...src, tracks: src.tracks.filter((x) => x.id !== id), clips: src.clips.filter((c) => c.trackId !== id) }
}

// ================= effects =================
// Blur and sharpen of video, picture and adjustment clips (a patch; a value of 0 takes that effect off).
export function withFx(src: Project, ids: Set<string>, patch: Partial<ClipFx> | null): Project {
  const video = new Set(src.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || !video.has(c.trackId) || c.kind === 'text' || c.kind === 'shape' || c.kind === 'scene') return c
    const next: Clip = { ...c }
    const fx = patch ? cleanFx({ ...(c.fx || {}), ...patch }) : {}
    if (isNeutralFx(fx)) delete next.fx
    else next.fx = fx
    return next
  })
  return { ...src, clips }
}
// ================= blend modes and masks =================
// How the given clips mix with what is under them (video, pictures, titles and shapes; 'normal' or null takes it off).
export function withBlend(src: Project, ids: Set<string>, mode: BlendMode | null): Project {
  const video = new Set(src.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const known = mode && mode !== 'normal' && BLEND_MODES.some((b) => b.id === mode) ? mode : null
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || !video.has(c.trackId) || c.kind === 'adjust') return c
    const next: Clip = { ...c }
    if (known) next.blend = known
    else delete next.blend
    return next
  })
  return { ...src, clips }
}
// The mask of the given clips: a patch on the mask they have (or on a centred rectangle); null takes it off.
export function withMask(src: Project, ids: Set<string>, patch: Partial<ClipMask> | null): Project {
  const video = new Set(src.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const clips = src.clips.map((c) => {
    if (!ids.has(c.id) || !video.has(c.trackId)) return c
    const next: Clip = { ...c }
    const mask = patch ? cleanMask({ ...(c.mask || DEFAULT_MASK), ...patch }) : null
    if (mask) next.mask = mask
    else delete next.mask
    return next
  })
  return { ...src, clips }
}
// Change masks at timeline time `time`: a setting that is animated gets a keyframe there (so the
// mask moves over time), one that is not just changes.
export function withMaskAt(src: Project, ids: Set<string>, patch: Partial<ClipMask>, time: number): Project {
  let p = src
  const plain: Partial<ClipMask> = { ...patch }
  for (const prop of MASK_KEY_PROPS) {
    const field = MASK_KEY_FIELD[prop]
    const v = patch[field]
    if (typeof v !== 'number') continue
    const keyed = new Set(src.clips.filter((c) => ids.has(c.id) && c.keys?.[prop]?.length).map((c) => c.id))
    if (!keyed.size) continue
    p = withKeys(p, keyed, prop, (c, keys) => withKey(keys, { t: Math.round((time - c.start) * 1000) / 1000, v: Math.round(v * 10000) / 10000 }))
    if (keyed.size === ids.size) delete plain[field] // animated on every one of them: nothing plain left to change
  }
  return Object.keys(plain).length ? withMask(p, ids, plain) : p
}
// An adjustment layer: a clip on a video track whose colour and effects apply to everything under it.
export function addAdjustClip(src: Project, time: number, duration: number, trackId?: string): { project: Project; id: string } {
  return addDrawnClip(src, time, duration, { kind: 'adjust', adjust: { amount: 1 } }, trackId)
}
export function withAdjustAmount(src: Project, ids: Set<string>, amount: number): Project {
  const a = Math.round(Math.max(0, Math.min(1, amount)) * 1000) / 1000
  return { ...src, clips: src.clips.map((c) => (ids.has(c.id) && c.kind === 'adjust' ? { ...c, adjust: { amount: a } } : c)) }
}

// ================= 3D shots (shared/scene.ts) =================
// A 3D shot lands like a title: on the lowest video track that is free above what is there.
export function addSceneClip(src: Project, time: number, duration: number, scene: SceneProps, trackId?: string): { project: Project; id: string } {
  return addDrawnClip(src, time, duration, { kind: 'scene', scene }, trackId)
}
// Change the scene of 3D shots (whatever `change` returns takes its place).
export function withScene(src: Project, ids: Set<string>, change: (sc: SceneProps, c: Clip) => SceneProps): Project {
  return { ...src, clips: src.clips.map((c) => (ids.has(c.id) && c.kind === 'scene' && c.scene ? { ...c, scene: change(c.scene, c) } : c)) }
}
const keyAt = (c: Clip, time: number, v: number): Key => ({ t: Math.round((time - c.start) * 1000) / 1000, v: Math.round(v * 10000) / 10000 })
// Change a shot's camera at timeline time `time`: a setting that is animated gets a keyframe there,
// one that is not just changes (`key`: give every setting named a keyframe, animated or not).
export function withCameraAt(src: Project, id: string, patch: Partial<SceneCamera>, time: number, key = false): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip?.scene) return src
  const ids = new Set([id])
  let p = src
  const plain: Partial<SceneCamera> = {}
  for (const f of CAM_FIELDS) {
    const v = patch[f]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const prop = camProp(f)
    if (key || clip.keys?.[prop]?.length) p = withKeys(p, ids, prop, (c, keys) => withKey(keys, keyAt(c, time, v)))
    else plain[f] = v
  }
  return Object.keys(plain).length ? withScene(p, ids, (sc) => ({ ...sc, camera: cleanCamera(plain, sc.camera) })) : p
}
// The same for one subject of a shot: where it is, which way it faces, how big it is.
export function withSubjectAt(src: Project, id: string, subject: string, patch: Partial<Record<SubField, number>>, time: number, key = false): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip?.scene?.subjects.some((s) => s.id === subject)) return src
  const ids = new Set([id])
  let p = src
  const plain: Partial<Record<SubField, number>> = {}
  for (const f of SUB_FIELDS) {
    const v = patch[f]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const prop = subProp(subject, f)
    if (key || clip.keys?.[prop]?.length) p = withKeys(p, ids, prop, (c, keys) => withKey(keys, keyAt(c, time, v)))
    else plain[f] = v
  }
  return Object.keys(plain).length ? withScene(p, ids, (sc) => ({ ...sc, subjects: sc.subjects.map((s) => (s.id === subject ? cleanSubject(plain, s) : s)) })) : p
}
// Take a shot's camera MOVE away: every keyframe the camera has goes, and the camera stays as it
// is at `time` (timeline seconds), so the picture at that moment does not change.
export function withoutCameraMove(src: Project, id: string, time: number): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip?.scene) return src
  const ids = new Set([id])
  const now = sceneAt(clip, time, src.settings.width / src.settings.height).camera
  let p = src
  for (const f of CAM_FIELDS) p = withKeys(p, ids, camProp(f), () => undefined)
  return withScene(p, ids, (sc) => ({ ...sc, movement: undefined, exposure: undefined, baked: undefined, camera: { ...now } }))
}
// Take a subject out of a shot, with every keyframe it had.
export function withoutSubject(src: Project, id: string, subject: string): Project {
  const ids = new Set([id])
  let p = withScene(src, ids, (sc) => ({ ...sc, subjects: sc.subjects.filter((s) => s.id !== subject) }))
  for (const f of SUB_FIELDS) p = withKeys(p, ids, subProp(subject, f), () => undefined)
  return p
}

// ================= a video style =================
// Put the chosen parts of a style on the open sequence (shared/video-styles.ts says what each part
// sets). Titles and transitions on locked tracks are left alone. The color goes on as ONE
// adjustment layer from the start to the end of the video, on a track right above the highest
// footage and so below titles that sit above it; a layer left by an earlier style is replaced.
// `presetOk` says whether a motion preset by that name exists.
export interface StyleDone {
  captions: boolean
  titles: number
  motion: number
  transitions: number
  color: boolean
  layerTrack?: string // the name of the track the color layer is on
  noPreset?: string // the style names a title animation this editor does not have
}
export function withVideoStyle(src: Project, style: VideoStyle, parts: Set<StylePart>, presetOk: (name: string) => boolean = () => true): { project: Project; did: StyleDone } {
  const p = clone(src)
  const fps = p.settings.fps
  const did: StyleDone = { captions: false, titles: 0, motion: 0, transitions: 0, color: false }
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  if (parts.has('captions') && style.captions) {
    p.captions = { on: p.captions?.on ?? true, ...(p.captions?.vocab ? { vocab: p.captions.vocab } : {}), style: { ...style.captions } }
    did.captions = true
  }
  const wantMotion = parts.has('motion') && !!style.motion
  if (wantMotion && !presetOk(style.motion!.preset)) did.noPreset = style.motion!.preset
  for (const c of p.clips) {
    if (locked(p, c.trackId)) continue
    if (c.kind === 'text' && c.text) {
      if (parts.has('titles') && style.title) {
        c.text = { ...c.text, ...style.title }
        did.titles++
      }
      if (wantMotion && !did.noPreset && c.text.text.split(/\s+/).filter(Boolean).length <= (style.motion!.words ?? MOTION_WORDS)) {
        const m = style.motion!
        // the same animation as before keeps its own speed and settings; another one starts fresh
        const anim: TextAnim = c.anim?.preset === m.preset ? { ...c.anim } : { preset: m.preset }
        if (m.accent) anim.accent = m.accent
        else delete anim.accent
        if (m.second) anim.second = m.second
        else delete anim.second
        if (m.out) anim.out = true
        else delete anim.out
        c.anim = anim
        did.motion++
      }
    }
    if (parts.has('transitions') && style.transition && video.has(c.trackId) && (c.dissolve || 0) > 0) {
      const t = cleanTransition(style.transition)
      if (isPlainDissolve(t)) delete c.transition
      else c.transition = t
      did.transitions++
    }
  }
  if (parts.has('color') && style.color) {
    p.clips = p.clips.filter((c) => !c.fromStyle)
    const tracks = p.tracks.filter((t) => t.kind === 'video')
    const footage = new Set(footageClips(p).map((c) => c.trackId))
    let top = -1
    tracks.forEach((t, i) => {
      if (footage.has(t.id)) top = i
    })
    const end = snapToFrame(footageEnd(p), fps)
    if (top >= 0 && end > 0) {
      const above = tracks[top + 1]
      let track = above && !above.locked && !p.clips.some((c) => c.trackId === above.id) ? above : undefined
      if (!track) {
        let n = tracks.length + 1
        while (p.tracks.some((t) => t.id === `V${n}`)) n++
        let name = 'Style'
        for (let k = 2; p.tracks.some((t) => t.name.toLowerCase() === name.toLowerCase()); k++) name = `Style ${k}`
        track = { id: `V${n}`, kind: 'video', name, muted: false, hidden: false, locked: false }
        p.tracks.splice(p.tracks.indexOf(tracks[top]) + 1, 0, track)
      }
      p.clips.push({ id: newId('c'), mediaId: '', trackId: track.id, start: 0, in: 0, duration: end, volume: 1, kind: 'adjust', adjust: { amount: 1 }, color: structuredClone(style.color), name: styleLayerName(style.name), fromStyle: style.name })
      did.color = true
      did.layerTrack = track.name
    }
  }
  return { project: p, did }
}

// ================= a sequence from clips =================
// The given clips move into a new sequence of their own (at its start, on the tracks they were on),
// and that sequence takes their place in the open one as a single clip: a group of footage that can
// be moved, trimmed and treated as one piece. It stays editable: open the sequence.
export function withSequenceFromClips(src: Project, ids: string[], name?: string): { project: Project; ids: string[]; sequenceId: string; name: string } {
  const set = new Set(ids)
  const picked = src.clips.filter((c) => set.has(c.id))
  if (!picked.length) throw new Error('Select the clips to put in a sequence first.')
  if (picked.some((c) => locked(src, c.trackId))) throw new Error('One of those clips is on a locked track. Unlock it first.')
  const t0 = Math.min(...picked.map((c) => c.start))
  const t1 = Math.max(...picked.map((c) => clipEnd(c)))
  const taken = new Set(allSequences(src).map((s) => s.name.toLowerCase()))
  let label = (name || '').trim()
  if (label && taken.has(label.toLowerCase())) throw new Error(`There is already a sequence called "${label}".`)
  for (let i = 1; !label; i++) if (!taken.has(`group ${i}`)) label = `Group ${i}`
  const seq: Sequence = {
    id: newId('seq'),
    name: label,
    settings: { ...src.settings },
    tracks: JSON.parse(JSON.stringify(src.tracks)),
    clips: picked.map((c) => ({ ...structuredClone(c), start: Math.round((c.start - t0) * 1e6) / 1e6 }))
  }
  let p = clone(src)
  const o = openInfo(p)
  const others = [...(p.sequences || [])]
  others.splice(Math.min(others.length, o.at), 0, seq) // its tab goes right after the open one
  p.sequence = o
  p.sequences = others
  p.clips = p.clips.filter((c) => !set.has(c.id))
  p = withSequenceMedia(p)
  const m = p.media.find((x) => x.sequenceId === seq.id)!
  const fps = p.settings.fps
  const start = snapToFrame(t0, fps)
  const duration = Math.max(frame(p), snapToFrame(t1 - t0, fps))
  // a track for it: one the clips were on if that stretch is now free there, else any free one, else a new one
  const trackFor = (kind: 'video' | 'audio'): string => {
    const busy = (id: string) => p.clips.some((c) => c.trackId === id && c.start < start + duration - EPS && clipEnd(c) > start + EPS)
    const order = p.tracks.filter((t) => t.kind === kind && !t.locked)
    const was = new Set(picked.map((c) => c.trackId))
    const free = [...order.filter((t) => was.has(t.id)), ...order.filter((t) => !was.has(t.id))].find((t) => !busy(t.id))
    if (free) return free.id
    const r = addTrack(p, kind)
    p = r.project
    return r.id
  }
  const kindOf = new Map(src.tracks.map((t) => [t.id, t.kind]))
  const hasPicture = picked.some((c) => kindOf.get(c.trackId) === 'video')
  const hasSound = picked.some((c) => kindOf.get(c.trackId) === 'audio')
  const linkId = hasPicture && hasSound ? newId('l') : undefined
  const made: string[] = []
  for (const kind of ['video', 'audio'] as const) {
    if (kind === 'video' ? !hasPicture : !hasSound) continue
    const c: Clip = { id: newId('c'), mediaId: m.id, trackId: trackFor(kind), start, in: 0, duration, volume: 1, linkId }
    p.clips.push(c)
    made.push(c.id)
  }
  return { project: p, ids: made, sequenceId: seq.id, name: label }
}

// ================= moving keyframes =================
// One keyframe of one property gets another time and / or value (clip time `from` is where it is now).
export function withKeyMoved(src: Project, id: string, prop: KeyProp, from: number, to: { t: number; v: number }): Project {
  return withKeys(src, new Set([id]), prop, (_c, keys) => {
    const old = keyNear(keys, from)
    if (!old) return keys
    const key: Key = { t: to.t, v: to.v }
    if (old.ease) key.ease = old.ease
    return withKey(withoutKey(keys, old.t), key)
  })
}
// A moment of a clip moves in time: every keyframe it has at clip time `from` (whatever the
// property) goes to clip time `to`, values and eases unchanged. The diamonds on the timeline are
// such moments. One that lands on another keyframe of the same property replaces it.
export function withKeyTimeMoved(src: Project, id: string, from: number, to: number): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip?.keys) return src
  const t = Math.round(Math.max(0, Math.min(clip.duration, to)) * 1000) / 1000
  let p = src
  for (const prop of keyPropsOf(clip)) {
    const old = keyNear(clip.keys[prop], from)
    if (old) p = withKeyMoved(p, id, prop, old.t, { t, v: old.v })
  }
  return p
}
// The keyframes of a clip at clip time `at` (every property that has one there): all removed, or all given an ease.
export function withKeysAt(src: Project, id: string, at: number, change: { remove?: boolean; ease?: Key['ease'] }): Project {
  const clip = src.clips.find((c) => c.id === id)
  if (!clip?.keys) return src
  let p = src
  for (const prop of keyPropsOf(clip)) {
    const old = keyNear(clip.keys[prop], at)
    if (!old) continue
    p = withKeys(p, new Set([id]), prop, (_c, keys) => {
      if (change.remove) return withoutKey(keys, old.t)
      const next: Key = { t: old.t, v: old.v }
      if (change.ease && change.ease !== 'linear') next.ease = change.ease
      return keys.map((k) => (k === old ? next : k))
    })
  }
  return p
}

// ================= templates =================
// The given clips as a template: timed from 0, each with the row its track had among the tracks
// the template uses (so the stack keeps its order wherever it is put). null: nothing to save.
export function templateOf(src: Project, ids: string[], name: string): Template | null {
  const data = copyOf(src, ids)
  if (!data) return null
  // (a sequence used as a clip stays out: the sequence itself lives in its project)
  const standIns = new Set(src.media.filter((m) => m.sequenceId).map((m) => m.id))
  const clips = data.clips.filter((c) => !standIns.has(c.mediaId))
  if (!clips.length) return null
  const origin = Math.min(...clips.map((c) => c.start))
  const rows: Record<string, number> = {}
  for (const kind of ['video', 'audio'] as const) {
    const order = src.tracks.filter((t) => t.kind === kind).map((t) => t.id)
    const used = [...new Set(clips.filter((c) => (data.kinds[c.trackId] || 'video') === kind).map((c) => c.trackId))].sort((a, b) => order.indexOf(a) - order.indexOf(b))
    used.forEach((id, i) => (rows[id] = i))
  }
  const usedMedia = new Set(clips.map((c) => c.mediaId))
  // a dissolve (or other transition) stays only when the clip it comes from is in the template too
  const joined = (c: Clip) => clips.some((x) => x !== c && x.trackId === c.trackId && Math.abs(clipEnd(x) - c.start) < EPS)
  return {
    id: newId('tpl'),
    name,
    made: new Date().toISOString(),
    clips: clips.map((c) => {
      const copy: Clip = { ...c, start: Math.round((c.start - origin) * 1e6) / 1e6 }
      if (!joined(c)) {
        delete copy.dissolve
        delete copy.transition
      }
      return copy
    }),
    media: data.media.filter((m) => usedMedia.has(m.id) && !m.sequenceId).map(({ binId: _bin, markIn: _in, markOut: _out, ...m }) => m),
    kinds: Object.fromEntries(clips.map((c) => [c.trackId, data.kinds[c.trackId] || 'video'])),
    rows,
    length: Math.max(...clips.map(clipEnd)) - origin,
    size: { width: src.settings.width, height: src.settings.height }
  }
}
// Put a template on the timeline with its first clip at `at`. It lands on the lowest tracks where
// every one of its clips finds a free stretch (from the track `above` upwards, if given), and
// tracks are added when there are not enough: nothing that is there is covered.
// texts: new words for its titles, in the order they appear.
export function withTemplate(src: Project, tpl: Template, at: number, o: { above?: string; texts?: string[] } = {}): { project: Project; ids: string[] } {
  let p = clone(src)
  const fps = p.settings.fps
  const start = snapToFrame(Math.max(0, at), fps)
  // its files: the ones already in the project are reused (the same id, or the same file)
  const mediaId = new Map<string, string>()
  for (const m of tpl.media) {
    const have = p.media.find((x) => x.id === m.id) || p.media.find((x) => x.path.replace(/\\/g, '/').toLowerCase() === m.path.replace(/\\/g, '/').toLowerCase())
    if (have) mediaId.set(m.id, have.id)
    else {
      p.media.push({ ...m })
      mediaId.set(m.id, m.id)
    }
  }
  const kindOf = (c: Clip) => tpl.kinds[c.trackId] || 'video'
  const rowOf = (c: Clip) => tpl.rows[c.trackId] || 0
  const place = (kind: 'video' | 'audio', from: number): Map<number, string> => {
    const out = new Map<number, string>()
    const mine = tpl.clips.filter((c) => kindOf(c) === kind)
    if (!mine.length) return out
    const rows = Math.max(...mine.map(rowOf)) + 1
    const tracks = () => p.tracks.filter((t) => t.kind === kind)
    const free = (t: Track, c: Clip) => !t.locked && !p.clips.some((x) => x.trackId === t.id && x.start < start + c.start + c.duration - EPS && clipEnd(x) > start + c.start + EPS)
    let base = Math.max(0, from)
    for (; base < tracks().length; base++) {
      const list = tracks()
      if (
        mine.every((c) => {
          const t = list[base + rowOf(c)]
          return !t || free(t, c) // (a row above the top track: a track is added for it)
        })
      )
        break
    }
    while (tracks().length < base + rows) p = addTrack(p, kind).project
    const list = tracks()
    for (let r = 0; r < rows; r++) out.set(r, list[base + r].id)
    return out
  }
  const videoRows = place('video', o.above ? p.tracks.filter((t) => t.kind === 'video').findIndex((t) => t.id === o.above) : 0)
  const audioRows = place('audio', 0)
  const links = new Map<string, string>()
  const added: Clip[] = []
  for (const c of tpl.clips) {
    const trackId = (kindOf(c) === 'video' ? videoRows : audioRows).get(rowOf(c))
    if (!trackId) continue
    // (start and end are each put on a frame, so clips that touched still touch at another frame rate)
    const from = snapToFrame(start + c.start, fps)
    const copy: Clip = { ...structuredClone(c), id: newId('c'), trackId, start: from, duration: Math.max(1 / fps, snapToFrame(start + c.start + c.duration, fps) - from) }
    if (c.mediaId) copy.mediaId = mediaId.get(c.mediaId) || c.mediaId
    if (c.linkId) {
      if (!links.has(c.linkId)) links.set(c.linkId, newId('l'))
      copy.linkId = links.get(c.linkId)
    }
    added.push(copy)
  }
  for (const c of added) if (c.linkId && added.filter((x) => x.linkId === c.linkId).length < 2) delete c.linkId
  if (o.texts?.length) {
    const titles = added.filter((c) => c.kind === 'text' && c.text).sort((a, b) => a.start - b.start)
    titles.forEach((c, i) => {
      if (o.texts![i] !== undefined) c.text = { ...c.text!, text: String(o.texts![i]) }
    })
  }
  p.clips.push(...added)
  return { project: p, ids: added.map((c) => c.id) }
}

// Reverse switched on or off for these clips (see shared/reverse.ts). A clip keeps its place, its
// length, its speed and the stretch of footage it shows; only the direction changes. `in` is
// rewritten once: it counts in the file's mirror while the clip plays backwards.
export function withReverse(src: Project, ids: string[], on: boolean): Project {
  const set = new Set(ids)
  const media = new Map(src.media.map((m) => [m.id, m]))
  return {
    ...src,
    clips: src.clips.map((c) => {
      const m = media.get(c.mediaId)
      if (!set.has(c.id) || !m || !!c.reverse === on) return c
      const next: Clip = { ...c, in: reverseIn(c, m) }
      if (on) next.reverse = true
      else delete next.reverse
      return next
    })
  }
}
