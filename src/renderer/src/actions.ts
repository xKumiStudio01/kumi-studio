// Every editor command lives here, so the toolbar, keyboard shortcuts and the AI
// bridge (window.__vedit.run) all do exactly the same thing.
import { captionCues, Cue } from '../../shared/captions'
import { sourcePlayer } from './source'
import { ClipFx, FX_LIMITS, GRADE_LIMITS, HUE_NAMES, hueOf, wheelText } from '../../shared/fx'
import { cleanTransition, findTransition, isPlainDissolve, Transition, transitionLabel, TRANSITIONS } from '../../shared/transitions'
import { CardKind, cleanPreset, EncodedBy, encodedByText, EncodeWith, EXPORT_PRESETS, ExportOutput, ExportPreset, fileTag, findExportPreset, FIT_MODES, FORMATS, QUALITIES, resolveExport } from '../../shared/export-presets'
import { cleanCombo, COMMANDS, findCommand, KEY_PRESETS, KeyOverrides, keysFor, MAX_KEYS, RESERVED, tidy, withKeyFor } from './keymap'
import { cleanDuck, DEFAULT_DUCK, fromDb, Loudness, MAX_GAIN, toDb, withDuck } from '../../shared/audio'
import { DEFAULT_FILLERS, fillerRanges, findPhrase, pauseRanges, Range, scriptTokens, tokenRange } from '../../shared/transcript'
import {
  BUILTIN_TEXT_STYLES,
  Clip,
  MARKER_COLORS,
  CAPTION_STYLES,
  clipSpeed,
  sourceAt,
  sourceOffset,
  CaptionLayer,
  CaptionStyle,
  ClipColor,
  COLOR_LOOKS,
  DEFAULT_SHAPE,
  DEFAULT_TEXT,
  Ease,
  Key,
  KeyProp,
  emptyProject,
  ExportRange,
  isDrawn,
  MediaBin,
  MediaItem,
  NEUTRAL_COLOR,
  newId,
  Note,
  NoteArea,
  Project,
  ProjectSettings,
  SavedCaptionStyle,
  SavedTextStyle,
  ShapeProps,
  projectDuration,
  rangeOf,
  sliceProject,
  TextAnim,
  TextPicture,
  TextProps,
  Transform,
  Transcript,
  Word
} from '../../shared/project'
import { engine } from './engine'
import { maskImagesFor } from './mask'
import { cleanTemplate, findTemplate, Template, templateSummary } from '../../shared/templates'
import { allVideoStyles, cleanVideoStyles, findVideoStyle, MOTION_WORDS, partsOf, STYLE_COUNT, STYLE_PARTS, styleEffect, styleNameOf, styleOfProject, StylePart, styleParts, VideoStyle } from '../../shared/video-styles'
import { activeRules, cleanRules, Rule, RULE_COUNT, rulesText, ruleWords, sameRule } from '../../shared/rules'
import { CHANNEL_CHOICES, DENOISE_CHOICES, oneSided } from '../../shared/audio'
import { cleanJob, forgetFailed, whenClean } from './clean'
import { forgetFailedProxy, proxyJob, whenProxy } from './proxy'
import { canProxy } from '../../shared/proxy'
import { compPresetOf, eqFromPreset, eqPresetOf } from '../../shared/mixer'
import { audibleTracks, COMP_DEFAULT, COMP_PRESETS, EQ_PRESETS, findPreset as findMixPreset, masterGain, soloTracks, TrackComp, TrackEq, trackGain, TrackMixPatch, trackPan, withMaster, withTrackMix } from '../../shared/mixer'
import { TrackChain, loadCompressor } from './mixer-audio'
import type { Track } from '../../shared/project'
import { fileLinkWords, type FileLink, type StartInfo } from '../../shared/start'
import { PRODUCT } from '../../shared/product'
import { allSequences, findSequence, MAX_NEST, nestProblem, nestTrouble, openInfo, sequenceDuration, sequencesUsing, withNewSequence, withOpenSequence, withoutSequence, withSequenceClosed, withSequenceMedia, withSequenceName } from '../../shared/sequences'
import { BLEND_MODES, BlendMode, findBlend } from '../../shared/blend'
import { cleanPoints, ClipMask, limitsEffects, MASK_LIMITS } from '../../shared/mask'
import { clipBlends, clipWindow, fillScale, NEUTRAL_TRANSFORM, sizeFacts } from '../../shared/motion'
import { findPreset, MOTION_PRESETS, motionFrame, motionMoving } from './motion-text'
import { isMaskKeyProp, MASK_KEY_FIELD, MASK_KEY_PROPS, baseValue, hasPictureKeys, KEY_PROPS, keyPropsOf, isKeyProp, keyNear, lastKeyTime, propAt, shapeAt, textAt, transformAt, withKey, withoutKey } from '../../shared/keys'
import { findShapePreset, SHAPE_PRESETS, shapeFrame, shapeFrom } from './shapes'
import { cameraCommands, cameraInfo } from './camera-actions'
import { monitorClip, watchTakes } from './camera-recording'
import { sceneFrame, shotFrame } from './scene3d'
import { authoredScene, continuousScene, camProp, CAM_FIELDS, cameraPose, cameraWords, cleanCamera, cleanScene, cleanSubject, colorName, DEFAULT_CAMERA, DEFAULT_SCENE, findAngle, fitCamera, cleanParts, MAX_PARTS, partsOf as sceneParts, subjectSize, SHOT_ANGLES, isSceneKeyProp, MAX_SUBJECTS, newSubjectId, projectPoint, SCENE_COLORS, sceneAt, sceneKeyOf, sceneKeyRange, sceneMoves, SUB_FIELDS, SUBJECT_KINDS, subjectMiddle, subjectName, type CamField, type SceneCamera, type SceneProps, type SceneSubject, type SubField } from '../../shared/scene'
import { drawTextClip } from './text'
import { addSceneClip, withScene, withCameraAt, withSubjectAt, withoutSubject, withoutCameraMove } from './ops'
import { templateOf, withTemplate, withKeyMoved, withKeyTimeMoved, withSequenceFromClips, withBlend, withMask, addTextClip, cutRanges, deleteClips, editPoints, insertFreeze, withAnim, withFades, withFreezeLength, withSpeed, withTransform, moveClips, placeMedia, splitAt, trimClip, withClipColor, withLinks, withText, linkGroup, setFollowLinks, withLink, withoutLinks, withKeys, addShapeClip, withShape, placePiece, rippleTrim, rollEdit, slipClip, slideClip, withMarker, withoutMarker, copyOf, pasteClips, ClipboardData, withClipsOff, withClipName, addTrack, removeTrack, withFx, addAdjustClip, withAdjustAmount } from './ops'
import { captionBand, renderCaptionStrip, renderTextPng } from './text'
import type { AgentState } from '../../preload/index'
import { commit, getPlayhead, getState, logActivity, Question, redo, setLive, setState, undo, Usage, Tool, TOOLS, FOLD_KEY, FOLDED_FOR_BEGINNERS } from './store'
import { formatTC } from './time'
import { forgetLuts } from './lut'
import { forgetFailedStable, stableCopy, stableJob } from './stable'
import { forgetFailedReverse, reversedCopy, reverseJob } from './reverse'
import { canReverse, fileIn } from '../../shared/reverse'
import { cutTimesFor, findCuts, sceneLevel, SceneLevel, SCENE_GAP } from '../../shared/scenes'
import { withReverse } from './ops'
import { STABILIZE_CHOICES } from '../../shared/stabilize'
import { activeLuts, cleanWheels, ClipLut, ClipWheels, colorControlsInUse, ColorWheel, lutsOf, slidersNeutral, WHEEL_RANGES, WheelRange, withLutList } from '../../shared/project'
import { placeOverlay, trackOf, withClipLuts, withVideoStyle } from './ops'
import type { Pointed } from './ops'
import { clipEnd, noteUnanswered, noteWaiting } from '../../shared/project'
import { cleanLutName, Lut, LUT_MAX_SIZE, lutAmountOf } from '../../shared/lut'
import { allGuides, cleanGuide, clearArea, defaultGuides, findGuide, Guide, guideMisfit, GUIDES, guideShapes } from '../../shared/guides'
import { mediaMatches, searchWords } from '../../shared/media-search'
import { tidyView, View, VIEW_MAX, VIEW_MIN } from '../../shared/view'
import { bakeLut, lookFileText } from '../../shared/bake'
import { timelineSummary, timelineXml, type TimelineXmlReport } from '../../shared/timeline-xml'
import { SUBTITLE_FORMATS, SUBTITLE_LINES, subtitleCues, subtitleExt, subtitleFile, SubtitleFormat, SubtitleLines, suggestedLines } from '../../shared/subtitles'

const status = (s: string) => setState({ status: s })

async function checkOffline(p: Project): Promise<string[]> {
  const ok = await window.api.exists(p.media.map((m) => m.path))
  return p.media.filter((m, i) => !ok[i] && !m.sequenceId).map((m) => m.id) // (a sequence's stand-in is not a file)
}

// Add media to the project. With a folder (binId), new files land in it and files that were
// already in the project move into it.
const pathKey = (p: string) => p.replace(/\\/g, '/').toLowerCase() // the same file, however its path was typed
export function addMedia(items: MediaItem[], binId?: string): MediaItem[] {
  if (!items.length) return []
  const s = getState()
  const known = new Map(s.project.media.map((m) => [pathKey(m.path), m]))
  const fresh = items.filter((m) => !known.has(pathKey(m.path))).map((m) => (binId ? { ...m, binId } : m))
  const again = new Set(items.map((m) => known.get(pathKey(m.path))?.id).filter(Boolean))
  const moved = binId ? s.project.media.map((m) => (again.has(m.id) && m.binId !== binId ? { ...m, binId } : m)) : s.project.media
  if (fresh.length || moved.some((m, i) => m !== s.project.media[i])) commit({ ...s.project, media: [...moved, ...fresh] })
  const byPath = new Map(fresh.map((m) => [pathKey(m.path), m]))
  return items.map((m) => known.get(pathKey(m.path)) || byPath.get(pathKey(m.path)) || m)
}

// ---- folders in the Media panel ----
function findBin(p: Project, ref: string): MediaBin | undefined {
  const bins = p.bins || []
  return bins.find((b) => b.id === ref) || bins.find((b) => b.name.toLowerCase() === String(ref).trim().toLowerCase())
}
function freeBinName(p: Project, want?: string): string {
  const taken = new Set((p.bins || []).map((b) => b.name.toLowerCase()))
  const base = (want || '').trim()
  if (base && !taken.has(base.toLowerCase())) return base
  for (let i = base ? 2 : 1; ; i++) {
    const name = base ? `${base} ${i}` : `Folder ${i}`
    if (!taken.has(name.toLowerCase())) return name
  }
}
// Make a folder (optionally with media already in it). Returns its id.
export function addBin(a: { name?: string; mediaIds?: string[] } = {}): string {
  const p = getState().project
  const bin: MediaBin = { id: newId('b'), name: freeBinName(p, a.name) }
  const ids = new Set(a.mediaIds || [])
  commit({ ...p, bins: [...(p.bins || []), bin], media: ids.size ? p.media.map((m) => (ids.has(m.id) ? { ...m, binId: bin.id } : m)) : p.media })
  return bin.id
}
export function renameBin(a: { bin: string; name: string }): void {
  const p = getState().project
  const bin = findBin(p, a.bin)
  const name = a.name.trim()
  if (!bin) throw new Error(`No folder "${a.bin}".`)
  if (!name || name === bin.name) return
  commit({ ...p, bins: (p.bins || []).map((b) => (b.id === bin.id ? { ...b, name: freeBinName({ ...p, bins: (p.bins || []).filter((x) => x.id !== bin.id) }, name) } : b)) })
}
// Remove a folder. Its media stays in the project, at the top level.
export function deleteBin(a: { bin: string }): void {
  const p = getState().project
  const bin = findBin(p, a.bin)
  if (!bin) throw new Error(`No folder "${a.bin}".`)
  commit({
    ...p,
    bins: (p.bins || []).filter((b) => b.id !== bin.id),
    media: p.media.map((m) => {
      if (m.binId !== bin.id) return m
      const { binId: _binId, ...rest } = m
      return rest
    })
  })
}
// Move media into a folder (by id or name), or out to the top level with bin: null.
export function moveToBin(a: { mediaIds: string[]; bin: string | null }): void {
  const p = getState().project
  const bin = a.bin == null ? null : findBin(p, a.bin)
  if (a.bin != null && !bin) throw new Error(`No folder "${a.bin}". Folders: ${(p.bins || []).map((b) => b.name).join(', ') || 'none yet'}`)
  const ids = new Set(a.mediaIds)
  const media = p.media.map((m) => {
    if (!ids.has(m.id) || (m.binId || null) === (bin?.id || null)) return m
    const { binId: _binId, ...rest } = m
    return bin ? { ...rest, binId: bin.id } : rest
  })
  if (media.some((m, i) => m !== p.media[i])) commit({ ...p, media })
}
// Files and folders dropped on the Media panel. A dropped folder becomes a folder here with the
// media found inside it; loose files go into `binId` (or the top level).
export async function importDropped(paths: string[], binId?: string): Promise<MediaItem[]> {
  // a LUT file (.cube) is not media: it goes into the library of looks (Clip tab, Color, LUT file)
  const cubes = paths.filter((p) => /\.cube$/i.test(p))
  if (cubes.length) {
    let added = 0
    let problem = ''
    for (const c of cubes) {
      try {
        added += (await window.api.addLut(c)).length
      } catch (e) {
        problem = String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      }
    }
    if (added) await loadLuts()
    status(problem || `${added} LUT file${added === 1 ? '' : 's'} added. To use one: select a clip, open the LUTs tab, and click it there.`)
    paths = paths.filter((p) => !cubes.includes(p))
    if (!paths.length) return []
  }
  const { files, folders } = await window.api.expandDropped(paths)
  const out: MediaItem[] = []
  if (files.length) out.push(...addMedia(await window.api.probe(files), binId))
  for (const f of folders) {
    const probed = await window.api.probe(f.files)
    if (!probed.length) continue
    const id = findBin(getState().project, f.name)?.id || addBin({ name: f.name })
    out.push(...addMedia(probed, id))
  }
  if (folders.length) status(`Imported ${out.length} file${out.length === 1 ? '' : 's'}, ${folders.length} folder${folders.length === 1 ? '' : 's'} made`)
  return out
}

// Put a whole media item (a file, or a sequence's stand-in) on the timeline.
// Only a track that was POINTED AT gives way to it: `pointed` says which of the two that is. Left
// out, it is worked out from the tracks that were named: both named = both replace what is there,
// one named = that one, none named = nothing is replaced (the clip lands where there is room,
// V1 / A1 first). See placeMedia in ops.ts for where the other half goes.
export function place(mediaId: string, time: number, videoTrackId?: string, audioTrackId?: string, pointed?: Pointed): string[] {
  const s = getState()
  const m = s.project.media.find((x) => x.id === mediaId)
  if (!m) return []
  if (m.sequenceId) {
    const why = nestProblem(s.project, m.sequenceId)
    if (why) throw new Error(why)
  }
  const how: Pointed = pointed || (videoTrackId && audioTrackId ? 'both' : videoTrackId ? 'video' : audioTrackId ? 'audio' : 'none')
  const { project, ids, replaced, moved } = placeMedia(s.project, m, time, videoTrackId || 'V1', audioTrackId || 'A1', how)
  commit(project)
  setState({ selection: ids })
  // say what happened when it was more than "it is there now"
  const said: string[] = []
  if (replaced.length) said.push(`It took the place of what was there on ${replaced.join(' and ')} (Ctrl+Z brings it back).`)
  const other = moved.filter((x) => !x.made)
  for (const x of moved.filter((x) => x.made)) said.push(`Its ${x.kind === 'audio' ? 'sound' : 'picture'} went on a new track, ${x.to}: there was no free room for it.`)
  if (how === 'none' && other.length) said.push(`It went on ${other.map((x) => x.to).join(' and ')}, so that nothing already there is replaced.`)
  else for (const x of other) said.push(`Its ${x.kind === 'audio' ? 'sound' : 'picture'} went on ${x.to}, so that nothing on ${x.from} is replaced.`)
  if (said.length) status(said.join(' '))
  return ids
}

// ---------------- copy and paste ----------------
// The clipboard lives as long as the editor is open, so clips can be pasted into another project.
let clipboard: ClipboardData | null = null
export const hasClipboard = () => !!clipboard
export function copyClips(a: { ids?: string[] } = {}): { clips: number } {
  const s = getState()
  const ids = a.ids?.length ? withLinks(s.project, a.ids) : s.selection
  const data = copyOf(s.project, ids)
  if (!data) throw new Error('Nothing to copy: select a clip first.')
  clipboard = data
  status(`Copied ${data.clips.length} clip${data.clips.length === 1 ? '' : 's'}`)
  return { clips: data.clips.length }
}
export function cutClips(a: { ids?: string[] } = {}): { clips: number } {
  const r = copyClips(a)
  const s = getState()
  const ids = a.ids?.length ? a.ids : s.selection
  commit(deleteClips(s.project, ids, false))
  setState({ selection: [] })
  return r
}
// Paste what was copied, its earliest clip at `at` (default: the playhead), each clip on the track
// it came from. insert: true pushes everything after it later instead of replacing what is there.
export function pasteClipboard(a: { at?: number; insert?: boolean } = {}): { ids: string[]; start: number } {
  if (!clipboard) throw new Error('Nothing to paste: copy a clip first (Ctrl+C).')
  const s = getState()
  const at = a.at ?? getPlayhead().time
  const r = pasteClips(s.project, clipboard, at, a.insert ? 'insert' : 'overwrite')
  if (!r.ids.length) throw new Error('Nothing was pasted: the tracks it belongs on are locked.')
  // (a copied sequence-as-a-clip must not end up inside itself, or too many levels deep)
  const why = nestTrouble(r.project)
  if (why) throw new Error(why)
  commit(r.project)
  setState({ selection: r.ids })
  engine.pause()
  engine.seek(Math.max(...r.project.clips.filter((c) => r.ids.includes(c.id)).map((c) => c.start + c.duration)))
  return { ids: r.ids, start: Math.min(...r.project.clips.filter((c) => r.ids.includes(c.id)).map((c) => c.start)) }
}
// Turn clips off or back on (ids, or the selection). Left out, `on` flips them.
// A clip that is off stays on the timeline but is not shown, not heard and not exported.
export function setClipsEnabled(a: { ids?: string[]; on?: boolean } = {}): { clips: number; on: boolean } {
  const s = getState()
  const ids = targetClips(a.ids)
  if (!ids.length) throw new Error('No clip: pass ids, or select a clip first.')
  const anyOn = s.project.clips.some((c) => ids.includes(c.id) && !c.off)
  const on = a.on ?? !anyOn
  commit(withClipsOff(s.project, ids, !on))
  return { clips: ids.length, on }
}
// What a clip is called on the timeline ('' = back to its file's name). Linked picture and sound get the same name.
export function renameClip(a: { id?: string; name: string }): { clips: number } {
  const s = getState()
  const ids = targetClips(a.id ? [a.id] : undefined)
  if (!ids.length) throw new Error('No clip: pass id, or select a clip first.')
  commit(withClipName(s.project, ids, String(a.name ?? '')))
  return { clips: ids.length }
}
// A new empty track ("video" goes on top, "audio" at the bottom), or take one away.
export function newTrack(a: { kind: 'video' | 'audio' }): { track: string } {
  if (a?.kind !== 'video' && a?.kind !== 'audio') throw new Error('kind is "video" or "audio".')
  const r = addTrack(getState().project, a.kind)
  commit(r.project)
  return { track: r.id }
}
export function deleteTrack(a: { track: string; withClips?: boolean }): { removed: string } {
  const s = getState()
  const t = s.project.tracks.find((x) => x.id === a.track || x.name.toLowerCase() === String(a.track).toLowerCase())
  if (!t) throw new Error(`No track called "${a.track}". There are: ${s.project.tracks.map((x) => x.name).join(', ')}`)
  const next = removeTrack(s.project, t.id, !!a.withClips)
  commit(next)
  // Insert and Overwrite cannot keep aiming at a track that is gone
  const first = (kind: 'video' | 'audio') => next.tracks.find((x) => x.kind === kind)!.id
  const tg = getState().targets
  setState({ targets: { video: next.tracks.some((x) => x.id === tg.video) ? tg.video : first('video'), audio: next.tracks.some((x) => x.id === tg.audio) ? tg.audio : first('audio') }, selection: getState().selection.filter((id) => next.clips.some((c) => c.id === id)) })
  return { removed: t.name }
}
export function setSnap(on?: boolean): boolean {
  const next = on ?? !getState().snap
  setState({ snap: next, status: `Snapping ${next ? 'on' : 'off'}` })
  return next
}

// ---------------- keyboard shortcuts ----------------
export async function loadKeys(): Promise<void> {
  setState({ keys: tidy(await window.api.getKeys()) })
}
async function saveKeys(keys: KeyOverrides): Promise<void> {
  setState({ keys })
  await window.api.setKeys(keys)
}
// Every shortcut: [{command, group, what, keys, changed}].
export const listShortcuts = () => {
  const k = getState().keys
  return COMMANDS.map((c) => ({ command: c.id, group: c.group, what: c.label, keys: keysFor(c.id, k), changed: !!k[c.id] }))
}
// Give a command its keys ("S", "Ctrl+K", "Shift+ArrowLeft" ...; [] = no key). A key that another
// command had is taken from it: the result says which. Kept with the editor, for every project.
export async function setShortcut(a: { command: string; keys: string[] | string }): Promise<{ command: string; keys: string[]; takenFrom: string[] }> {
  const cmd = findCommand(a.command) || COMMANDS.find((c) => c.label.toLowerCase() === String(a.command).toLowerCase())
  if (!cmd) throw new Error(`No command called "${a.command}". See listShortcuts for the names.`)
  const want = (Array.isArray(a.keys) ? a.keys : [a.keys]).filter((x) => x !== '' && x != null)
  if (want.length > MAX_KEYS) throw new Error(`A command can have at most ${MAX_KEYS} keys.`)
  const clean = want.map((k) => {
    const c = cleanCombo(k)
    if (!c) throw new Error(`"${k}" is not a key. Write it like "S", "Ctrl+K" or "Shift+ArrowLeft".`)
    if (RESERVED[c]) throw new Error(`${c} cannot be used: ${RESERVED[c]}.`)
    return c
  })
  let next: KeyOverrides = { ...getState().keys, [cmd.id]: [] }
  const takenFrom: string[] = []
  clean.forEach((combo, i) => {
    const r = withKeyFor(next, cmd.id, i, combo)
    next = r.overrides
    if (r.takenFrom) takenFrom.push(r.takenFrom.id)
  })
  if (!clean.length) next = tidy({ ...next, [cmd.id]: [] })
  await saveKeys(next)
  return { command: cmd.id, keys: keysFor(cmd.id, next), takenFrom }
}
// Put one command (or, with no command, every one) back to its normal keys. preset: a ready-made set ("default", "premiere").
export async function resetShortcuts(a: { command?: string; preset?: string } = {}): Promise<{ changed: number }> {
  if (a.command) {
    const cmd = findCommand(a.command)
    if (!cmd) throw new Error(`No command called "${a.command}".`)
    let next: KeyOverrides = { ...getState().keys }
    delete next[cmd.id]
    // its normal keys come back to it, away from whoever has them now
    cmd.keys.forEach((combo, i) => (next = withKeyFor(next, cmd.id, i, combo).overrides))
    await saveKeys(tidy(next))
    return { changed: Object.keys(getState().keys).length }
  }
  const preset = KEY_PRESETS.find((p) => p.id === (a.preset || 'default'))
  if (!preset) throw new Error(`No set called "${a.preset}". There are: ${KEY_PRESETS.map((p) => p.id).join(', ')}`)
  let next: KeyOverrides = {}
  for (const [id, keys] of Object.entries(preset.overrides)) {
    next = { ...next, [id]: [] }
    keys.forEach((combo, i) => (next = withKeyFor(next, id, i, combo).overrides))
  }
  await saveKeys(tidy(next))
  return { changed: Object.keys(getState().keys).length }
}

// ---------------- source monitor ----------------
const findMedia = (ref?: string): MediaItem | undefined => {
  const p = getState().project
  const id = ref || getState().source || ''
  return p.media.find((m) => m.id === id) || p.media.find((m) => m.name.toLowerCase() === String(id).toLowerCase())
}
// Open a media file in the source monitor (null closes it). The file is looked at by itself there:
// play it, mark the part you want with In and Out, then Insert or Overwrite puts that part on the timeline.
export function openSource(mediaId: string | null): { mediaId: string | null } {
  if (mediaId === null || mediaId === '') {
    sourcePlayer.pause()
    setState({ source: null, activeMonitor: 'program' })
    return { mediaId: null }
  }
  const m = findMedia(mediaId)
  if (!m) throw new Error(`No media called "${mediaId}".`)
  engine.pause()
  setState({ source: m.id, activeMonitor: 'source' })
  return { mediaId: m.id }
}
// In / Out of a media file (seconds of the file; null clears one). Out is where the piece ENDS.
export function setSourceMarks(a: { mediaId?: string; in?: number | null; out?: number | null }): { mediaId: string; in: number | null; out: number | null } {
  const m = findMedia(a.mediaId)
  if (!m) throw new Error('No media file: open one in the source monitor, or pass mediaId.')
  const p = getState().project
  const max = m.kind === 'image' ? 3600 : m.duration
  let markIn = a.in === undefined ? m.markIn : a.in === null ? undefined : Math.max(0, Math.min(max, Number(a.in)))
  let markOut = a.out === undefined ? m.markOut : a.out === null ? undefined : Math.max(0, Math.min(max, Number(a.out)))
  if (markIn !== undefined && markOut !== undefined && markOut <= markIn) {
    // marking In after the Out (or Out before the In) drops the other one, as on the timeline
    if (a.in !== undefined && a.out === undefined) markOut = undefined
    else if (a.out !== undefined && a.in === undefined) markIn = undefined
    else throw new Error('The Out point must be after the In point.')
  }
  const next: MediaItem = { ...m }
  if (markIn === undefined) delete next.markIn
  else next.markIn = Math.round(markIn * 1000) / 1000
  if (markOut === undefined) delete next.markOut
  else next.markOut = Math.round(markOut * 1000) / 1000
  if (next.markIn !== m.markIn || next.markOut !== m.markOut) commit({ ...p, media: p.media.map((x) => (x.id === m.id ? next : x)) })
  return { mediaId: m.id, in: next.markIn ?? null, out: next.markOut ?? null }
}
// Put a piece of a media file on the timeline. mode "insert" pushes everything after it later;
// "overwrite" replaces what is there. Left out: the file open in the source monitor, its marked
// In / Out (or the whole file), the playhead, and the target tracks. video / audio: a track name,
// or null to leave the picture or the sound out. The playhead ends up after the new piece.
export function insertFromSource(a: { mediaId?: string; in?: number; out?: number; at?: number; mode?: 'insert' | 'overwrite'; video?: string | null; audio?: string | null; stay?: boolean } = {}): { ids: string[]; start: number; duration: number; mode: string } {
  const s = getState()
  const m = findMedia(a.mediaId)
  if (!m) throw new Error('No media file: open one in the source monitor (double-click it in Media), or pass mediaId.')
  if (s.offline.includes(m.id)) throw new Error(`"${m.name}" is offline. Relink it first.`)
  if (m.sequenceId) {
    const why = nestProblem(s.project, m.sequenceId)
    if (why) throw new Error(why)
  }
  const track = (ref: string | null | undefined, kind: 'video' | 'audio', dflt: string) => {
    if (ref === null) return null
    if (ref === undefined) return dflt
    const t = s.project.tracks.find((x) => x.kind === kind && (x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase()))
    if (!t) throw new Error(`No ${kind} track called "${ref}".`)
    return t.id
  }
  const mode = a.mode === 'overwrite' ? 'overwrite' : 'insert'
  const from = a.in ?? m.markIn ?? 0
  const to = a.out ?? m.markOut ?? (m.kind === 'image' ? from + 5 : m.duration)
  if (!(to > from)) throw new Error('The Out point must be after the In point.')
  const at = a.at ?? getPlayhead().time
  const r = placePiece(s.project, m, { in: from, out: to, at, mode, video: track(a.video, 'video', s.targets.video), audio: track(a.audio, 'audio', s.targets.audio) })
  if (!r.ids.length) throw new Error('Nothing was placed: the target tracks are locked, or the file has no picture or sound for them.')
  commit(r.project)
  const start = r.project.clips.find((c) => c.id === r.ids[0])!.start
  setState({ selection: r.ids, activeMonitor: 'program' })
  if (!a.stay) {
    engine.pause()
    engine.seek(start + r.duration)
  }
  return { ids: r.ids, start, duration: r.duration, mode }
}
// Which tracks Insert and Overwrite use.
export function setTargets(a: { video?: string; audio?: string }): { video: string; audio: string } {
  const s = getState()
  const find = (ref: string, kind: 'video' | 'audio') => {
    const t = s.project.tracks.find((x) => x.kind === kind && (x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase()))
    if (!t) throw new Error(`No ${kind} track called "${ref}".`)
    return t.id
  }
  const targets = { video: a.video ? find(a.video, 'video') : s.targets.video, audio: a.audio ? find(a.audio, 'audio') : s.targets.audio }
  setState({ targets })
  return targets
}

// ---------------- trim tools ----------------
const needBy = (by: unknown, what: string): number => {
  const n = Number(by)
  if (!Number.isFinite(n)) throw new Error(`${what} needs "by": how many seconds.`)
  return n
}
const needClip = (id?: string): Clip => {
  const s = getState()
  const c = s.project.clips.find((x) => x.id === (id || s.selection[0]))
  if (!c) throw new Error(id ? `No clip with id "${id}".` : 'No clip: pass id, or select a clip first.')
  return c
}
function report(before: Project, id: string): { id: string; start: number; in: number; duration: number; changed: boolean } {
  const p = getState().project
  const c = p.clips.find((x) => x.id === id)!
  return { id, start: c.start, in: c.in, duration: c.duration, changed: p !== before }
}
// Ripple trim: edge "start" or "end"; by seconds as in trimClip (at the end, positive = longer; at the
// start, positive = shorter). Everything after the clip moves along, so no gap opens.
export function rippleTrimClip(a: { id?: string; edge: 'start' | 'end'; by: number; solo?: boolean }) {
  const c = needClip(a.id)
  const before = getState().project
  const next = rippleTrim(before, c.id, a.edge === 'start' ? 'left' : 'right', needBy(a.by, 'rippleTrim'), !!a.solo)
  if (next !== before) commit(next)
  return report(before, c.id)
}
// Roll the cut at one edge of a clip by seconds (positive = later). The clip touching that edge
// gives or takes the same amount; nothing else moves.
export function rollCut(a: { id?: string; edge: 'start' | 'end'; by: number; solo?: boolean }) {
  const c = needClip(a.id)
  const before = getState().project
  const next = rollEdit(before, c.id, a.edge === 'start' ? 'left' : 'right', needBy(a.by, 'rollEdit'), !!a.solo)
  if (next !== before) commit(next)
  return report(before, c.id)
}
// Slip: the clip shows footage from `by` seconds later (negative = earlier), staying where it is.
export function slip(a: { id?: string; by: number; solo?: boolean }) {
  const c = needClip(a.id)
  const before = getState().project
  const next = slipClip(before, c.id, needBy(a.by, 'slipClip'), !!a.solo)
  if (next !== before) commit(next)
  return report(before, c.id)
}
// Slide: the clip moves `by` seconds between its neighbours, which stretch and shrink to fit.
export function slide(a: { id?: string; by: number; solo?: boolean }) {
  const c = needClip(a.id)
  const before = getState().project
  const next = slideClip(before, c.id, needBy(a.by, 'slideClip'), !!a.solo)
  if (next !== before) commit(next)
  return report(before, c.id)
}
// Q and W in Premiere: remove everything from the cut before the playhead up to the playhead
// ("before"), or from the playhead to the next cut ("after"), and close the gap.
export function rippleToPlayhead(side: 'before' | 'after'): { removed: number } {
  const p = getState().project
  const fps = p.settings.fps
  const t = Math.round(getPlayhead().time * fps) / fps
  const pts = editPoints(p)
  const other = side === 'before' ? [...pts].reverse().find((x) => x < t - 1e-4) : pts.find((x) => x > t + 1e-4)
  if (other === undefined) return { removed: 0 }
  const r = cutRanges(p, [side === 'before' ? { start: other, end: t } : { start: t, end: other }])
  if (!r.removed) return { removed: 0 }
  commit(r.project)
  engine.seek(side === 'before' ? other : t)
  return { removed: r.removed }
}
// Cut one clip (and the clips linked to it) at a time on the timeline.
export function razorAt(a: { id: string; time: number }): { clips: number } {
  const p = getState().project
  const fps = p.settings.fps
  const next = splitAt(p, Math.round(a.time * fps) / fps, [a.id])
  if (next.clips.length === p.clips.length) return { clips: 0 }
  commit(next)
  return { clips: next.clips.length - p.clips.length }
}
// "Cut at scene changes": find the cuts INSIDE a video clip (a film that came as one file, or was generated
// whole) and cut the clip there, its own sound with it, so every shot is a clip of its own. Nothing moves
// and what plays stays the same. The given clips, else the selected ones; one undo step for all of them.
// sensitivity: low | medium (default) | high (shared/scenes.ts says what each finds).
export async function cutAtScenes(a: { id?: string; ids?: string[]; sensitivity?: SceneLevel | string; gap?: number } = {}): Promise<{ clips: number; pieces: number; cuts: number[]; text: string }> {
  const level = sceneLevel(a.sensitivity)
  const gap = Number.isFinite(Number(a.gap)) && Number(a.gap) > 0 ? Math.min(10, Number(a.gap)) : SCENE_GAP
  const start = getState()
  const asked = a.ids?.length ? a.ids : a.id ? [a.id] : start.selection
  if (!asked.length) throw new Error('Select the clip to cut first (a video clip that holds several shots).')
  const videoTrack = (p: Project, c: Clip) => p.tracks.find((t) => t.id === c.trackId)?.kind === 'video'
  const fits = (p: Project, c: Clip) => {
    const m = p.media.find((x) => x.id === c.mediaId)
    return !isDrawn(c) && videoTrack(p, c) && m?.kind === 'video' && !m.sequenceId && !c.freeze
  }
  const group = new Set(withLinks(start.project, asked))
  const wanted = start.project.clips.filter((c) => group.has(c.id) && fits(start.project, c))
  if (!wanted.length) throw new Error('That is not a video clip from a file. Scene changes are looked for in the picture of a video file (not in a picture, a title, a 3D shot, a freeze frame or a sequence).')
  const backwards = wanted.filter((c) => c.reverse)
  const todo = wanted.filter((c) => !c.reverse)
  if (!todo.length) throw new Error('A clip that plays backwards is not cut this way. Switch "Play backwards" off, cut it, and switch it on again for the pieces.')
  const nameOf = (p: Project, c: Clip) => c.name || p.media.find((x) => x.id === c.mediaId)?.name || 'the clip'
  status(`Looking for the cuts in ${todo.length === 1 ? `"${nameOf(start.project, todo[0])}"` : `${todo.length} clips`}…`)
  const found = new Map<string, number[]>() // clip id -> the cuts in its file, seconds into the file
  try {
    for (const c of todo) {
      const m = start.project.media.find((x) => x.id === c.mediaId)!
      const frames = await window.api.sceneChanges(m.path, c.in, sourceOffset(c, c.duration))
      found.set(c.id, findCuts(frames as [number, number][], level, gap))
    }
  } catch (e) {
    status('')
    throw e
  }
  // (the looking took a moment: cut the clips as they are NOW, and leave alone what was changed or removed meanwhile)
  let p = getState().project
  const fps = p.settings.fps
  const cuts: number[] = []
  let clips = 0
  for (const before of todo) {
    const c = p.clips.find((x) => x.id === before.id)
    if (!c || c.mediaId !== before.mediaId || c.reverse || !fits(p, c)) continue
    const times = cutTimesFor(c, found.get(before.id) || [], fps)
    if (!times.length) continue
    // (from the last cut to the first: the clip keeps its id for the piece that is still to be cut)
    for (const t of times.slice().reverse()) p = splitAt(p, t, [c.id])
    cuts.push(...times)
    clips++
  }
  cuts.sort((x, y) => x - y)
  const also = backwards.length ? ` ${backwards.length === 1 ? 'One clip plays' : `${backwards.length} clips play`} backwards and ${backwards.length === 1 ? 'was' : 'were'} left alone.` : ''
  if (!cuts.length) {
    const text = `No cut found in ${todo.length === 1 ? `"${nameOf(start.project, todo[0])}"` : `these ${todo.length} clips`}: ${todo.length === 1 ? 'it looks like one shot' : 'each looks like one shot'}. Nothing was changed.${level !== 'high' ? ' (A dissolve between two shots is not found; an AI or a command can look harder: sensitivity "high".)' : ''}${also}`
    status(text)
    return { clips: 0, pieces: 0, cuts: [], text }
  }
  commit(p)
  const pieces = cuts.length + clips
  const sec = (t: number) => `${t.toFixed(2)} s`
  const at = cuts.length <= 12 ? cuts.map(sec).join(', ') : `${cuts.slice(0, 12).map(sec).join(', ')} and ${cuts.length - 12} more`
  const text = `${clips === 1 ? `"${nameOf(start.project, todo.find((c) => found.get(c.id)?.length) || todo[0])}" is` : `${clips} clips are`} now ${pieces} pieces, one for each shot, cut at ${at}. Nothing moved; one undo puts ${clips === 1 ? 'it' : 'them'} back together.${also}`
  status(text)
  return { clips, pieces, cuts: cuts.map((t) => Math.round(t * 10000) / 10000), text }
}
// (the right-click item: the same, with what went wrong said in the status line)
export function cutScenes(): void {
  cutAtScenes({}).catch((e) => status(String(e?.message || e)))
}
export function setTool(tool: Tool): Tool {
  if (!TOOLS.some((t) => t.id === tool)) throw new Error(`No tool called "${tool}". There are: ${TOOLS.map((t) => t.id).join(', ')}`)
  setState({ tool })
  return tool
}

// ---------------- markers ----------------
// A marker at a time (default: the playhead). On a marker that is already there, it changes its name or color.
// A marker at `time` (default: the playhead). With `end` (or `duration`) it covers a SECTION from
// time to end. note: notes about it (shown when the marker is opened in the editor).
export function addMarker(a: { time?: number; end?: number; duration?: number; name?: string; color?: string; note?: string } = {}): { id: string; time: number; end?: number } {
  const p = getState().project
  const patch: { name?: string; color?: string; end?: number; note?: string } = {}
  const fps0 = p.settings.fps
  const t0 = Math.round(Math.max(0, a.time ?? getPlayhead().time) * fps0) / fps0
  const until = a.end !== undefined ? Number(a.end) : a.duration !== undefined ? t0 + Number(a.duration) : undefined
  if (until !== undefined) {
    if (!Number.isFinite(until) || until <= t0 + 0.5 / fps0) throw new Error('A section marker must end after it starts: give "end" (seconds on the timeline) or "duration".')
    patch.end = Math.round(until * fps0) / fps0
  }
  if (a.note !== undefined && a.note !== '') patch.note = String(a.note).slice(0, 4000)
  if (a.name !== undefined) patch.name = String(a.name).slice(0, 80)
  if (a.color !== undefined) patch.color = a.color
  const r = withMarker(p, a.time ?? getPlayhead().time, patch)
  commit(r.project)
  const made = r.project.markers!.find((m) => m.id === r.id)!
  return { id: r.id, time: made.time, ...(made.end !== undefined ? { end: made.end } : {}) }
}
export function removeMarker(a: { id?: string; time?: number } = {}): { removed: number } {
  const p = getState().project
  const fps = p.settings.fps
  const t = a.time ?? getPlayhead().time
  const hit = (p.markers || []).find((m) => (a.id ? m.id === a.id : Math.abs(m.time - t) < 0.5 / fps))
  if (!hit) return { removed: 0 }
  commit(withoutMarker(p, hit.id))
  return { removed: 1 }
}
// Change a marker. end: where its section ends (null = back to a point). note: its notes ('' clears them).
// Moving it (time) keeps the section's length.
export function updateMarker(a: { id: string; name?: string; color?: string; time?: number; end?: number | null; note?: string }): void {
  const p = getState().project
  const fps = p.settings.fps
  const markers = (p.markers || []).map((m) => {
    if (m.id !== a.id) return m
    const next = { ...m }
    if (a.name !== undefined) {
      if (a.name) next.name = a.name.slice(0, 80)
      else delete next.name
    }
    if (a.color !== undefined) next.color = a.color
    if (a.note !== undefined) {
      if (a.note) next.note = String(a.note).slice(0, 4000)
      else delete next.note
    }
    if (a.time !== undefined) {
      const t = Math.round(Math.max(0, a.time) * fps) / fps
      if (next.end !== undefined) next.end = Math.round((t + (next.end - next.time)) * fps) / fps
      next.time = t
    }
    if (a.end !== undefined) {
      if (a.end === null || !(Number(a.end) > next.time + 0.5 / fps)) delete next.end
      else next.end = Math.round(Number(a.end) * fps) / fps
    }
    return next
  })
  commit({ ...p, markers: markers.sort((x, y) => x.time - y.time) })
}
export const listMarkers = () =>
  (getState().project.markers || []).map((m) => ({ id: m.id, time: m.time, ...(m.end !== undefined ? { end: m.end, duration: Math.round((m.end - m.time) * 1000) / 1000 } : {}), name: m.name || '', color: m.color || MARKER_COLORS[0], note: m.note || '' }))
export function goToMarker(dir: 1 | -1): void {
  const t = getPlayhead().time
  const ms = (getState().project.markers || []).map((m) => m.time)
  const next = dir > 0 ? ms.find((x) => x > t + 1e-4) : [...ms].reverse().find((x) => x < t - 1e-4)
  if (next !== undefined) {
    engine.pause()
    engine.seek(next)
  }
}
// J / K / L: play backwards, stop, play forwards (again = faster), in whichever monitor is active.
export function shuttle(dir: -1 | 0 | 1): void {
  if (getState().activeMonitor === 'source' && getState().source) sourcePlayer.shuttle(dir)
  else engine.shuttle(dir)
}

// where the clips just placed end, so the next one lands right after
export function placeEnd(ids: string[], fallback: number): number {
  const clips = getState().project.clips.filter((c) => ids.includes(c.id))
  return clips.length ? Math.max(...clips.map((c) => c.start + c.duration)) : fallback
}

export async function importPaths(paths: string[], placeAt?: number, bin?: string): Promise<MediaItem[]> {
  const probed = await window.api.probe(paths)
  let binId: string | undefined
  if (bin && probed.length) binId = findBin(getState().project, bin)?.id || addBin({ name: bin })
  const items = addMedia(probed, binId)
  if (placeAt !== undefined) {
    let t = placeAt
    for (const m of items) t = placeEnd(place(m.id, t), t)
  }
  return items
}

// An effect that was made OUTSIDE the editor (rendered by an AI in code, or bought as a file) laid
// over the picture as a clip of its own: the file is brought in (into the Media folder "Effects"
// unless `bin` says otherwise), goes on a free video track above everything that shows during
// its stretch, and gets its blend mode and name. One undo step. Nothing is ever replaced.
export async function addOverlay(a: { path?: string; mediaId?: string; time?: number; duration?: number; blend?: string; name?: string; track?: string; sound?: boolean; bin?: string | null }): Promise<{ ids: string[]; mediaId: string; track: string; newTrack: boolean; start: number; duration: number; blend: BlendMode; text: string }> {
  if (!a?.path && !a?.mediaId) throw new Error('addOverlay needs the effect\'s file: path (a video or picture file), or mediaId of one already in the project.')
  const blend = a.blend ? findBlend(a.blend) : null
  if (a.blend && !blend) throw new Error(`No blend mode called "${a.blend}". There are: ${BLEND_MODES.map((b) => b.name).join(', ')}`)
  let p = getState().project
  let m: MediaItem | undefined
  if (a.mediaId) {
    m = p.media.find((x) => x.id === a.mediaId)
    if (!m) throw new Error(`No media "${a.mediaId}" in this project.`)
  } else {
    m = p.media.find((x) => pathKey(x.path) === pathKey(a.path!))
    if (!m) {
      const probed = await window.api.probe([a.path!])
      if (!probed.length) throw new Error(`"${a.path}" is not a video or picture file the editor can read (or it is not there).`)
      p = getState().project // (the look at the file took a moment)
      m = probed[0]
      const want = a.bin === null ? '' : (a.bin || 'Effects').trim()
      let bins = p.bins || []
      if (want) {
        let bin = findBin(p, want)
        if (!bin) {
          bin = { id: newId('b'), name: want }
          bins = [...bins, bin]
        }
        m = { ...m, binId: bin.id }
      }
      p = { ...p, bins, media: [...p.media, m] }
    }
  }
  if (m.sequenceId) throw new Error('That is a sequence: put it in with nestSequence.')
  let track: string | undefined
  if (a.track) {
    const t = p.tracks.find((x) => x.kind === 'video' && (x.id === a.track || x.name.toLowerCase() === String(a.track).toLowerCase()))
    if (!t) throw new Error(`No video track called "${a.track}".`)
    track = t.id
  }
  const r = placeOverlay(p, m, a.time ?? getPlayhead().time, { duration: a.duration, blend: blend?.id, name: a.name, track, sound: a.sound })
  commit(r.project)
  setState({ selection: r.ids })
  const c = r.project.clips.find((x) => x.id === r.ids[0])!
  const mode: BlendMode = c.blend || 'normal'
  const text =
    `"${c.name || m.name}" is on ${r.track}${r.made ? ' (a new track)' : ''} from ${c.start.toFixed(2)} to ${clipEnd(c).toFixed(2)} s, over the picture` +
    (mode !== 'normal' ? `, blend mode ${findBlend(mode)?.name || mode}.` : '.') +
    (m.hasAudio && !a.sound ? ' Its sound was left out (sound: true brings it along).' : '')
  status(text)
  return { ids: r.ids, mediaId: m.id, track: r.track, newTrack: r.made, start: c.start, duration: c.duration, blend: mode, text }
}

// The project is named after its file, so a packaged folder gets a sensible name.
async function saveProjectFile(file: string | null, saveAs: boolean): Promise<string | null> {
  const s = getState()
  let project = s.project
  if (file) {
    const name = file.split(/[\\/]/).pop()!.replace(/\.vedit$/i, '')
    if (project.name !== name) project = { ...project, name }
  }
  const saved = await window.api.saveProject(project, file, saveAs)
  if (!saved) return null
  const name = saved.split(/[\\/]/).pop()!.replace(/\.vedit$/i, '')
  if (project.name !== name) {
    project = { ...project, name }
    await window.api.saveProject(project, saved)
  }
  // (the time is in the line so that a second save changes what it says)
  setState({ file: saved, dirty: false, project, externalPending: false, savedAt: Date.now(), saveShown: getState().saveShown + 1 })
  status(`Saved ${saved} at ${new Date().toLocaleTimeString()}`)
  return saved
}

export async function save(saveAs = false): Promise<boolean> {
  return !!(await saveProjectFile(getState().file, saveAs))
}

export async function open(file?: string): Promise<boolean> {
  if (getState().dirty && !confirm('Discard unsaved changes and open another project?')) return false
  const r = await window.api.openProject(file)
  if (!r) return false
  engine.pause()
  engine.seek(0)
  window.dispatchEvent(new Event('vedit-timeline-home')) // show the start of the timeline
  setState({ project: withSequenceMedia(r.project), file: r.file, dirty: false, past: [], future: [], selection: [], offline: r.missing, externalPending: false, proxyOfferHidden: false, programView: null, savedAt: 0 })
  void loadLuts() // (a packaged project brings its own LUT files along)
  status(r.missing.length ? `${r.missing.length} media file(s) are offline` : `Opened ${r.file}`)
  return true
}

// One line saying what an outside edit changed, for the activity panel.
function describeChange(a: Project, b: Project): string {
  const before = new Map(a.clips.map((c) => [c.id, c]))
  const after = new Map(b.clips.map((c) => [c.id, c]))
  let added = 0
  let removed = 0
  let changed = 0
  for (const [id, c] of after) {
    const o = before.get(id)
    if (!o) added++
    else if (JSON.stringify(o) !== JSON.stringify(c)) changed++
  }
  for (const id of before.keys()) if (!after.has(id)) removed++
  const parts: string[] = []
  const n = (k: number, word: string) => `${k} clip${k === 1 ? '' : 's'} ${word}`
  if (added) parts.push(n(added, 'added'))
  if (removed) parts.push(n(removed, 'removed'))
  if (changed) parts.push(n(changed, 'changed'))
  if (a.media.length !== b.media.length) parts.push('media list changed')
  if (JSON.stringify(a.settings) !== JSON.stringify(b.settings)) parts.push('sequence settings changed')
  if ((a.inPoint ?? null) !== (b.inPoint ?? null) || (a.outPoint ?? null) !== (b.outPoint ?? null)) parts.push('In/Out range changed')
  if (JSON.stringify(a.notes || []) !== JSON.stringify(b.notes || [])) parts.push('notes changed')
  if (JSON.stringify(a.markers || []) !== JSON.stringify(b.markers || [])) parts.push('markers changed')
  if (JSON.stringify(a.tracks) !== JSON.stringify(b.tracks)) parts.push('tracks or the mixer changed')
  if (JSON.stringify(a.captions || null) !== JSON.stringify(b.captions || null) || JSON.stringify(a.transcripts || {}) !== JSON.stringify(b.transcripts || {})) parts.push('captions changed')
  if (JSON.stringify(a.sequences || []) !== JSON.stringify(b.sequences || [])) parts.push('other sequences changed')
  return parts.join(', ') || 'no visible change'
}

export async function reloadFromDisk(): Promise<void> {
  const s = getState()
  if (!s.file) return
  const r = await window.api.reloadProject(s.file)
  const what = describeChange(s.project, r.project)
  commit(r.project) // undo-able, so an AI edit can be undone
  setState({ dirty: false, offline: r.missing, externalPending: false })
  status('Loaded changes made outside the app')
  logActivity('change', `The project file was edited outside the app: ${what}. Ctrl+Z undoes it.`)
}

// Bring back unsaved work found at start-up (the app did not close normally last time).
export async function restoreRecovery(): Promise<void> {
  const r = getState().recovery
  if (!r) return
  engine.pause()
  engine.seek(0)
  setState({ recovery: null, project: r.project, file: r.file, dirty: true, past: [], future: [], selection: [], offline: await checkOffline(r.project) })
  status('Restored your unsaved work')
}
export function discardRecovery(): void {
  setState({ recovery: null })
  window.api.clearRecovery()
}

// ---- The start screen (components/StartScreen.tsx) ----
// What it lists (the projects opened lately, the version, whether it comes up at the start).
export async function loadStart(): Promise<StartInfo> {
  const info = await window.api.getStart()
  setState({ start: info })
  return info
}
// on: false takes the start screen away; otherwise it is put over the editor (nothing in the
// project changes either way). Returns what it lists.
export async function showStart(a: { on?: boolean } = {}): Promise<{ shown: boolean; showsAtStart: boolean; recent: { name: string; file: string; missing: boolean }[] }> {
  const info = await loadStart()
  setState({ startScreen: a.on !== false })
  return { shown: a.on !== false, showsAtStart: info.atStart, recent: info.recent.map((r) => ({ name: r.name, file: r.file, missing: !!r.missing })) }
}

// ---- Project files and Windows (main/filetype.ts): a double-click on a project starts the editor.
// It is a setting of this Windows user, not of a project, and no undo step. `text` says how
// things are in a sentence.
export async function getFileLink(): Promise<FileLink & { text: string }> {
  const link = await window.api.getFileLink()
  const s = getState().start
  if (s) setState({ start: { ...s, link } })
  return { ...link, text: fileLinkWords(link, PRODUCT) }
}
// on: true sets it up for this copy; false takes the editor's entry out of Windows again (and
// the start screen does not ask any more). Project files are never touched.
export async function setFileLink(a: { on?: boolean } = {}): Promise<FileLink & { text: string; done: boolean }> {
  const link = await window.api.setFileLink(a.on !== false)
  const s = getState().start
  if (s) setState({ start: { ...s, link } })
  const text = !link.done
    ? 'Windows did not take the change. Nothing else was changed.'
    : a.on !== false
      ? link.elsewhere
        ? fileLinkWords(link, PRODUCT)
        : `Done: a double-click on a project file now opens it in ${PRODUCT}.`
      : `Done: ${PRODUCT} is no longer what a double-click on a project file starts.`
  setState({ status: text })
  return { ...link, text }
}

export function newProject(): void {
  if (getState().dirty && !confirm('Discard unsaved changes?')) return
  window.dispatchEvent(new Event('vedit-timeline-home')) // show the start of the timeline
  engine.pause()
  engine.seek(0)
  // (a new project: the offer to make lighter copies of heavy footage may come up again)
  setState({ project: emptyProject(), file: null, dirty: false, past: [], future: [], selection: [], offline: [], proxyOfferHidden: false, programView: null, savedAt: 0 })
  // (the file that was open is not open any more: its own LUTs folder, if it had one, is no longer looked in)
  void window.api.projectClosed().then(() => (getState().luts?.some((l) => l.where === 'project') ? loadLuts() : undefined))
}

// Like Premiere's Add Edit: cuts the selected clips under the playhead; if no
// selected clip is under the playhead, cuts everything under it.
export function split(): void {
  const s = getState()
  const fps = s.project.settings.fps
  const t = Math.round(getPlayhead().time * fps) / fps
  const under = s.project.clips.filter((c) => s.selection.includes(c.id) && t > c.start && t < c.start + c.duration)
  commit(splitAt(s.project, t, under.map((c) => c.id)))
}

export function remove(ripple: boolean): void {
  const s = getState()
  if (!s.selection.length) return
  commit(deleteClips(s.project, s.selection, ripple))
  setState({ selection: [] })
}

export function select(ids: string[]): void {
  setState({ selection: withLinks(getState().project, ids) })
}

export function jumpEdit(dir: 1 | -1): void {
  const pts = editPoints(getState().project)
  const t = getPlayhead().time
  const next = dir > 0 ? pts.find((x) => x > t + 1e-4) : [...pts].reverse().find((x) => x < t - 1e-4)
  if (next !== undefined) engine.seek(next)
}

export function stepFrames(n: number): void {
  engine.pause()
  engine.seek(getPlayhead().time + n / getState().project.settings.fps)
}

export function setSettings(settings: ProjectSettings): void {
  const s = getState()
  // (the size and frame rate change; what else the sequence keeps there, its master volume, stays)
  commit({ ...s.project, settings: { ...s.project.settings, ...settings } })
}

export function relinkMedia(updates: { mediaId: string; path: string; size?: number }[]): void {
  const s = getState()
  const map = new Map(updates.map((u) => [u.mediaId, u]))
  const media = s.project.media.map((m) => {
    const u = map.get(m.id)
    return u ? { ...m, path: u.path, name: u.path.split(/[\\/]/).pop() || m.name, size: u.size ?? m.size } : m
  })
  commit({ ...s.project, media })
  setState({ offline: s.offline.filter((id) => !map.has(id)) })
  status(`Relinked ${updates.length} file(s)`)
}

export async function refreshOffline(): Promise<void> {
  setState({ offline: await checkOffline(getState().project) })
}

// ---- In/Out range ----
const snap = (t: number) => {
  const fps = getState().project.settings.fps
  return Math.round(t * fps) / fps
}

// Pass a number to set a point, null to clear it, or leave it out to keep it.
// outPoint is where the range ends (the frame at that time is not included).
export function setRange(r: { in?: number | null; out?: number | null }): void {
  const p = getState().project
  let inPoint = r.in === undefined ? (p.inPoint ?? null) : r.in === null ? null : snap(Math.max(0, Number(r.in)))
  let outPoint = r.out === undefined ? (p.outPoint ?? null) : r.out === null ? null : snap(Math.max(0, Number(r.out)))
  if (inPoint !== null && outPoint !== null && outPoint <= inPoint) {
    // Marking In after the Out (or Out before the In) drops the other point, as Premiere does.
    if (r.in !== undefined && r.out === undefined) outPoint = null
    else if (r.out !== undefined && r.in === undefined) inPoint = null
    else throw new Error('The Out point must be after the In point.')
  }
  if (inPoint === (p.inPoint ?? null) && outPoint === (p.outPoint ?? null)) return
  commit({ ...p, inPoint, outPoint })
}
export const markIn = () => setRange({ in: getPlayhead().time })
// Mark Out includes the frame under the playhead, so the range ends one frame later.
export const markOut = () => setRange({ out: getPlayhead().time + 1 / getState().project.settings.fps })
export const clearRange = () => setRange({ in: null, out: null })
// In and Out around clips, in one step (Premiere's "/"): the clips given, else the selected
// ones; with nothing selected, the clip under the playhead (on the targeted video track first,
// then the targeted sound track, then the topmost clip there is). In = where the earliest of
// them starts, Out = where the latest ends. One undo step, like every change of In / Out.
export function markSelection(a: { ids?: string[] } = {}): { in: number; out: number; clips: number } {
  const s = getState()
  const p = s.project
  const ids = a.ids?.length ? a.ids : s.selection
  let clips = p.clips.filter((c) => ids.includes(c.id))
  if (a.ids?.length && !clips.length) throw new Error('None of those clips is on the timeline.')
  if (!clips.length) {
    const t = getPlayhead().time
    const under = p.clips.filter((c) => t >= c.start - 1e-6 && t < clipEnd(c) - 1e-6)
    const row = (c: Clip) => p.tracks.findIndex((tr) => tr.id === c.trackId)
    const video = under.filter((c) => trackOf(p, c.trackId)?.kind === 'video').sort((x, y) => row(y) - row(x)) // the topmost first
    const one = under.find((c) => c.trackId === s.targets.video) || under.find((c) => c.trackId === s.targets.audio) || video[0] || under[0]
    if (!one) throw new Error('In and Out go around the selected clips, or the clip under the playhead: select a clip first, or put the playhead on one.')
    clips = [one]
  }
  const from = Math.min(...clips.map((c) => c.start))
  const to = Math.max(...clips.map((c) => clipEnd(c)))
  setRange({ in: from, out: to })
  const fps = p.settings.fps
  status(`In and Out are around ${clips.length === 1 ? 'the clip' : `${clips.length} clips`}: ${formatTC(from, fps)} to ${formatTC(to - 1 / fps, fps)} (${(to - from).toFixed(2)}s)`)
  return { in: getState().project.inPoint ?? from, out: getState().project.outPoint ?? to, clips: clips.length }
}
export function goToIn(): void {
  const r = rangeOf(getState().project)
  if (r) engine.seek(r.start)
}
export function goToOut(): void {
  const p = getState().project
  const r = rangeOf(p)
  if (r) engine.seek(r.end - 1 / p.settings.fps)
}

// ---- clip color ----
const clampTo = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt
}
// The color wheels as an AI or a person may write them, worked into the wheels a clip already has.
// Each wheel given replaces that wheel; the others stay. A wheel is {hue, amount}: hue in degrees
// or as a word ("teal"), amount 0..1 (above 1 is read as a percent). null or amount 0 takes one off.
const WHEEL_WORDS: Record<string, WheelRange> = {
  shadows: 'shadows', shadow: 'shadows', darks: 'shadows', blacks: 'shadows', lift: 'shadows',
  mids: 'mids', mid: 'mids', midtones: 'mids', midtone: 'mids', middle: 'mids', gamma: 'mids',
  highlights: 'highlights', highlight: 'highlights', brights: 'highlights', whites: 'highlights', gain: 'highlights'
}
const HUE_HELP = `degrees around the color circle (0 red, 30 orange, 60 yellow, 120 green, 180 teal, 240 blue, 300 magenta) or one of these names: ${HUE_NAMES.join(', ')}`
function mergeWheels(had: ClipWheels | undefined, given: unknown): ClipWheels | undefined {
  if (given === null) return undefined
  if (typeof given !== 'object' || Array.isArray(given)) throw new Error('wheels is an object such as {shadows: {hue: "teal", amount: 0.4}, highlights: {hue: "orange", amount: 0.3}}, or null to take every wheel off.')
  const out: Partial<Record<WheelRange, ColorWheel>> = { ...(had || {}) }
  for (const [k, v] of Object.entries(given as Record<string, unknown>)) {
    const range = WHEEL_WORDS[k.trim().toLowerCase()]
    if (!range) throw new Error(`There is no color wheel called "${k}". The wheels are: shadows, mids, highlights.`)
    if (v === null || v === undefined) {
      delete out[range]
      continue
    }
    const one = (typeof v === 'object' ? v : { hue: v }) as { hue?: unknown; color?: unknown; amount?: unknown; strength?: unknown }
    const hueGiven = one.hue ?? one.color
    const amountGiven = one.amount ?? one.strength
    const old = had?.[range]
    const hue = hueGiven === undefined ? (old ? old.hue : null) : hueOf(hueGiven)
    // (a wheel switched off needs no hue)
    if (hue === null && Number(amountGiven) === 0) {
      delete out[range]
      continue
    }
    if (hue === null) throw new Error(hueGiven === undefined ? `The ${range} wheel needs a hue: ${HUE_HELP}.` : `"${String(hueGiven)}" is not a hue the ${range} wheel knows. Give ${HUE_HELP}.`)
    const n = amountGiven === undefined ? (old ? old.amount : 0.3) : Number(amountGiven)
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`The amount of the ${range} wheel is how strongly its color shows: 0 (off) to 1 (as far as it goes). For the opposite color, give the hue across the circle (teal is across from red, blue from yellow, magenta from green).`)
    out[range] = { hue, amount: n > 1 ? n / 100 : n }
  }
  return cleanWheels(out)
}
// Color-correct clips: the ones in `ids`, or the selection. `look` is a named starting point
// (see COLOR_LOOKS); `color` sets individual values on top; color: null removes the correction.
// color.wheels: the color wheels (see mergeWheels above); a named look starts without any.
export function setClipColor(a: { ids?: string[]; look?: string; color?: (Partial<Omit<ClipColor, 'wheels'>> & { wheels?: unknown }) | null }): { clips: number; color: ClipColor | null; wheels?: string } {
  const s = getState()
  const p = s.project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = p.clips.filter((c) => (a.ids?.length ? a.ids : s.selection).includes(c.id) && video.has(c.trackId))
  if (!targets.length) throw new Error('No video clip to color: pass ids, or select a clip first.')
  let look: ClipColor | undefined
  if (a.look !== undefined) {
    look = COLOR_LOOKS[Object.keys(COLOR_LOOKS).find((k) => k.toLowerCase() === String(a.look).toLowerCase()) || '']
    if (!look) throw new Error(`Unknown look "${a.look}". Looks: ${Object.keys(COLOR_LOOKS).join(', ')}`)
  }
  let color: ClipColor | null = null
  if (a.color !== null) {
    const m = { ...NEUTRAL_COLOR, ...(look ? {} : targets[0].color || {}), ...(look || {}), ...(a.color || {}) }
    color = { brightness: clampTo(m.brightness, 0, 3, 1), contrast: clampTo(m.contrast, 0, 3, 1), saturation: clampTo(m.saturation, 0, 2, 1) }
    // the finer controls are kept only when they do something
    for (const key of ['temperature', 'tint', 'exposure', 'gamma', 'blacks'] as const) {
      const [lo, hi, dflt] = GRADE_LIMITS[key]
      const v = Math.round(clampTo(m[key] ?? dflt, lo, hi, dflt) * 1000) / 1000
      if (v !== dflt) color[key] = v
    }
    // the color wheels: the ones given are worked into the ones the clip has
    const had = look ? undefined : cleanWheels(targets[0].color?.wheels)
    const wheels = a.color && a.color.wheels !== undefined ? mergeWheels(had, a.color.wheels) : had
    if (wheels) color.wheels = wheels
    // (its LUT files are another matter: setLut. A look or a slider leaves them where they are.)
    if (lutsOf(targets[0].color).length) color = withLutList(color, lutsOf(targets[0].color))
  }
  commit(withClipColor(p, new Set(targets.map((c) => c.id)), color))
  // (the wheels once more in words, so whoever asked can read back what was set)
  const said = color?.wheels ? WHEEL_RANGES.filter((k) => color!.wheels![k]).map((k) => `${k}: ${wheelText(color!.wheels![k])}`).join(', ') : ''
  return { clips: targets.length, color, ...(said ? { wheels: said } : {}) }
}

// Blur and sharpen of video, picture or adjustment clips (ids, or the selection). blur: how soft, as a
// percent of the picture's height (0 = none, 1 is already clearly soft). sharpen: 0..2. reset: both off.
export function setEffects(a: { ids?: string[]; blur?: number; sharpen?: number; reset?: boolean }): { clips: number; effects: ClipFx } {
  const s = getState()
  const p = s.project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = p.clips.filter((c) => (a.ids?.length ? a.ids : s.selection).includes(c.id) && video.has(c.trackId) && c.kind !== 'text' && c.kind !== 'shape')
  if (!targets.length) throw new Error('No video, picture or adjustment clip for an effect: pass ids, or select one first.')
  const patch: Partial<ClipFx> = {}
  if (a.blur !== undefined) patch.blur = clampTo(a.blur, ...FX_LIMITS.blur, 0)
  if (a.sharpen !== undefined) patch.sharpen = clampTo(a.sharpen, ...FX_LIMITS.sharpen, 0)
  const next = withFx(p, new Set(targets.map((c) => c.id)), a.reset ? null : patch)
  commit(next)
  return { clips: targets.length, effects: next.clips.find((c) => c.id === targets[0].id)?.fx || {} }
}
// A speed that changes over a clip (a speed ramp). points: [{time, speed}, ...], time in timeline
// seconds, speed 1 = normal (0.5 = half speed, 2 = double); between the points the speed glides.
// The clip keeps its length on the timeline: what changes is how much of its file it gets through.
// Its own sound follows. ease: how each change runs ("inout" is the usual one). replace: false keeps
// the points it already had.
export function setSpeedRamp(a: { id?: string; ids?: string[]; points: { time: number; speed: number }[]; ease?: Ease; replace?: boolean }): { clips: number; points: number } {
  const ids = new Set(keyTargets('speed', a?.ids?.length ? a.ids : a?.id ? [a.id] : undefined))
  if (!Array.isArray(a.points) || !a.points.length) throw new Error('setSpeedRamp needs points: [{time, speed}, ...], one for each moment the speed should be reached.')
  if (a.points.some((q) => !Number.isFinite(Number(q?.time)) || !Number.isFinite(Number(q?.speed)))) throw new Error('Every point needs a "time" (timeline seconds) and a "speed" (1 = normal, 0.5 = half, 2 = double).')
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const [lo, hi] = KEY_RANGE.speed
  const next = withKeys(getState().project, ids, 'speed', (c, keys) => {
    let out: Key[] = a.replace === false ? keys : []
    for (const q of a.points) {
      const key: Key = { t: Math.round((snapTime(Number(q.time)) - c.start) * 1000) / 1000, v: Math.round(clampTo(Number(q.speed), lo, hi, 1) * 1000) / 1000 }
      if (a.ease) key.ease = a.ease
      out = withKey(out, key)
    }
    return out
  })
  commit(next)
  return { clips: ids.size, points: a.points.length }
}

// Move a keyframe to another moment (and, with value, another amount). from / to: timeline seconds.
// With prop: that property's keyframe at `from`. Without: every keyframe the clip has at that moment
// moves together (the same as dragging its diamond on the timeline).
export function moveKeyframe(a: { id?: string; prop?: KeyProp; from: number; to: number; value?: number }): { moved: number; time: number } {
  const p = getState().project
  const id = a?.id || getState().selection[0]
  const c = p.clips.find((x) => x.id === id)
  if (!c) throw new Error('moveKeyframe needs the id of a clip (or a selected clip).')
  if (!Number.isFinite(Number(a.from)) || !Number.isFinite(Number(a.to))) throw new Error('moveKeyframe needs "from" and "to": timeline seconds.')
  if (a.prop !== undefined && !isKeyProp(a.prop)) throw new Error(`"${a.prop}" is not something that can have keyframes.`)
  const from = Number(a.from) - c.start
  const to = Math.max(0, Math.min(c.duration, snapTime(Number(a.to)) - c.start))
  const have = (a.prop ? [a.prop] : keyPropsOf(c)).filter((q) => keyNear(c.keys?.[q], from))
  if (!have.length) throw new Error(`That clip has no keyframe at ${Number(a.from).toFixed(2)}s${a.prop ? ` for "${a.prop}"` : ''}. getKeyframes lists where they are.`)
  let next = p
  if (a.prop) {
    const old = keyNear(c.keys![a.prop], from)!
    const [lo, hi] = keyRange(a.prop)
    next = withKeyMoved(p, c.id, a.prop, old.t, { t: Math.round(to * 1000) / 1000, v: a.value === undefined ? old.v : Math.round(clampTo(Number(a.value), lo, hi, old.v) * 10000) / 10000 })
  } else next = withKeyTimeMoved(p, c.id, from, to)
  commit(next)
  return { moved: have.length, time: Math.round((c.start + to) * 1000) / 1000 }
}

// A mask that follows something: where it is at several moments. poses: [{time, x?, y?, w?, h?,
// rotation?, feather?}, ...] with time in timeline seconds and the rest as in setMask; between
// those moments the mask glides from one to the next. replace: true forgets the positions it had.
export function setMaskOverTime(a: { id?: string; ids?: string[]; poses: { time: number; x?: number; y?: number; w?: number; h?: number; rotation?: number; feather?: number }[]; replace?: boolean; ease?: Ease }): { clips: number; poses: number } {
  const s = getState()
  let p = s.project
  const want = targetClips(a?.ids?.length ? a.ids : a?.id ? [a.id] : undefined)
  const clips = p.clips.filter((c) => want.includes(c.id) && c.mask)
  if (!clips.length) throw new Error('No clip with a mask: give the clip a mask first (setMask), then pass its id or select it.')
  if (!Array.isArray(a.poses) || !a.poses.length) throw new Error('setMaskOverTime needs poses: [{time, x, y, ...}, ...], one for each moment you know where the mask should be.')
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  if (a.poses.some((q) => !Number.isFinite(Number(q?.time)))) throw new Error('Every pose needs a "time" (seconds on the timeline).')
  const ids = new Set(clips.map((c) => c.id))
  for (const prop of MASK_KEY_PROPS) {
    const field = MASK_KEY_FIELD[prop]
    const given = a.poses.filter((q) => q[field] !== undefined)
    if (given.some((q) => !Number.isFinite(Number(q[field])))) throw new Error(`setMaskOverTime: "${field}" must be a number.`)
    if (!given.length && !a.replace) continue
    const [lo, hi] = keyRange(prop)
    p = withKeys(p, ids, prop, (c, keys) => {
      let out: Key[] = a.replace ? [] : keys
      for (const q of given) {
        const key: Key = { t: snapTime(Number(q.time)) - c.start, v: Math.round(clampTo(Number(q[field]), lo, hi, baseValue(c, prop)) * 10000) / 10000 }
        if (a.ease) key.ease = a.ease
        out = withKey(out, key)
      }
      return out
    })
  }
  commit(p)
  return { clips: clips.length, poses: a.poses.length }
}

// ---------------- left and right of a sound clip ----------------
// Which side of the recording plays from the speakers: "stereo" (as recorded), "left" (its left
// side from both speakers), "right", or "mix" (both sides mixed, in the middle). For a microphone
// that was recorded on one side only. ids: sound clips, or picture clips whose own sound is meant
// (default: the selection).
export function setChannels(a: { ids?: string[]; channels: 'stereo' | 'left' | 'right' | 'mix' }): { clips: number; channels: string } {
  const s = getState()
  const want = a?.ids?.length ? a.ids : s.selection
  if (!want.length) throw new Error('Select a clip with sound first (or pass ids).')
  const choice = CHANNEL_CHOICES.find((c) => c.id === a?.channels)
  if (!choice) throw new Error(`channels is one of: ${CHANNEL_CHOICES.map((c) => `"${c.id}"`).join(', ')}.`)
  const audio = new Set(s.project.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const standIn = new Set(s.project.media.filter((m) => m.sequenceId).map((m) => m.id))
  const all = s.project.clips.filter((c) => withLinks(s.project, want).includes(c.id) && audio.has(c.trackId))
  const ids = new Set(all.filter((c) => !standIn.has(c.mediaId)).map((c) => c.id))
  if (!ids.size) throw new Error(all.length ? 'That is a sequence used as a clip: open the sequence and set it on the clips inside.' : 'None of those clips has sound.')
  commit({ ...s.project, clips: s.project.clips.map((c) => {
    if (!ids.has(c.id)) return c
    const next = { ...c }
    if (choice.id === 'stereo') delete next.channels
    else next.channels = choice.id
    return next
  }) })
  return { clips: ids.size, channels: choice.id }
}

// ---------------- lighter copies of heavy footage ("proxies") ----------------
// A heavy video file (4K, HEVC, 10-bit ...) can have a small, easy copy that the preview shows
// instead, so playing and scrubbing stay smooth. The export always reads the originals.
function proxyTargets(ref: string[] | string | undefined): MediaItem[] {
  const all = getState().project.media.filter(canProxy)
  if (ref === undefined || ref === 'heavy' || ref === 'all') return all
  const out: MediaItem[] = []
  for (const one of Array.isArray(ref) ? ref : [ref]) {
    const m = all.find((x) => x.id === one || x.name.toLowerCase() === String(one).toLowerCase())
    if (!m) throw new Error(`No video file called "${one}" in the project. There ${all.length ? `are: ${all.map((x) => x.name).join(', ')}` : 'are no video files'}`)
    out.push(m)
  }
  return out
}
// Make (on: true, the default) or stop using (on: false) lighter copies. media: file names or ids,
// "heavy" (every file the editor finds heavy; the default) or "all". The copies are made in the
// background; until one is ready the preview shows the original (proxyStatus tells how far it is).
export async function setProxies(a: { media?: string[] | string; on?: boolean } = {}): Promise<{ files: string[]; on: boolean; note: string }> {
  const on = a.on !== false
  let targets = proxyTargets(a.media)
  const weights = await Promise.all(targets.map((m) => window.api.mediaWeight(m.path)))
  // a file with see-through parts never gets a lighter copy: the copy would be solid (black where
  // the file shows what is under it)
  const clear = on ? targets.filter((_, i) => weights[i].seeThrough).map((m) => m.name) : []
  if (a.media === undefined || a.media === 'heavy') targets = on ? targets.filter((_, i) => weights[i].heavy) : targets
  else if (on) targets = targets.filter((m) => !clear.includes(m.name))
  const ids = new Set(targets.filter((m) => !!m.proxy !== on).map((m) => m.id))
  const s = getState()
  if (ids.size)
    commit({
      ...s.project,
      media: s.project.media.map((m) => {
        if (!ids.has(m.id)) return m
        const next = { ...m }
        if (on) next.proxy = true
        else delete next.proxy
        return next
      })
    })
  if (on)
    for (const m of targets) {
      forgetFailedProxy(m.path)
      whenProxy(m.path).catch(() => {})
    }
  const note = !targets.length
    ? on
      ? clear.length && a.media !== undefined && a.media !== 'heavy'
        ? `${clear.join(', ')}: see-through video gets no lighter copy (the copy would lose the see-through parts). The preview shows the file itself.`
        : 'None of the video files is heavy: there is nothing to make lighter copies of.'
      : 'No file uses a lighter copy.'
    : on
      ? 'The lighter copies are being made in the background. Until one is ready the preview shows the original; the export always uses the originals.'
      : 'The preview shows the original files again.'
  if (targets.length) status(on ? `Making lighter copies of ${targets.length} file${targets.length > 1 ? 's' : ''} to edit with` : `Back to the original${targets.length > 1 ? 's' : ''} in the preview`)
  return { files: targets.map((m) => m.name), on, note }
}
// How the lighter copies stand: for every video file, whether it is heavy (and why), whether it
// uses a lighter copy, and how far that copy is ("working" with a percentage, "ready", "failed").
export async function proxyStatus(): Promise<{
  showing: 'lighter copies' | 'originals'
  ready: boolean
  files: { id: string; name: string; heavy: boolean; why: string[]; size: string; proxy: boolean; status?: string; percent?: number; error?: string }[]
}> {
  const s = getState()
  const videos = s.project.media.filter(canProxy)
  const weights = await Promise.all(videos.map((m) => window.api.mediaWeight(m.path)))
  const files = videos.map((m, i) => {
    const w = weights[i]
    const job = m.proxy ? proxyJob(m.path) : undefined
    if (m.proxy && !job) whenProxy(m.path).catch(() => {})
    return {
      id: m.id,
      name: m.name,
      heavy: w.heavy,
      why: w.why,
      size: `${w.width}×${w.height}`,
      proxy: !!m.proxy,
      ...(m.proxy ? { status: job?.status || 'working' } : {}),
      ...(m.proxy && (!job || job.status === 'working') ? { percent: Math.round((job?.fraction || 0) * 100) } : {}),
      ...(job?.error ? { error: job.error } : {})
    }
  })
  return { showing: s.useProxies ? 'lighter copies' : 'originals', ready: files.every((f) => !f.proxy || f.status === 'ready'), files }
}
// Show the lighter copies in the preview (on: true) or the originals (on: false, to check sharpness).
export function useProxies(a: { on: boolean } | boolean): { showing: string } {
  const on = typeof a === 'boolean' ? a : a?.on !== false
  setState({ useProxies: on })
  return { showing: on ? 'lighter copies' : 'originals' }
}
// "Do not ask for this project": the offer to make lighter copies does not come up again in it.
export function neverOfferProxies(): void {
  commit({ ...getState().project, proxyOffer: 'no' })
}

// ---------------- noise reduction ----------------
// The sound clips among ids (or the selection; a picture clip stands for its own sound) that can
// be cleaned: not a sequence used as a clip.
function noiseClips(ids?: string[]): { clips: Clip[]; skipped: number } {
  const s = getState()
  const want = ids?.length ? ids : s.selection
  if (!want.length) throw new Error('Select a clip with sound first (or pass ids).')
  const audio = new Set(s.project.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const media = new Map(s.project.media.map((m) => [m.id, m]))
  const all = s.project.clips.filter((c) => withLinks(s.project, want).includes(c.id) && audio.has(c.trackId))
  const clips = all.filter((c) => media.get(c.mediaId) && !media.get(c.mediaId)!.sequenceId)
  return { clips, skipped: all.length - clips.length }
}
// Take a steady noise (hiss, hum, room tone) out of sound clips: level "light", "medium" or
// "strong", or "off". The editor cleans the file's sound in the background; until that is done
// the preview plays it as recorded (noiseStatus tells how far it is). The export waits for it.
export function setDenoise(a: { ids?: string[]; level: 'off' | 'light' | 'medium' | 'strong' }): { clips: number; level: string; note: string } {
  const choice = DENOISE_CHOICES.find((c) => c.id === a?.level)
  if (!choice) throw new Error(`level is one of: ${DENOISE_CHOICES.map((c) => `"${c.id}"`).join(', ')}.`)
  const { clips, skipped } = noiseClips(a?.ids)
  if (!clips.length) throw new Error(skipped ? 'That is a sequence used as a clip: open the sequence and set it on the clips inside.' : 'None of those clips has sound.')
  const s = getState()
  const ids = new Set(clips.map((c) => c.id))
  commit({ ...s.project, clips: s.project.clips.map((c) => {
    if (!ids.has(c.id)) return c
    const next = { ...c }
    if (choice.id === 'off') delete next.denoise
    else next.denoise = choice.id
    return next
  }) })
  // the cleaning starts at once, wherever the playhead is
  if (choice.id !== 'off') {
    for (const c of clips) {
      const m = s.project.media.find((x) => x.id === c.mediaId)!
      forgetFailed(m.path, choice.id)
      whenClean(m.path, choice.id).catch(() => {})
    }
  }
  return { clips: clips.length, level: choice.id, note: choice.id === 'off' ? 'Back to the sound as recorded.' : 'The sound is being cleaned in the background. Until that is done the preview plays it as recorded (see noiseStatus).' }
}
// How the noise reduction of the sound clips stands (ids, the selection, or every clip that has
// it): "working" with a percentage, "ready" (the preview and the export use the cleaned sound),
// or "failed" with the reason.
export function noiseStatus(a: { ids?: string[] } = {}): { clips: { id: string; name: string; level: string; status: string; percent?: number; error?: string }[]; ready: boolean } {
  const s = getState()
  const pool = a.ids?.length || s.selection.length ? noiseClips(a.ids).clips : s.project.clips
  const out = pool
    .filter((c) => c.denoise)
    .map((c) => {
      const m = s.project.media.find((x) => x.id === c.mediaId)
      const job = m ? cleanJob(m.path, c.denoise!) : undefined
      if (m && !job) whenClean(m.path, c.denoise!).catch(() => {})
      return { id: c.id, name: c.name || m?.name || '', level: c.denoise!, status: job?.status || 'working', ...(job?.status === 'working' ? { percent: Math.round((job.fraction || 0) * 100) } : {}), ...(job?.error ? { error: job.error } : {}) }
    })
  return { clips: out, ready: out.every((c) => c.status === 'ready') }
}

// ---------------- stabilizing: the shake taken out of handheld footage ----------------
// level: "off", "light", "medium", "strong", or "lock" (hold still, as if on a tripod). Only clips
// of video files. The work is done in the background (see shared/stabilize.ts): until it is ready
// the preview shows the footage as it was shot (stabilizeStatus tells how far it is). The export
// waits for it and steadies the original frames in the same way.
function steadyClips(ids?: string[]): { clips: Clip[]; why: string } {
  const s = getState()
  const p = s.project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const pool = p.clips.filter((c) => (ids?.length ? ids : s.selection).includes(c.id) && video.has(c.trackId))
  const clips = pool.filter((c) => {
    const m = p.media.find((x) => x.id === c.mediaId)
    return !isDrawn(c) && !!m && !m.sequenceId && m.kind === 'video'
  })
  return { clips, why: !pool.length ? 'Select a video clip first (or pass ids).' : 'Only footage can be stabilized: a picture, a title and a sequence used as a clip have no shake of their own. (For a sequence, open it and stabilize the clips inside.)' }
}
export function setStabilize(a: { ids?: string[]; level: string }): { clips: number; level: string; note: string } {
  const want = String(a?.level ?? '').toLowerCase().trim()
  const alias = want === 'hold still' || want === 'hold' || want === 'tripod' ? 'lock' : want === 'none' ? 'off' : want
  const choice = STABILIZE_CHOICES.find((c) => c.id === alias || c.name.toLowerCase() === alias)
  if (!choice) throw new Error(`level is one of: ${STABILIZE_CHOICES.map((c) => `"${c.id}"`).join(', ')} ("lock" holds the picture still, as if on a tripod).`)
  const { clips, why } = steadyClips(a?.ids)
  if (!clips.length) throw new Error(why)
  if (choice.id !== 'off' && clips.every((c) => c.freeze)) throw new Error('A freeze frame is one picture: there is nothing to steady.')
  if (choice.id !== 'off' && clips.some((c) => c.reverse)) throw new Error('A clip that plays backwards cannot be stabilized yet. Switch "Play backwards" off for it first (Clip tab, Speed).')
  const s = getState()
  const ids = new Set(clips.map((c) => c.id))
  commit({
    ...s.project,
    clips: s.project.clips.map((c) => {
      if (!ids.has(c.id)) return c
      const next = { ...c }
      if (choice.id === 'off') delete next.stabilize
      else next.stabilize = choice.id
      return next
    })
  })
  // the work starts at once, wherever the playhead is
  if (choice.id !== 'off') {
    const p = getState().project
    for (const c of p.clips.filter((x) => ids.has(x.id))) {
      const m = p.media.find((x) => x.id === c.mediaId)
      forgetFailedStable(c, m)
      stableCopy(c, m)
    }
  }
  return { clips: clips.length, level: choice.id, note: choice.id === 'off' ? 'Back to the footage as it was shot.' : 'The footage is being steadied in the background. Until that is done the preview shows it as it was shot (see stabilizeStatus).' }
}
// How far the stabilizing of the given clips is (or the selected ones, or every stabilized clip).
// zoom: how much the picture was enlarged to hide its moving edges, in percent.
export function stabilizeStatus(a: { ids?: string[] } = {}): { clips: { id: string; name: string; level: string; status: string; percent?: number; zoom?: number; error?: string }[]; ready: boolean } {
  const s = getState()
  const pool = a.ids?.length || s.selection.length ? steadyClips(a.ids).clips : s.project.clips
  const out = pool
    .filter((c) => c.stabilize && !c.freeze)
    .map((c) => {
      const m = s.project.media.find((x) => x.id === c.mediaId)
      stableCopy(c, m) // (asking starts the work, if nobody has yet)
      const job = stableJob(c, m)
      return {
        id: c.id,
        name: c.name || m?.name || '',
        level: c.stabilize!,
        status: job?.status || 'working',
        ...(job?.status === 'working' ? { percent: Math.round((job.fraction || 0) * 100) } : {}),
        ...(job?.status === 'ready' ? { zoom: job.zoom || 0 } : {}),
        ...(job?.error ? { error: job.error } : {})
      }
    })
  return { clips: out, ready: out.every((c) => c.status === 'ready') }
}

// ---------------- playing a clip backwards ----------------
// Footage and sound from a file (shared/reverse.ts has the idea). The clip keeps its place, its
// length, its speed and the stretch of footage it shows. Linked picture and sound turn together
// (unless the Linked switch is off). The preview plays a backwards COPY that is made in the
// background (reverseStatus tells how far it is); until it is ready the clip shows nothing and is
// silent. The export makes its own copy at the original's quality and waits for it.
// on: true / false; left out = switch (on unless every one of them already plays backwards).
export function setReverse(a: { ids?: string[]; on?: boolean } = {}): { clips: number; on: boolean; note: string } {
  const s = getState()
  const p = s.project
  const asked = a?.ids?.length ? a.ids : s.selection
  if (!asked.length) throw new Error('Select a clip first (or pass ids).')
  const ids = new Set(withLinks(p, asked))
  const kindOf = (c: Clip) => trackOf(p, c.trackId)?.kind
  const mediaOf = (c: Clip) => p.media.find((m) => m.id === c.mediaId)
  const pool = p.clips.filter((c) => ids.has(c.id))
  const able = pool.filter((c) => canReverse(c, mediaOf(c), kindOf(c)))
  if (!able.length) throw new Error('Only footage and sound from a file can be played backwards: not a picture, a title, a shape, a freeze frame or a sequence used as a clip. (For a sequence, open it and reverse the clips inside.)')
  const clips = able.filter((c) => !trackOf(p, c.trackId)?.locked)
  if (!clips.length) throw new Error('That track is locked. Unlock it to change its clips.')
  const on = typeof a?.on === 'boolean' ? a.on : !clips.every((c) => c.reverse)
  const steadied = on ? clips.find((c) => c.stabilize && !c.reverse) : undefined
  if (steadied) throw new Error(`Stabilize is on for "${steadied.name || mediaOf(steadied)?.name || 'this clip'}". A steadied clip cannot be played backwards yet: switch Stabilize off for it first.`)
  const change = clips.filter((c) => !!c.reverse !== on).map((c) => c.id)
  if (change.length) commit(withReverse(p, change, on))
  // the work starts at once, wherever the playhead is (and is tried again after a failure)
  if (on) {
    const now = getState().project
    for (const c of now.clips.filter((x) => clips.some((y) => y.id === x.id))) {
      const m = now.media.find((x) => x.id === c.mediaId)
      const sound = trackOf(now, c.trackId)?.kind === 'audio'
      forgetFailedReverse(c, m, sound)
      reversedCopy(c, m, sound)
    }
  }
  return { clips: clips.length, on, note: on ? 'The clips play backwards. Their backwards copies are being made in the background: until a copy is ready its clip shows nothing and is silent in the preview (see reverseStatus). The export waits for the work.' : 'Back to playing forwards, over the same stretch of footage.' }
}
// The switch as the key and the clip's menu use it: the selected clips, and a line that says what happened.
export function toggleReverse(): void {
  const r = setReverse({})
  const n = r.clips === 1 ? '1 clip plays' : `${r.clips} clips play`
  setState({ status: r.on ? `${n} backwards now. The backwards copy is made in the background; until it is ready the clip shows nothing.` : `${n} forwards again.` })
}
// How far the backwards copies of the given clips are (or the selected ones, or every clip that plays backwards).
export function reverseStatus(a: { ids?: string[] } = {}): { clips: { id: string; name: string; track: string; status: string; percent?: number; error?: string }[]; ready: boolean } {
  const s = getState()
  const p = s.project
  const picked = a?.ids?.length ? a.ids : s.selection
  const want = picked.length ? new Set(withLinks(p, picked)) : null
  const out = p.clips
    .filter((c) => c.reverse && (!want || want.has(c.id)))
    .map((c) => {
      const m = p.media.find((x) => x.id === c.mediaId)
      const tr = trackOf(p, c.trackId)
      const sound = tr?.kind === 'audio'
      reversedCopy(c, m, sound) // (asking starts the work, if nobody has yet)
      const job = reverseJob(c, m, sound)
      return { id: c.id, name: c.name || m?.name || '', track: tr?.name || '', status: job?.status || 'working', ...(job?.status === 'working' ? { percent: Math.round((job.fraction || 0) * 100) } : {}), ...(job?.error ? { error: job.error } : {}) }
    })
  return { clips: out, ready: out.every((c) => c.status === 'ready') }
}

// ---------------- the mixer ----------------
// Each audio track has a volume, a pan, Mute, Solo, an EQ and a compressor; the sequence has a
// master volume (shared/mixer.ts). The preview and the export work from the same numbers.
function mixTracks(ref: string | string[] | undefined): Track[] {
  const p = getState().project
  const audio = p.tracks.filter((t) => t.kind === 'audio')
  if (ref === undefined || ref === null) throw new Error(`Say which track: ${audio.map((t) => t.name).join(', ')} (or "all").`)
  if (ref === 'all') return audio
  const out: Track[] = []
  for (const one of Array.isArray(ref) ? ref : [ref]) {
    const t = p.tracks.find((x) => x.id === one || x.name.toLowerCase() === String(one).toLowerCase())
    if (!t) throw new Error(`No track called "${one}". The audio tracks are: ${audio.map((x) => x.name).join(', ')}`)
    if (t.kind !== 'audio') throw new Error(`${t.name} is a video track. The mixer works on the audio tracks: ${audio.map((x) => x.name).join(', ')}`)
    out.push(t)
  }
  return out
}
const dbOf = (gain: number) => (gain > 0 ? Math.round(toDb(gain) * 10) / 10 : null)
// What the mixer is set to: every audio track of the open sequence and the master.
// db: null = silent. heard: false = muted, or another track is on Solo. level: how loud the track
// is playing right now, in dB below the ceiling (-100 = nothing).
export function getMixer(): {
  master: { db: number | null; gain: number }
  solo: string[]
  compressorInPreview: boolean
  tracks: { id: string; name: string; db: number | null; gain: number; pan: number; muted: boolean; solo: boolean; heard: boolean; eq: TrackEq | null; eqPreset: string | null; comp: TrackComp | null; compPreset: string | null; level: number; squeeze: number }[]
} {
  const p = getState().project
  const heard = audibleTracks(p.tracks)
  const lv = engine.trackLevels()
  return {
    master: { db: dbOf(masterGain(p.settings)), gain: masterGain(p.settings) },
    solo: soloTracks(p.tracks).map((t) => t.name),
    compressorInPreview: lv.compressor,
    tracks: p.tracks
      .filter((t) => t.kind === 'audio')
      // (squeeze: how many dB the compressor is turning the track down at this moment; 0 = it is not working)
      .map((t) => ({ id: t.id, name: t.name, db: dbOf(trackGain(t)), gain: trackGain(t), pan: trackPan(t), muted: t.muted, solo: !!t.solo, heard: heard.has(t.id), eq: t.eq || null, eqPreset: eqPresetOf(t.eq), comp: t.comp || null, compPreset: compPresetOf(t.comp), level: Math.round((lv.tracks[t.id] ?? -100) * 10) / 10, squeeze: Math.round((lv.squeeze[t.id] ?? 0) * 10) / 10 }))
  }
}
// Change tracks of the mixer. track: "A1", ["A1", "A2"] or "all".
// db (or volume, a plain gain) sets the fader: 0 = unchanged, -6 = half, null / -100 = silent.
// pan: -1 (left) to 1 (right). mute, solo: true / false.
// eq: a preset name ("Voice: clearer"), settings ({lowCut, low, mid, midFreq, midQ, high, lowFreq,
//   highFreq, off}) put on top of what is there, or null to take it off.
// comp: a preset name, true (the usual settings), settings ({threshold, ratio, attack, release,
//   makeup, off}), or null to take it off. reset: true = volume, pan, EQ and compressor back to plain.
export function setTrackMix(a: {
  track: string | string[]
  db?: number | null
  volume?: number
  pan?: number
  mute?: boolean
  solo?: boolean
  eq?: Partial<TrackEq> | string | null | false
  comp?: Partial<TrackComp> | string | boolean | null
  reset?: boolean
  live?: boolean
}): { tracks: string[]; heard: string[] } {
  const s = getState()
  const tracks = mixTracks(a?.track)
  const patch: TrackMixPatch = {}
  if (a.reset) patch.reset = true
  if (a.db !== undefined) patch.volume = a.db === null || a.db <= -100 ? 0 : fromDb(Math.min(12, a.db))
  else if (a.volume !== undefined) patch.volume = a.volume
  if (a.pan !== undefined) patch.pan = a.pan
  if (a.mute !== undefined) patch.muted = !!a.mute
  if (a.solo !== undefined) patch.solo = !!a.solo
  if (a.eq !== undefined) {
    if (typeof a.eq === 'string') {
      const preset = findMixPreset(EQ_PRESETS, a.eq)
      if (!preset) throw new Error(`No EQ preset called "${a.eq}". There are: ${EQ_PRESETS.map((x) => x.name).join(', ')}`)
      patch.eq = eqFromPreset(preset.eq) // (a preset replaces what was there)
    } else patch.eq = a.eq === false ? null : a.eq
  }
  if (a.comp !== undefined) {
    if (typeof a.comp === 'string') {
      const preset = findMixPreset(COMP_PRESETS, a.comp)
      if (!preset) throw new Error(`No compressor preset called "${a.comp}". There are: ${COMP_PRESETS.map((x) => x.name).join(', ')}`)
      patch.comp = { ...preset.comp, off: false }
    } else patch.comp = a.comp === true ? { ...COMP_DEFAULT } : a.comp === false ? null : a.comp
  }
  if (!Object.keys(patch).length) throw new Error('Nothing to change: pass db, pan, mute, solo, eq, comp or reset.')
  const next = withTrackMix(s.project, new Set(tracks.map((t) => t.id)), patch)
  // (setting what is already set is not a step to undo)
  if (a.live) setLive(next)
  else if (JSON.stringify(next.tracks) !== JSON.stringify(s.project.tracks)) commit(next)
  return { tracks: tracks.map((t) => t.name), heard: next.tracks.filter((t) => audibleTracks(next.tracks).has(t.id)).map((t) => t.name) }
}
// The master volume of the open sequence: db (0 = unchanged) or volume (a plain gain).
export function setMaster(a: { db?: number | null; volume?: number; live?: boolean } | number): { db: number | null } {
  const o = typeof a === 'number' ? { db: a } : a || {}
  const gain = o.db !== undefined ? (o.db === null || o.db <= -100 ? 0 : fromDb(Math.min(12, o.db))) : o.volume
  if (gain === undefined || !isFinite(gain)) throw new Error('Pass db (0 = unchanged, -6 = half) or volume.')
  const next = withMaster(getState().project, gain)
  if ((o as { live?: boolean }).live) setLive(next)
  else commit(next)
  return { db: dbOf(masterGain(next.settings)) }
}
export const listMixPresets = () => ({ eq: EQ_PRESETS.map((p) => ({ name: p.name, what: p.what, settings: p.eq })), compressor: COMP_PRESETS.map((p) => ({ name: p.name, what: p.what, settings: p.comp })) })
export function showMixer(a: { open?: boolean; track?: string } | boolean = true): { open: boolean } {
  const o = typeof a === 'boolean' ? { open: a } : a || {}
  const open = o.open !== false
  const track = o.track ? mixTracks(o.track)[0].id : getState().mixerTrack
  setState({ mixer: open, mixerTrack: track })
  return { open }
}

// ---------------- video styles ----------------
// The look of a whole video as one package (shared/video-styles.ts): captions, titles, how titles
// come in, transitions and color, put on in one step and saved from a finished video. The owner's
// own are kept with the editor: user/video-styles.json.
export async function loadVideoStyles(): Promise<void> {
  setState({ videoStyles: cleanVideoStyles(await window.api.getVideoStyles()) })
}
function keepVideoStyles(list: VideoStyle[]): void {
  setState({ videoStyles: list })
  window.api.setVideoStyles(list).catch(() => status('The styles could not be saved to the editor folder.'))
}
function videoStyleCalled(name: string): VideoStyle {
  const own = getState().videoStyles
  const s = findVideoStyle(own, name)
  if (!s) throw new Error(`No video style called "${name}". There are: ${allVideoStyles(own).map((x) => x.name).join(', ')}`)
  return s
}
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
export function listVideoStyles(): { styles: { name: string; what: string; yours: boolean; parts: { part: StylePart; name: string; what: string }[]; onThisVideo: ReturnType<typeof styleEffect> }[]; inUse: string | null } {
  const s = getState()
  return {
    styles: allVideoStyles(s.videoStyles).map((x) => ({ name: x.name, what: x.what || '', yours: !x.builtin, parts: styleParts(x), onThisVideo: styleEffect(s.project, x) })),
    // the style whose color layer lies over this video (null = none; a style without color leaves no mark)
    inUse: s.project.clips.find((c) => c.fromStyle)?.fromStyle || null
  }
}
// Put a style on the open video: all of it, or only the given parts. One undo step.
export function applyVideoStyle(a: string | { style: string; parts?: StylePart[] }): { style: string; changed: ReturnType<typeof withVideoStyle>['did']; text: string } {
  const o = typeof a === 'string' ? { style: a } : a
  const style = videoStyleCalled(o?.style)
  const has = partsOf(style)
  if (o.parts) for (const p of o.parts) if (!STYLE_PARTS.some((x) => x.id === p)) throw new Error(`No part "${p}". A style has: ${STYLE_PARTS.map((x) => x.id).join(', ')}.`)
  const parts = new Set<StylePart>(o.parts?.length ? o.parts.filter((p) => has.includes(p)) : has)
  if (!parts.size) throw new Error(`"${style.name}" has none of those parts. It has: ${has.join(', ')}.`)
  const before = getState().project
  const effect = styleEffect(before, style)
  const r = withVideoStyle(before, style, parts, (name) => !!findPreset(name))
  const d = r.did
  const said: string[] = []
  if (d.captions) said.push('the caption look')
  if (parts.has('titles') && style.title) said.push(d.titles ? `the look of ${plural(d.titles, 'title')}` : 'no titles to change')
  if (parts.has('motion') && style.motion) {
    if (d.noPreset) said.push(`no title animation (this editor has none called "${d.noPreset}")`)
    else if (d.motion || effect.motionLong) said.push(`the ${style.motion.preset} animation on ${plural(d.motion, 'title')}${effect.motionLong ? ` (${effect.motionLong} longer than ${style.motion.words ?? MOTION_WORDS} words kept ${effect.motionLong === 1 ? 'its' : 'their'} own)` : ''}`)
  }
  if (parts.has('transitions') && style.transition) said.push(d.transitions ? `${plural(d.transitions, 'transition')} (${transitionLabel(style.transition)})` : 'no transitions to change (plain cuts stay plain cuts)')
  if (parts.has('color') && style.color) said.push(d.color ? `its color as one layer over the footage (track ${d.layerTrack})` : 'no color yet (there is no footage on the timeline)')
  const text = `"${style.name}" is on: ${said.join(', ')}.${effect.titlesLocked ? ` ${plural(effect.titlesLocked, 'title')} on a locked track ${effect.titlesLocked === 1 ? 'was' : 'were'} left alone.` : ''} Ctrl+Z takes it all off again.`
  if (JSON.stringify(r.project) !== JSON.stringify(before)) commit(r.project)
  status(text)
  return { style: style.name, changed: d, text }
}
// Keep the look of the open video as a style of the owner's own.
export function saveVideoStyle(a: string | { name: string; what?: string; replace?: boolean }): { name: string; parts: { part: StylePart; name: string; what: string }[]; from: Partial<Record<StylePart, string>>; replaced: boolean } {
  const o = typeof a === 'string' ? { name: a } : a
  const name = styleNameOf(o?.name)
  if (!name) throw new Error('A style needs a name, such as "My channel".')
  const own = getState().videoStyles
  const old = own.find((x) => x.name.toLowerCase() === name.toLowerCase())
  if (old && !o.replace) throw new Error(`You already have a style called "${old.name}". Pass replace: true to save over it, or pick another name.`)
  if (!old && own.length >= STYLE_COUNT) throw new Error(`There are already ${STYLE_COUNT} styles of your own. Delete one first.`)
  const r = styleOfProject(getState().project, name, o.what)
  if (!r.style) throw new Error('This video has no look to save yet: no captions, titles, transitions or color were found. Set some first.')
  keepVideoStyles(old ? own.map((x) => (x === old ? r.style! : x)) : [...own, r.style])
  status(`Saved the style "${name}" (${partsOf(r.style).length} of ${STYLE_PARTS.length} parts). It is there for every video.`)
  return { name, parts: styleParts(r.style), from: r.from, replaced: !!old }
}
export function deleteVideoStyle(a: string | { style: string }): { deleted: string; count: number } {
  const name = typeof a === 'string' ? a : a?.style
  const own = getState().videoStyles
  const old = own.find((x) => x.name.toLowerCase() === String(name ?? '').trim().toLowerCase())
  if (!old) throw new Error(findVideoStyle(own, String(name)) ? `"${name}" is a ready-made style: it cannot be deleted.` : `You have no style called "${name}".`)
  keepVideoStyles(own.filter((x) => x !== old))
  return { deleted: old.name, count: own.length - 1 }
}

// ---------------- rules for every video ----------------
// What an AI should remember from one video to the next (shared/rules.ts). Kept with the editor,
// not in a project: user/rules.json. A rule is handed to every AI that reads the timeline or the
// notes; it changes nothing by itself.
export async function loadRules(): Promise<void> {
  setState({ rules: cleanRules(await window.api.getRules()) })
}
function keepRules(list: Rule[]): void {
  setState({ rules: list })
  window.api.setRules(list).catch(() => status('The rules could not be saved to the editor folder.'))
}
// a rule by its id, its number in the list (1 = the first) or its words
function findRule(key: string | number): Rule {
  const rules = getState().rules
  const r = rules.find((x) => x.id === key) || (/^\d+$/.test(String(key)) ? rules[Number(key) - 1] : undefined) || rules.find((x) => sameRule(x.text, String(key)))
  if (!r) throw new Error(rules.length ? `No rule "${key}". There are ${rules.length}: listRules shows them with their ids.` : 'There are no rules yet. addRule {text} keeps one.')
  return r
}
export function listRules(): { count: number; on: number; rules: { id: string; number: number; text: string; on: boolean; from: string; added?: string }[]; text: string } {
  const rules = getState().rules
  return {
    count: rules.length,
    on: activeRules(rules).length,
    rules: rules.map((r, i) => ({ id: r.id, number: i + 1, text: r.text, on: !r.off, from: r.from === 'note' ? 'a note' : r.from === 'ai' ? 'the AI' : 'typed in', added: r.added })),
    text: rulesText(rules) // exactly what an AI is handed
  }
}
export function addRule(a: string | { text: string; from?: Rule['from'] }): { id: string; text: string; already: boolean; count: number } {
  const o = typeof a === 'string' ? { text: a } : a
  const text = ruleWords(o?.text)
  if (!text) throw new Error('A rule needs words: one plain sentence, such as "Captions are always yellow" or "Never cut the breath before a sentence".')
  const rules = getState().rules
  const old = rules.find((r) => sameRule(r.text, text))
  if (old) {
    // said before: make sure it is switched on, and keep one copy
    if (old.off) keepRules(rules.map((r) => (r.id === old.id ? { id: r.id, text: r.text, from: r.from, added: r.added } : r)))
    status(`That rule is already kept: "${old.text}"`)
    return { id: old.id, text: old.text, already: true, count: rules.length }
  }
  if (rules.length >= RULE_COUNT) throw new Error(`There are already ${RULE_COUNT} rules. Take one away first: every rule is read by the AI every time, so a long list costs tokens.`)
  const d = new Date()
  const rule: Rule = { id: newId('rule'), text, added: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  if (o.from) rule.from = o.from
  keepRules([...rules, rule])
  status(`Kept for every video: "${text}"`)
  return { id: rule.id, text, already: false, count: rules.length + 1 }
}
export function updateRule(a: { id: string | number; text?: string; on?: boolean }): { id: string; text: string; on: boolean } {
  const old = findRule(a?.id)
  const text = a.text === undefined ? old.text : ruleWords(a.text)
  if (!text) throw new Error('A rule needs words. To take it away, use removeRule.')
  const rules = getState().rules
  if (rules.some((r) => r.id !== old.id && sameRule(r.text, text))) throw new Error('Another rule already says that.')
  const next: Rule = { ...old, text }
  if (a.on === true) delete next.off
  if (a.on === false) next.off = true
  keepRules(rules.map((r) => (r.id === old.id ? next : r)))
  return { id: next.id, text: next.text, on: !next.off }
}
export function removeRule(a: string | number | { id: string | number }): { removed: string; count: number } {
  const old = findRule(typeof a === 'object' ? a?.id : a)
  const rules = getState().rules.filter((r) => r.id !== old.id)
  keepRules(rules)
  status(`Rule taken away: "${old.text}"`)
  return { removed: old.text, count: rules.length }
}

// ---------------- templates ----------------
// Groups of clips saved for reuse (a lower third, an end card ...). They are kept with the editor,
// not in a project: user/templates.json, next to the saved styles.
export async function loadTemplates(): Promise<void> {
  const list = await window.api.getTemplates()
  setState({ templates: (Array.isArray(list) ? list : []).map((t) => cleanTemplate(t as Partial<Template>)).filter((t): t is Template => !!t) })
}
function keepTemplates(list: Template[]): void {
  setState({ templates: list })
  window.api.setTemplates(list).catch(() => status('The templates could not be saved to the editor folder.'))
}
export const listTemplates = () => getState().templates.map((t) => ({ id: t.id, name: t.name, what: templateSummary(t), clips: t.clips.length, length: Math.round(t.length * 1000) / 1000 }))
// Save clips (ids, or the selection; a clip's own sound comes along) as a template. name: what to
// call it (default: the words of its first title, or "Template").
export function saveTemplate(a: { ids?: string[]; name?: string } = {}): { id: string; name: string; clips: number } {
  const s = getState()
  const want = a.ids?.length ? a.ids : s.selection
  if (!want.length) throw new Error('Select the clips to save as a template first (or pass ids).')
  const ids = withLinks(s.project, want)
  const first = s.project.clips.filter((c) => ids.includes(c.id) && c.kind === 'text' && c.text?.text).sort((x, y) => x.start - y.start)[0]
  const taken = new Set(s.templates.map((t) => t.name.toLowerCase()))
  let name = String(a.name || '').trim().slice(0, 80)
  if (name && taken.has(name.toLowerCase())) throw new Error(`There is already a template called "${name}". Give this one another name, or delete that one first.`)
  if (!name) {
    name = (first ? first.text!.text.split('\n')[0].trim().slice(0, 40) : '') || 'Template'
    if (taken.has(name.toLowerCase())) {
      let i = 2
      while (taken.has(`${name} ${i}`.toLowerCase())) i++
      name = `${name} ${i}`
    }
  }
  const t = templateOf(s.project, ids, name)
  if (!t) throw new Error('Nothing there to save as a template. (A sequence used as a clip cannot go into one: the sequence lives in its project.)')
  keepTemplates([...s.templates, t])
  status(`Saved the template "${t.name}". It is in the Media tab, under Templates, in every project.`)
  return { id: t.id, name: t.name, clips: t.clips.length }
}
// Put a template (by name or id) on the timeline at `time` (default: the playhead). It lands on free
// tracks, from `track` upwards if given, and nothing that is there is covered. texts: new words for
// its titles, in the order they appear ("texts": ["Anna Reyes", "Head Roaster"]).
export function insertTemplate(a: { template: string; time?: number; track?: string; texts?: string[] | string }): { ids: string[]; start: number; name: string } {
  const s = getState()
  const t = findTemplate(s.templates, a?.template)
  if (!t) throw new Error(`No template called "${a?.template}". There ${s.templates.length ? `are: ${s.templates.map((x) => x.name).join(', ')}` : 'are none yet: select some clips and save them as one (saveTemplate)'}`)
  let above: string | undefined
  if (a.track) {
    const tr = s.project.tracks.find((x) => x.kind === 'video' && (x.id === a.track || x.name.toLowerCase() === String(a.track).toLowerCase()))
    if (!tr) throw new Error(`No video track called "${a.track}".`)
    above = tr.id
  }
  const r = withTemplate(s.project, t, a.time ?? getPlayhead().time, { above, texts: typeof a.texts === 'string' ? [a.texts] : a.texts })
  commit(r.project)
  setState({ selection: r.ids }) // (the side tab stays: you may be adding several from Media)
  if (t.media.length) checkOffline(r.project).then((offline) => setState({ offline })) // (its files may not be on this computer)
  const made = r.project.clips.filter((c) => r.ids.includes(c.id))
  return { ids: r.ids, start: made.length ? Math.min(...made.map((c) => c.start)) : 0, name: t.name }
}
export function deleteTemplate(a: { template: string } | string): { deleted: string } {
  const s = getState()
  const t = findTemplate(s.templates, typeof a === 'string' ? a : a?.template)
  if (!t) throw new Error(`No template called "${typeof a === 'string' ? a : a?.template}".`)
  keepTemplates(s.templates.filter((x) => x.id !== t.id))
  return { deleted: t.name }
}
export function renameTemplate(a: { template: string; name: string }): { id: string; name: string } {
  const s = getState()
  const t = findTemplate(s.templates, a?.template)
  if (!t) throw new Error(`No template called "${a?.template}".`)
  const name = String(a?.name || '').trim().slice(0, 80)
  if (!name) throw new Error('A template needs a name.')
  if (s.templates.some((x) => x.id !== t.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a template called "${name}".`)
  keepTemplates(s.templates.map((x) => (x.id === t.id ? { ...x, name } : x)))
  return { id: t.id, name }
}

// ---------------- sequences ----------------
// Every sequence of the project, in the order of their tabs. tab: false = its tab was closed; it
// is kept, is listed in the Media tab, and opening it brings the tab back.
export function listSequences(): { id: string; name: string; open: boolean; tab: boolean; duration: number; clips: number; width: number; height: number; fps: number; usedIn: string[] }[] {
  const p = getState().project
  const open = openInfo(p).id
  return allSequences(p).map((s) => ({
    id: s.id,
    name: s.name,
    open: s.id === open,
    tab: !s.closed,
    duration: Math.round(sequenceDuration(s) * 1000) / 1000,
    clips: s.clips.length,
    width: s.settings.width,
    height: s.settings.height,
    fps: s.settings.fps,
    usedIn: sequencesUsing(p, s.id).map((x) => x.name)
  }))
}
// after another sequence has been opened: start at its beginning with nothing selected
function arrive(next: Project): void {
  engine.pause()
  commit(next)
  const tracks = next.tracks
  const has = (id: string, kind: 'video' | 'audio') => tracks.some((t) => t.id === id && t.kind === kind)
  const s = getState()
  setState({
    selection: [],
    moveClip: null,
    maskEdit: null,
    cutPreview: [],
    targets: { video: has(s.targets.video, 'video') ? s.targets.video : tracks.find((t) => t.kind === 'video')?.id || 'V1', audio: has(s.targets.audio, 'audio') ? s.targets.audio : tracks.find((t) => t.kind === 'audio')?.id || 'A1' }
  })
  engine.seek(0)
  window.dispatchEvent(new Event('vedit-timeline-home'))
}
// A new sequence, opened. Empty with the open one's size and frame rate (or width / height / fps),
// or with copy: true a copy of the open one to try another cut in.
export function newSequence(a: { name?: string; copy?: boolean; width?: number; height?: number; fps?: number } = {}): { id: string; name: string } {
  const p = withSequenceMedia(getState().project)
  const settings: Partial<ProjectSettings> = {}
  if (a.width !== undefined || a.height !== undefined) {
    if (!(Number(a.width) >= 16 && Number(a.height) >= 16)) throw new Error('Give both width and height (in pixels).')
    settings.width = Math.round(Number(a.width))
    settings.height = Math.round(Number(a.height))
  }
  if (a.fps !== undefined) {
    if (!(Number(a.fps) >= 1 && Number(a.fps) <= 240)) throw new Error('fps must be between 1 and 240.')
    settings.fps = Number(a.fps)
  }
  const r = withNewSequence(p, { name: a.name, copy: !!a.copy, settings })
  arrive(r.project)
  return { id: r.id, name: openInfo(r.project).name }
}
// Open another sequence (by id or name). The one that was open is kept as it is.
export function openSequence(a: { id?: string; name?: string } | string): { id: string; name: string } {
  const p = withSequenceMedia(getState().project) // (the open one's length is noted before it is put away)
  const ref = typeof a === 'string' ? a : a?.id || a?.name
  const s = findSequence(p, ref)
  if (!s) throw new Error(`No sequence called "${ref}". There are: ${allSequences(p).map((x) => x.name).join(', ')}`)
  if (s.id !== openInfo(p).id) arrive(withSequenceMedia(withOpenSequence(p, s.id)))
  return { id: s.id, name: s.name }
}
export function renameSequence(a: { id?: string; name: string }): { id: string; name: string } {
  const p = getState().project
  const s = a.id ? findSequence(p, a.id) : findSequence(p, openInfo(p).id)
  if (!s) throw new Error(`No sequence "${a.id}".`)
  const name = String(a?.name || '').trim()
  if (!name) throw new Error('A sequence needs a name.')
  if (allSequences(p).some((x) => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a sequence called "${name}".`)
  commit(withSequenceName(p, s.id, name))
  return { id: s.id, name }
}
// Close a sequence's tab (by id or name; without one, the open sequence's). The sequence is KEPT:
// it stays in the Media tab, and opening it there (or with openSequence) brings the tab back.
// Closing the open one opens the nearest sequence that still has a tab. One undo step.
export function closeSequence(a: { id?: string; name?: string } | string = {}): { closed: string; open: string } {
  const p = withSequenceMedia(getState().project)
  const ref = typeof a === 'string' ? a : a?.id || a?.name
  const s = ref ? findSequence(p, ref) : findSequence(p, openInfo(p).id)
  if (!s) throw new Error(`No sequence called "${ref}".`)
  const wasOpen = s.id === openInfo(p).id
  const next = withSequenceClosed(p, s.id)
  if (next !== p) {
    if (wasOpen) arrive(next)
    else commit(next)
  }
  status(`Closed the tab of "${s.name}". The sequence is kept: double-click it in the Media tab to open it again.`)
  return { closed: s.name, open: openInfo(next).name }
}
// Delete a sequence (its timeline; the media stays). Not the only one, and not one that is used inside another.
export function deleteSequence(a: { id?: string; name?: string } | string): { deleted: string; open: string } {
  const p = withSequenceMedia(getState().project)
  const ref = typeof a === 'string' ? a : a?.id || a?.name
  const s = findSequence(p, ref)
  if (!s) throw new Error(`No sequence called "${ref}".`)
  const wasOpen = s.id === openInfo(p).id
  const next = withoutSequence(p, s.id)
  if (wasOpen) arrive(next)
  else commit(next)
  return { deleted: s.name, open: openInfo(next).name }
}
// Put a whole sequence into the open one as a single clip (picture and sound), at `time` (default:
// the playhead). Without `track` / `audioTrack` it lands where there is room (V1 / A1 first) and
// replaces nothing; a track that is named gives way to it. It can then be trimmed, sized,
// coloured and so on like any clip; what is in it is edited by opening that sequence.
export function nestSequence(a: { sequence: string; time?: number; track?: string; audioTrack?: string }): { ids: string[]; duration: number } {
  const p = withSequenceMedia(getState().project)
  if (p !== getState().project) setLive(p)
  const s = findSequence(p, a?.sequence)
  if (!s) throw new Error(`No sequence called "${a?.sequence}". There are: ${allSequences(p).map((x) => x.name).join(', ')}`)
  const m = p.media.find((x) => x.sequenceId === s.id)
  if (!m) throw new Error('That is the only sequence: make another one first (newSequence).')
  if (!(m.duration > 0)) throw new Error(`"${s.name}" is empty: put something on its timeline first.`)
  const track = (ref: string | undefined, kind: 'video' | 'audio', dflt: string) => {
    if (ref === undefined) return dflt
    const t = p.tracks.find((x) => x.kind === kind && (x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase()))
    if (!t) throw new Error(`No ${kind} track called "${ref}".`)
    return t.id
  }
  // (a track that is named gives way; without one, nothing in the open sequence is replaced)
  const ids = place(m.id, a.time ?? getPlayhead().time, a.track === undefined ? undefined : track(a.track, 'video', 'V1'), a.audioTrack === undefined ? undefined : track(a.audioTrack, 'audio', 'A1'))
  return { ids, duration: m.duration }
}
// Group clips (ids, or the selection; a clip's own sound comes along) into a new sequence, which
// takes their place here as one clip. name: what to call it (default "Group 1", "Group 2", ...).
export function sequenceFromClips(a: { ids?: string[]; name?: string } = {}): { sequence: string; id: string; ids: string[] } {
  const s = getState()
  const want = a.ids?.length ? a.ids : s.selection
  if (!want.length) throw new Error('Select the clips to put in a sequence first (or pass ids).')
  const r = withSequenceFromClips(s.project, withLinks(s.project, want), a.name)
  const why = nestTrouble(r.project)
  if (why) throw new Error(why)
  commit(r.project)
  setState({ selection: r.ids })
  status(`Made the sequence "${r.name}" from ${want.length === 1 ? 'that clip' : 'those clips'}. Open its tab to change what is in it.`)
  return { sequence: r.name, id: r.sequenceId, ids: r.ids }
}
// For an export: sequences used inside the one being exported are made into video files first
// (the deepest first), and their stand-ins point at those files. The export then sees ordinary clips.
export async function renderNests(project: Project, files = new Map<string, string>(), depth = 0): Promise<Project> {
  const on = new Set(project.clips.filter((c) => !c.off).map((c) => c.mediaId))
  const nests = project.media.filter((m) => m.sequenceId && on.has(m.id))
  if (!nests.length) return project
  // (the preview shows MAX_NEST levels inside the open sequence; the export refuses what the preview cannot show)
  if (depth >= MAX_NEST) throw new Error(`Sequences are inside each other more than ${MAX_NEST} levels deep, which the editor cannot show. Open the deepest one and put its clips straight on the timeline of the one that holds it.`)
  let made = 0
  for (const [at, m] of nests.entries()) {
    const id = m.sequenceId!
    if (files.has(id)) continue
    const view = withOpenSequence(project, id)
    const inner = view === project ? null : await renderNests(view, files, depth + 1)
    if (!inner || projectDuration(inner) <= 0) {
      files.set(id, '') // nothing in it
      continue
    }
    const file = await window.api.nestPath(id)
    // (with many of them the person wants to know how far it is)
    status(`Preparing "${m.name}" (a sequence used inside this one${depth === 0 && nests.length > 1 ? `, ${at + 1} of ${nests.length}` : ''})…`)
    made++
    // (made with its see-through parts kept: the file gets a second picture that says how solid each point is)
    const out = { ...resolveExport({ ...EXPORT_PRESETS[0], format: 'mp4', width: 0, height: 0, fps: 0, quality: 'best', loudness: null }, inner.settings), seeThrough: true }
    await window.api.runExport(inner, file, null, await textImagesFor(inner), captionLayerFor(inner, null), null, out)
    files.set(id, file)
  }
  // (the line must not go on saying "Preparing…" when that is long over)
  if (depth === 0 && made) status(made === 1 ? 'The sequence used inside this one is ready.' : `The ${made} sequences used inside this one are ready.`)
  const empty = new Set(project.media.filter((m) => m.sequenceId && files.get(m.sequenceId) === '').map((m) => m.id))
  return {
    ...project,
    media: project.media.map((m) => (m.sequenceId && files.get(m.sequenceId) ? { ...m, path: files.get(m.sequenceId)!, matte: true } : m)),
    clips: project.clips.filter((c) => !empty.has(c.mediaId))
  }
}

// How clips mix with what is under them (ids, or the selection): "screen", "multiply", "overlay", ... or "normal".
export function setBlend(a: { ids?: string[]; mode: string }): { clips: number; mode: BlendMode } {
  const s = getState()
  const p = s.project
  const def = findBlend(a?.mode)
  if (!def) throw new Error(`No blend mode called "${a?.mode}". There are: ${BLEND_MODES.map((b) => b.name).join(', ')}`)
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = p.clips.filter((c) => (a.ids?.length ? a.ids : s.selection).includes(c.id) && video.has(c.trackId) && c.kind !== 'adjust')
  if (!targets.length) throw new Error('No video, picture, title or shape clip for a blend mode: pass ids, or select one first.')
  commit(withBlend(p, new Set(targets.map((c) => c.id)), def.id))
  return { clips: targets.length, mode: def.id }
}
export const listBlendModes = (): { id: string; name: string; what: string }[] => BLEND_MODES.map((b) => ({ id: b.id, name: b.name, what: b.what }))
// The mask of clips (ids, or the selection): the part of them that shows. shape "rect" or "ellipse"
// ("none" or off: true takes the mask off). x, y: its centre; w, h: its size; all as fractions of the
// clip's own picture (for a title, a shape and an adjustment layer: of the frame). rotation in degrees,
// round 0..1 (rectangle corners), feather = how soft the edge is (percent of the picture's height),
// invert: show everything except the shape. Only what is passed changes.
export function setMask(a: { ids?: string[]; shape?: string; x?: number; y?: number; w?: number; h?: number; rotation?: number; round?: number; feather?: number; invert?: boolean; off?: boolean; points?: number[][]; smooth?: boolean; scope?: string }): { clips: number; mask: ClipMask | null } {
  const s = getState()
  const p = s.project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = p.clips.filter((c) => (a?.ids?.length ? a.ids : s.selection).includes(c.id) && video.has(c.trackId))
  if (!targets.length) throw new Error('No clip for a mask: pass ids, or select a clip on a video track first.')
  const ids = new Set(targets.map((c) => c.id))
  const shape = a.shape === undefined ? undefined : String(a.shape).toLowerCase()
  let next: Project
  if (a.off || shape === 'none' || shape === 'off') next = withMask(p, ids, null)
  else {
    const patch: Partial<ClipMask> = {}
    if (shape !== undefined) {
      if (shape === 'rect' || shape === 'rectangle' || shape === 'box') patch.shape = 'rect'
      else if (shape === 'ellipse' || shape === 'circle' || shape === 'oval') patch.shape = 'ellipse'
      else if (shape === 'path' || shape === 'drawn' || shape === 'draw' || shape === 'polygon' || shape === 'free') patch.shape = 'path'
      else throw new Error(`No mask shape called "${a.shape}". There are: rect, ellipse, path (drawn: give its corners as points), and none to take the mask off.`)
    }
    for (const key of ['x', 'y', 'w', 'h', 'rotation', 'round', 'feather'] as const) {
      if (a[key] === undefined) continue
      if (!Number.isFinite(Number(a[key]))) throw new Error(`setMask: "${key}" must be a number.`)
      patch[key] = clampTo(Number(a[key]), ...MASK_LIMITS[key], 0)
    }
    if (a.invert !== undefined) patch.invert = !!a.invert
    if (a.smooth !== undefined) patch.smooth = !!a.smooth
    if (a.scope !== undefined) {
      // what the mask does: cut the clip to the shape, or keep the clip's effects to the shape
      const sc = String(a.scope).toLowerCase()
      if (sc === 'effects' || sc === 'effect' || sc === 'change') patch.scope = 'effects'
      else if (sc === 'cut' || sc === 'show') patch.scope = undefined
      else throw new Error('setMask: scope is "cut" (only the shape shows) or "effects" (the whole clip shows; its blur, sharpen, color and LUTs apply only inside the shape).')
    }
    if (a.points !== undefined) {
      // a drawn shape: its corners, in order, as fractions of the picture
      const pts = cleanPoints(a.points)
      if (!pts) throw new Error('setMask: "points" must be at least three corners, each [x, y] as fractions of the picture (0..1).')
      patch.points = pts
      patch.shape = 'path'
    }
    next = withMask(p, ids, patch)
  }
  commit(next)
  return { clips: targets.length, mask: next.clips.find((c) => c.id === targets[0].id)?.mask || null }
}
// ---------------- an effect on only part of the picture, in one click ----------------
// "Blur the edges", "Darken the edges" (a vignette), "Blur one spot" (a face, a number plate).
// Each gives the clip a mask that LIMITS ITS EFFECTS (see shared/mask.ts: scope 'effects') if it
// has none yet, and the effect itself; from there the shape is moved in the picture like any mask,
// and the amount is the ordinary Blur or Exposure slider. A clip that already has such a mask
// keeps its shape and only gets the effect added.
export const AREA_EFFECTS: { id: 'blurEdges' | 'darkenEdges' | 'blurSpot'; name: string; what: string }[] = [
  { id: 'blurEdges', name: 'Blur the edges', what: 'The middle stays sharp and the edges go soft: an oval around the middle, with the blur outside it.' },
  { id: 'darkenEdges', name: 'Darken the edges', what: 'A vignette: the edges get darker, which draws the eye to the middle.' },
  { id: 'blurSpot', name: 'Blur one spot', what: 'Hides one thing (a face, a number plate): an oval you drag over it, with the blur inside. It can follow the thing with "Make it move over time".' }
]
export function areaEffect(a: { ids?: string[]; kind: string }): { clips: number; kind: string; mask: ClipMask | null } {
  const kind = AREA_EFFECTS.find((k) => k.id.toLowerCase() === String(a?.kind || '').toLowerCase() || k.name.toLowerCase() === String(a?.kind || '').toLowerCase())
  if (!kind) throw new Error(`areaEffect needs a kind: ${AREA_EFFECTS.map((k) => `"${k.id}"`).join(', ')}.`)
  const s = getState()
  const video = new Set(s.project.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = s.project.clips.filter((c) => (a.ids?.length ? a.ids : s.selection).includes(c.id) && video.has(c.trackId) && !isDrawn(c))
  if (!targets.length) throw new Error('Select a video clip or a picture first (or pass ids).')
  if (targets.some((c) => c.mask && !limitsEffects(c.mask)))
    throw new Error('This clip already has a mask that cuts it to a shape, and a clip has one mask. Either switch that mask to "Change only this part" (Mask section), or put the effect on an adjustment layer above the clip.')
  let p = s.project
  for (const c of targets) {
    const one = new Set([c.id])
    if (!c.mask)
      p = withMask(p, one, kind.id === 'blurSpot' ? { shape: 'ellipse', x: 0.5, y: 0.5, w: 0.3, h: 0.3, feather: 3, invert: false, scope: 'effects' } : { shape: 'ellipse', x: 0.5, y: 0.5, w: 0.8, h: 0.8, feather: 10, invert: true, scope: 'effects' })
    if (kind.id === 'darkenEdges') p = withClipColor(p, one, { ...NEUTRAL_COLOR, ...(c.color || {}), exposure: Math.min(c.color?.exposure ?? 0, -0.8) })
    else p = withFx(p, one, { blur: Math.max(c.fx?.blur || 0, kind.id === 'blurSpot' ? 4 : 2) })
  }
  commit(p)
  // (the shape can be dragged in the picture straight away: for that the clip has to be the selected one)
  setState({ ...(getState().selection.includes(targets[0].id) ? {} : { selection: withLinks(getState().project, [targets[0].id]) }), maskEdit: targets[0].id, moveClip: null })
  status(
    kind.id === 'blurSpot'
      ? 'One spot is blurred. Drag the dashed oval in the picture over what should be hidden; the Blur slider sets how strongly.'
      : `${kind.name}: done. Drag the dashed oval in the picture to move or resize the part that stays as it is; the ${kind.id === 'darkenEdges' ? 'Exposure' : 'Blur'} slider sets how strongly.`
  )
  return { clips: targets.length, kind: kind.id, mask: getState().project.clips.find((c) => c.id === targets[0].id)?.mask || null }
}

// An adjustment layer: a clip on a free video track above everything at that time (or on `track`),
// whose colour and effects apply to all the pictures under it for as long as it lasts.
// look / color / blur / sharpen set it up in one go; amount (0..1) is how strongly it shows.
export function addAdjustment(a: { time?: number; duration?: number; track?: string; look?: string; color?: Partial<ClipColor>; blur?: number; sharpen?: number; amount?: number } = {}): string {
  const s = getState()
  const time = a.time ?? getPlayhead().time
  const duration = clampTo(a.duration ?? 5, 1 / s.project.settings.fps, 36000, 5)
  let trackId: string | undefined
  if (a.track) {
    const t = s.project.tracks.find((x) => x.kind === 'video' && (x.id === a.track || x.name.toLowerCase() === String(a.track).toLowerCase()))
    if (!t) throw new Error(`No video track called "${a.track}".`)
    trackId = t.id
  }
  const r = addAdjustClip(s.project, time, duration, trackId)
  const before = s.project
  setLive(r.project)
  setState({ selection: [r.id] })
  try {
    if (a.look !== undefined || a.color) setClipColor({ ids: [r.id], look: a.look, color: a.color })
    if (a.blur !== undefined || a.sharpen !== undefined) setEffects({ ids: [r.id], blur: a.blur, sharpen: a.sharpen })
    if (a.amount !== undefined) setLive(withAdjustAmount(getState().project, new Set([r.id]), a.amount))
  } catch (e) {
    setLive(before)
    throw e
  }
  commit(getState().project, before)
  setState({ sideTab: 'clip' })
  return r.id
}
// How strongly adjustment layers show: 1 = fully, 0.5 = half way between untouched and adjusted.
export function setAdjustment(a: { ids?: string[]; amount: number }): { clips: number; amount: number } {
  const s = getState()
  const targets = s.project.clips.filter((c) => (a.ids?.length ? a.ids : s.selection).includes(c.id) && c.kind === 'adjust')
  if (!targets.length) throw new Error('No adjustment layer: pass ids, or select one first.')
  const amount = clampTo(a.amount, 0, 1, 1)
  commit(withAdjustAmount(s.project, new Set(targets.map((c) => c.id)), amount))
  return { clips: targets.length, amount }
}

// ---- position, size, crop, fades, dissolves ----
function targetClips(ids?: string[]): string[] {
  const s = getState()
  const want = ids?.length ? withLinks(s.project, ids) : s.selection
  const have = new Set(s.project.clips.map((c) => c.id))
  return want.filter((id) => have.has(id))
}

// Where video / picture clips sit in the frame. x, y: centre (0..1 of the frame, 0.5 = middle). scale: 1 = fits
// inside the frame. crop: part cut off each side (0..1). fit: "fill" = no bars, "fit" = whole picture, "real" = the file's
// own pixels, one for one (a file bigger than the frame then looks zoomed in). reset: back to normal.
export function setTransform(a: {
  ids?: string[]
  x?: number
  y?: number
  scale?: number
  opacity?: number
  rotation?: number
  flipH?: boolean
  flipV?: boolean
  crop?: { left?: number; right?: number; top?: number; bottom?: number }
  fit?: 'fit' | 'fill' | 'real'
  reset?: boolean
}): { clips: number; transform: Transform | null } {
  const p = getState().project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const targets = p.clips.filter((c) => targetClips(a.ids).includes(c.id) && video.has(c.trackId) && !isDrawn(c))
  if (!targets.length) throw new Error('No video or picture clip to place: pass ids, or select a clip first.')
  if (a.reset) {
    commit(withTransform(p, new Set(targets.map((c) => c.id)), null))
    return { clips: targets.length, transform: null }
  }
  const patch: Partial<Transform> = {}
  if (a.x !== undefined) patch.x = clampTo(a.x, -1, 2, 0.5)
  if (a.y !== undefined) patch.y = clampTo(a.y, -1, 2, 0.5)
  if (a.scale !== undefined) patch.scale = clampTo(a.scale, 0.02, 20, 1)
  if (a.opacity !== undefined) patch.opacity = clampTo(a.opacity, 0, 1, 1)
  if (a.rotation !== undefined) patch.rotation = clampTo(a.rotation, -36000, 36000, 0)
  if (a.flipH !== undefined) patch.flipH = !!a.flipH
  if (a.flipV !== undefined) patch.flipV = !!a.flipV
  if (a.crop) {
    if (a.crop.left !== undefined) patch.cropL = clampTo(a.crop.left, 0, 0.95, 0)
    if (a.crop.right !== undefined) patch.cropR = clampTo(a.crop.right, 0, 0.95, 0)
    if (a.crop.top !== undefined) patch.cropT = clampTo(a.crop.top, 0, 0.95, 0)
    if (a.crop.bottom !== undefined) patch.cropB = clampTo(a.crop.bottom, 0, 0.95, 0)
  }
  let next = withTransform(p, new Set(targets.map((c) => c.id)), patch)
  if (a.fit) {
    // per clip, since clips of different shapes need different sizes to fill the frame
    const { width: W, height: H } = p.settings
    for (const c of targets) {
      const m = p.media.find((x) => x.id === c.mediaId)
      if (!m?.width || !m.height) continue
      const scale = a.fit === 'fill' ? fillScale(W, H, m.width, m.height) : a.fit === 'real' ? sizeFacts(W, H, m.width, m.height).real : 1
      next = withTransform(next, new Set([c.id]), { x: 0.5, y: 0.5, scale: Math.round(scale * 10000) / 10000 })
    }
  }
  commit(next)
  const first = next.clips.find((c) => c.id === targets[0].id)
  return { clips: targets.length, transform: first?.transform || { ...NEUTRAL_TRANSFORM } }
}

// How big a clip's file really is against the frame (see sizeFacts in shared/motion.ts): what the
// Clip tab shows under "Place and size". shownAt: 1 = one pixel of the file is one pixel of the
// frame; below 1 the file has detail to spare. sharpUpTo: the scale to stay under (setTransform
// scale) before the picture is being enlarged and starts to look soft.
export function getClipSize(a: { id?: string } = {}): { id: string; source: { width: number; height: number }; frame: { width: number; height: number }; scale: number; shownAt: number; sharpUpTo: number; enlarged: boolean } {
  const s = getState()
  const p = s.project
  const c = p.clips.find((x) => x.id === (a.id || s.selection[0]))
  if (!c) throw new Error('No clip: pass id, or select one.')
  const m = p.media.find((x) => x.id === c.mediaId)
  if (isDrawn(c) || !m?.width || !m.height) throw new Error('That clip has no picture file with a size (a title, a shape, an adjustment layer or sound).')
  const { width: W, height: H } = p.settings
  const scale = transformAt(c, getPlayhead().time).scale
  const f = sizeFacts(W, H, m.width, m.height, scale)
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  return { id: c.id, source: { width: m.width, height: m.height }, frame: { width: W, height: H }, scale: r3(scale), shownAt: r3(f.shown), sharpUpTo: r3(f.real), enlarged: f.shown > 1.001 }
}

// Where a clip on the timeline comes from: its file in the Media tab, selected, its folder opened
// and scrolled into view (Premiere: "Reveal in Project"). id: a clip (default: the selected one),
// or media: a file by id or name. A title, shape or adjustment layer has no file.
export function showInMedia(a: { id?: string; media?: string } = {}): { media: string; name: string; folder: string | null } {
  const s = getState()
  const p = s.project
  let m = a.media ? p.media.find((x) => x.id === a.media) || p.media.find((x) => x.name.toLowerCase() === String(a.media).toLowerCase()) : undefined
  if (a.media && !m) throw new Error(`No file "${a.media}" in the Media tab.`)
  if (!m) {
    const c = p.clips.find((x) => x.id === (a.id || s.selection[0]))
    if (!c) throw new Error('No clip: pass id, or select one on the timeline.')
    if (isDrawn(c)) throw new Error('That clip is drawn by the editor (a title, a shape or an adjustment layer): it has no file in the Media tab.')
    m = p.media.find((x) => x.id === c.mediaId)
    if (!m) throw new Error('The file of that clip is not in the Media tab any more.')
  }
  setState({ sideTab: 'media', mediaReveal: { id: m.id, tick: (s.mediaReveal?.tick || 0) + 1 } })
  return { media: m.id, name: m.name, folder: (p.bins || []).find((b) => b.id === m!.binId)?.name || null }
}

// How closely the program monitor looks at the frame (see shared/view.ts). A view aid for the
// person at the screen: it changes nothing in the video or the export, and the frames an AI asks
// for (getFrame) are always the whole frame. zoom: "fit" (the whole frame, the default) or a
// number, 1 = one pixel of the frame is one pixel of the screen (100%), 2 = 200%. x, y: the point
// of the frame (0..1) that sits in the middle of the monitor.
export function setProgramView(a: { zoom?: 'fit' | number | null; x?: number; y?: number } | 'fit' | null = {}): { zoom: number | 'fit'; x: number; y: number } {
  const want = a === 'fit' || a === null ? { zoom: 'fit' as const } : a
  const now = getState().programView
  if (want.zoom === 'fit' || want.zoom === null || (want.zoom === undefined && !now && want.x === undefined && want.y === undefined)) {
    setState({ programView: null })
    return { zoom: 'fit', x: 0.5, y: 0.5 }
  }
  let zoom = want.zoom === undefined ? now?.zoom ?? 1 : Number(want.zoom)
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error(`zoom is "fit" or a number: 1 = 100% (one pixel of the frame is one pixel of the screen), from ${VIEW_MIN} to ${VIEW_MAX}.`)
  if (zoom > VIEW_MAX && zoom <= VIEW_MAX * 100) zoom = zoom / 100 // (200 meant as a percent)
  const view: View = tidyView({ zoom, x: want.x === undefined ? now?.x ?? 0.5 : Number(want.x), y: want.y === undefined ? now?.y ?? 0.5 : Number(want.y) })
  setState({ programView: view })
  return view
}

// ---------------- sound ----------------
// The audio clips a sound command is about: the ones in ids (their linked sound included), or the selection.
function soundClips(ids?: string[]): Clip[] {
  const p = getState().project
  const audio = new Set(p.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const want = new Set(targetClips(ids))
  return p.clips.filter((c) => want.has(c.id) && audio.has(c.trackId) && !c.freeze)
}
// One clip louder or quieter as a whole: its plain volume, and its volume keyframes with it.
function withGain(c: Clip, volume: number): Clip {
  const v = Math.round(Math.max(0, Math.min(MAX_GAIN, volume)) * 10000) / 10000
  const next: Clip = { ...c, volume: v }
  const keys = c.keys?.volume
  if (keys?.length && c.volume > 0) {
    const k = v / c.volume
    next.keys = { ...c.keys, volume: keys.map((x) => ({ ...x, v: Math.round(Math.max(0, Math.min(MAX_GAIN, x.v * k)) * 10000) / 10000 })) }
  }
  return next
}
// Volume of audio clips. db: decibels (0 = as recorded, -6 = half, +6 = double, at most +12); or volume: 1 = as recorded.
// A clip with volume keyframes moves as a whole: every keyframe goes up or down by the same amount.
export function setVolume(a: { ids?: string[]; db?: number; volume?: number }): { clips: number; db: number | null } {
  const targets = soundClips(a.ids)
  if (!targets.length) throw new Error('No audio clip: pass ids, or select a clip with sound first.')
  if (a.db === undefined && a.volume === undefined) throw new Error('Give db (0 = as recorded) or volume (1 = as recorded).')
  const v = a.db !== undefined ? fromDb(clampTo(a.db, -100, 12, 0)) : clampTo(a.volume, 0, MAX_GAIN, 1)
  const ids = new Set(targets.map((c) => c.id))
  const p = getState().project
  commit({ ...p, clips: p.clips.map((c) => (ids.has(c.id) ? withGain(c, v) : c)) })
  return { clips: ids.size, db: v > 0 ? Math.round(toDb(v) * 10) / 10 : null }
}

// Ducking: these clips (music) drop while somebody talks and come back afterwards. It writes ordinary
// volume keyframes, replacing the ones the clip had. amount: dB down (default -12). fade: seconds to
// drop and return (0.4). gap: pauses shorter than this stay down (1). under: the audio tracks the voice
// is on ("A1"); left out, it uses the transcribed clips on other tracks, or every other clip when
// nothing is transcribed. off: true takes the ducking away again.
export function duck(a: { ids?: string[]; amount?: number; fade?: number; gap?: number; under?: string[]; off?: boolean } = {}): { clips: number; stretches: number; keyframes: number; from: string } {
  const p = getState().project
  const targets = soundClips(a.ids)
  if (!targets.length) throw new Error('No audio clip to duck: pass ids, or select the music clip first.')
  const ids = new Set(targets.map((c) => c.id))
  if (a.off) {
    commit(withDuck(p, ids, null).project)
    return { clips: ids.size, stretches: 0, keyframes: 0, from: 'none' }
  }
  const old = targets.find((c) => c.duck)?.duck
  const settings = cleanDuck({ ...DEFAULT_DUCK, ...(old || {}), ...(a.amount !== undefined ? { amount: -Math.abs(a.amount) } : {}), ...(a.fade !== undefined ? { fade: a.fade } : {}), ...(a.gap !== undefined ? { gap: a.gap } : {}) })
  if (a.under !== undefined) {
    const tracks = a.under.map((name) => p.tracks.find((t) => t.kind === 'audio' && (t.id === name || t.name.toLowerCase() === String(name).toLowerCase()))?.id)
    if (tracks.some((t) => !t)) throw new Error(`No audio track called ${a.under.join(', ')}. There are: ${p.tracks.filter((t) => t.kind === 'audio').map((t) => t.name).join(', ')}`)
    if (tracks.length) settings.under = tracks as string[]
    else delete settings.under
  }
  const r = withDuck(p, ids, settings)
  if (!r.ranges.length) throw new Error('Found nobody talking to duck under. Put the voice on another audio track than the music (or name its track with "under"), and make sure that track is not muted.')
  if (!r.keys) throw new Error('The talking does not overlap these clips, so there is nothing to duck.')
  commit(r.project)
  return { clips: ids.size, stretches: r.ranges.length, keyframes: r.keys, from: r.from === 'words' ? 'the spoken words (transcript)' : 'where the other clips are' }
}

export interface ClipLoudness {
  id: string
  name: string
  lufs: number | null // as it plays now, with the clip's volume (null = silent or too short to measure)
  peak: number | null
  keyframed?: true // its volume changes over time: the numbers are for its plain volume
  sides?: [number | null, number | null] // the level of the left and the right side of the recording itself, in dB (null = silent)
  onlyOn?: 'left' | 'right' // the recording's sound is on one side only (see setChannels)
}
const r1 = (x: number) => Math.round(x * 10) / 10
async function rawLoudness(c: Clip): Promise<Loudness> {
  const m = getState().project.media.find((x) => x.id === c.mediaId)
  if (!m) throw new Error('The clip has no media file.')
  if (m.sequenceId) throw new Error('This clip is a whole sequence: open that sequence to measure its sound.')
  // (a clip with noise reduction is measured cleaned, as it plays)
  const file = c.denoise ? await whenClean(m.path, c.denoise).catch(() => m.path) : m.path
  // (a clip that plays backwards: the stretch of the file it uses is as loud backwards as forwards)
  return window.api.measureFile(file, fileIn(c, m), sourceOffset(c, c.duration), c.channels)
}
// How loud audio clips are (LUFS, the measure streaming services use; and the highest peak in dB).
export async function measureLoudness(a: { ids?: string[] } = {}): Promise<{ clips: ClipLoudness[] }> {
  const targets = soundClips(a.ids)
  if (!targets.length) throw new Error('No audio clip: pass ids, or select a clip with sound first.')
  const media = getState().project.media
  const out: ClipLoudness[] = []
  for (const c of targets) {
    const raw = await rawLoudness(c)
    const g = c.volume > 0 ? toDb(c.volume) : -Infinity
    out.push({
      id: c.id,
      name: c.name || media.find((m) => m.id === c.mediaId)?.name || '',
      lufs: raw.lufs !== null && isFinite(g) ? r1(raw.lufs + g) : null,
      peak: raw.peak !== null && isFinite(g) ? r1(raw.peak + g) : null,
      ...(c.keys?.volume?.length ? { keyframed: true as const } : {}),
      ...(raw.sides ? { sides: raw.sides } : {}),
      ...(oneSided(raw.sides) ? { onlyOn: oneSided(raw.sides)! } : {})
    })
  }
  return { clips: out }
}
// Bring audio clips to one loudness (target in LUFS, default -14) by changing each clip's volume.
// A clip is never pushed past the ceiling (its peaks stay at -1 dB or lower) or past +12 dB: "limited" says so.
export async function matchLoudness(a: { ids?: string[]; target?: number } = {}): Promise<{ target: number; clips: { id: string; name: string; before: number | null; after: number | null; db: number | null; limited?: true; skipped?: string }[] }> {
  const target = clampTo(a.target, -40, -5, -14)
  const targets = soundClips(a.ids)
  if (!targets.length) throw new Error('No audio clip: pass ids, or select a clip with sound first.')
  const media = getState().project.media
  const report: { id: string; name: string; before: number | null; after: number | null; db: number | null; limited?: true; skipped?: string }[] = []
  const gains = new Map<string, number>()
  for (const c of targets) {
    const name = c.name || media.find((m) => m.id === c.mediaId)?.name || ''
    const raw = await rawLoudness(c)
    if (raw.lufs === null) {
      report.push({ id: c.id, name, before: null, after: null, db: null, skipped: 'silent, or too short to measure' })
      continue
    }
    let db = target - raw.lufs
    let limited = false
    const room = raw.peak !== null ? -1 - raw.peak : 12
    if (db > room) {
      db = room
      limited = true
    }
    if (db > 12) {
      db = 12
      limited = true
    }
    gains.set(c.id, fromDb(db))
    const before = c.volume > 0 ? r1(raw.lufs + toDb(c.volume)) : null
    report.push({ id: c.id, name, before, after: r1(raw.lufs + db), db: r1(db), ...(limited ? { limited: true as const } : {}) })
  }
  if (gains.size) {
    const p = getState().project
    commit({ ...p, clips: p.clips.map((c) => (gains.has(c.id) ? withGain(c, gains.get(c.id)!) : c)) })
  }
  return { target, clips: report }
}
// How loud the whole mix would export (or a range of it): everything that plays together, with
// volumes, fades and ducking. range: 'all' (default), 'inout', or {start, end}.
export async function measureMix(a: { range?: 'all' | 'inout' | ExportRange } = {}): Promise<Loudness & { seconds: number; note: string }> {
  const project = getState().project
  const want = a.range ?? 'all'
  let range: ExportRange | null = null
  if (want === 'inout') {
    range = rangeOf(project)
    if (!range) throw new Error('No In/Out range is marked.')
  } else if (want !== 'all') range = { start: Number(want.start), end: Number(want.end) }
  const m = await window.api.measureMix(project, range)
  const note =
    m.lufs === null
      ? 'The mix is silent.'
      : `${m.peak !== null && m.peak > -0.5 ? 'It touches the ceiling and may distort: lower the loudest clips, or export with a loudness target (that adds a ceiling). ' : ''}Social video is usually delivered at about -14 LUFS; this is ${Math.abs(r1(m.lufs + 14))} ${m.lufs > -14 ? 'louder' : 'quieter'}.`
  return { ...m, lufs: m.lufs === null ? null : r1(m.lufs), note }
}
// What the level meters show right now (only while it plays): {l, r} in dB below the ceiling.
export const getLevels = () => engine.levels()

// Fade in / fade out (seconds, 0 = none) of the picture and the sound, and the volume (1 = normal).
export function setFades(a: { ids?: string[]; fadeIn?: number; fadeOut?: number; volume?: number }): { clips: number } {
  const ids = targetClips(a.ids)
  if (!ids.length) throw new Error('No clip to fade: pass ids, or select a clip first.')
  const patch: { fadeIn?: number; fadeOut?: number; volume?: number } = {}
  if (a.fadeIn !== undefined) patch.fadeIn = clampTo(a.fadeIn, 0, 60, 0)
  if (a.fadeOut !== undefined) patch.fadeOut = clampTo(a.fadeOut, 0, 60, 0)
  if (a.volume !== undefined) patch.volume = clampTo(a.volume, 0, 4, 1)
  commit(withFades(getState().project, new Set(ids), patch))
  return { clips: ids.length }
}

// Cross dissolve between a clip and the one right before it on the same track (linked sound cross fades too).
// With ids (or a selection) it goes on the start of those clips; otherwise on the cut nearest `at` (default: the
// playhead). duration 0 removes it. Reports how long each blend really is: it needs spare footage beyond the cut.
export function setDissolve(a: { ids?: string[]; at?: number; duration?: number } = {}): { cuts: number; lengths: number[]; note?: string } {
  const s = getState()
  const p = s.project
  const duration = clampTo(a.duration ?? 1, 0, 10, 1)
  const hasPrev = (id: string) => {
    const c = p.clips.find((x) => x.id === id)!
    return p.clips.some((x) => x.trackId === c.trackId && Math.abs(x.start + x.duration - c.start) < 1e-4)
  }
  let ids = targetClips(a.ids).filter(hasPrev)
  if (!ids.length && !a.ids?.length) {
    // the cut nearest the playhead, on every track that is not locked
    const at = a.at ?? getPlayhead().time
    const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id))
    const starts = p.clips.filter((c) => !locked.has(c.trackId) && hasPrev(c.id))
    const nearest = starts.reduce((best, c) => (Math.abs(c.start - at) < Math.abs(best - at) ? c.start : best), Infinity)
    if (Math.abs(nearest - at) <= 1.5) ids = starts.filter((c) => Math.abs(c.start - nearest) < 1e-4).map((c) => c.id)
  }
  if (!ids.length) throw new Error('No cut to dissolve: select the clip that comes after the cut (it must touch the clip before it), or park the playhead on a cut.')
  const next = withFades(p, new Set(ids), { dissolve: duration })
  commit(next)
  const blends = clipBlends(next)
  const lengths = ids.map((id) => Math.round((blends.get(id)?.inLen || 0) * 100) / 100)
  const short = duration > 0 && lengths.some((l) => l < duration - 0.05)
  const res = { cuts: new Set(ids.map((id) => next.clips.find((c) => c.id === id)!.start.toFixed(4))).size, lengths }
  if (duration > 0) status(short ? `Dissolve added, shorter than asked (${Math.min(...lengths).toFixed(2)}s): there is not enough spare footage beyond the cut. Trim the clips back a little for a longer one.` : `Cross dissolve added (${duration.toFixed(2)}s)`)
  return short ? { ...res, note: 'Shorter than asked: a dissolve uses spare footage beyond the cut on both clips. Trim the clip ends back for a longer one.' } : res
}

// ---- transitions ----
export const listTransitions = () => TRANSITIONS.map((t) => ({ kind: t.id, name: t.name, what: t.what, directions: t.dirs?.map((d) => d.id) || [], softEdge: !!t.soft }))
// The transition on a cut: its kind ("dissolve", "dipBlack", "dipWhite", "wipe", "push", "circle", "zoom"),
// its direction (wipe / push: "left", "right", "up", "down"; circle: "open", "close"), a soft edge
// (wipe), and its length in seconds. ids: the clips AFTER the cut; without ids, the cut nearest
// "at" (default: the playhead). A cut with no transition yet gets one second. duration 0 takes it off.
export function setTransition(a: { ids?: string[]; at?: number; kind?: string; dir?: string; soft?: boolean; duration?: number } = {}): { cuts: number; transition: string; lengths: number[]; note?: string } {
  const s = getState()
  const p = s.project
  const hasPrev = (id: string) => {
    const c = p.clips.find((x) => x.id === id)!
    return p.clips.some((x) => x.trackId === c.trackId && Math.abs(x.start + x.duration - c.start) < 1e-4)
  }
  let ids = targetClips(a.ids).filter(hasPrev)
  if (!ids.length && !a.ids?.length) {
    const at = a.at ?? getPlayhead().time
    const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id))
    const starts = p.clips.filter((c) => !locked.has(c.trackId) && hasPrev(c.id))
    const nearest = starts.reduce((best, c) => (Math.abs(c.start - at) < Math.abs(best - at) ? c.start : best), Infinity)
    if (Math.abs(nearest - at) <= 1.5) ids = starts.filter((c) => Math.abs(c.start - nearest) < 1e-4).map((c) => c.id)
  }
  if (!ids.length) throw new Error('No cut for a transition: select the clip that comes after the cut (it must touch the clip before it), or park the playhead on a cut.')
  let kind: Transition['kind'] | undefined
  if (a.kind !== undefined) {
    const def = findTransition(a.kind)
    if (!def) throw new Error(`No transition called "${a.kind}". There are: ${TRANSITIONS.map((t) => t.id).join(', ')}`)
    kind = def.id
  }
  const set = new Set(ids)
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  let shown: Transition = { kind: 'dissolve' }
  const next: Project = {
    ...p,
    clips: p.clips.map((c) => {
      if (!set.has(c.id)) return c
      const out: Clip = { ...c }
      const length = a.duration !== undefined ? clampTo(a.duration, 0, 10, 1) : c.dissolve || 1
      if (length > 0) out.dissolve = length
      else delete out.dissolve
      if (video.has(c.trackId)) {
        const t = cleanTransition({ ...(c.transition || {}), ...(kind ? { kind } : {}), ...(a.dir !== undefined ? { dir: a.dir as Transition['dir'] } : {}), ...(a.soft !== undefined ? { soft: !!a.soft } : {}) })
        if (a.dir !== undefined && t.dir !== a.dir) throw new Error(`"${transitionLabel({ kind: t.kind })}" does not go "${a.dir}". It can go: ${TRANSITIONS.find((x) => x.id === t.kind)?.dirs?.map((d) => d.id).join(', ') || 'no direction'}`)
        if (isPlainDissolve(t) || length <= 0) delete out.transition
        else out.transition = t
        shown = t
      }
      return out
    })
  }
  commit(next)
  const blends = clipBlends(next)
  const lengths = ids.map((id) => Math.round((blends.get(id)?.inLen || 0) * 100) / 100)
  const asked = a.duration ?? Math.max(...ids.map((id) => next.clips.find((c) => c.id === id)?.dissolve || 0))
  const short = asked > 0 && lengths.some((l) => l < asked - 0.05)
  const res = { cuts: new Set(ids.map((id) => next.clips.find((c) => c.id === id)!.start.toFixed(4))).size, transition: transitionLabel(shown), lengths }
  status(a.duration === 0 ? 'Transition removed' : `${transitionLabel(shown)}${short ? `, shorter than asked (${Math.min(...lengths).toFixed(2)}s): not enough spare footage beyond the cut` : ''}`)
  return short ? { ...res, note: 'Shorter than asked: a transition uses spare footage beyond the cut on both clips. Trim the clip ends back for a longer one.' } : res
}

// ---- keyframes ----
const EASE_IDS: Ease[] = ['linear', 'in', 'out', 'inout', 'hold', 'in3', 'out3', 'inout3']
export const KEY_RANGE: Record<KeyProp, [number, number]> = { x: [-2, 3], y: [-2, 3], scale: [0, 20], opacity: [0, 1], volume: [0, 4], rotation: [-36000, 36000], w: [0, 4], h: [0, 4], maskX: [-0.5, 1.5], maskY: [-0.5, 1.5], maskW: [0.01, 3], maskH: [0.01, 3], maskTurn: [-3600, 3600], maskSoft: [0, 30], speed: [0.1, 16] }
// (a 3D shot's dotted names have their limits in shared/scene.ts)
export const keyRange = (prop: KeyProp): [number, number] => (isSceneKeyProp(prop) ? sceneKeyRange(prop) : KEY_RANGE[prop])
// the clips a keyframe command is about: picture properties go on video-track clips, volume on audio clips
function keyTargets(prop: KeyProp, ids?: string[]): string[] {
  const s = getState()
  const p = s.project
  if (isSceneKeyProp(prop)) {
    // a 3D shot's camera ("cam.orbit") or one of its subjects ("s1.x")
    const want = targetClips(ids)
    const shots = p.clips.filter((c) => want.includes(c.id) && c.kind === 'scene' && c.scene)
    if (!shots.length) throw new Error(`"${prop}" is a setting of a 3D shot: pass the id of one, or select one first.`)
    const out = shots.filter((c) => sceneKeyOf(c.scene, prop)).map((c) => c.id)
    if (!out.length) throw new Error(`That 3D shot has nothing called "${prop}". The camera's are ${CAM_FIELDS.map((f) => `cam.${f}`).join(', ')}; a subject's are <its id>.x, .y, .z, .turn, .size (getScene lists the ids).`)
    return out
  }
  if (!KEY_PROPS.includes(prop)) throw new Error(`"${prop}" cannot be animated. These can: x, y, scale, opacity, rotation (pictures, titles, shapes), w, h (shapes), volume (sound), and for a clip's mask: maskX, maskY, maskW, maskH, maskTurn, maskSoft; and speed (video and sound clips).`)
  const audio = new Set(p.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const want = targetClips(ids)
  const shapeOnly = prop === 'w' || prop === 'h'
  const maskOnly = isMaskKeyProp(prop)
  // (speed: clips that play a file, picture or sound; its own sound always follows a clip, see withKeys)
  const plays = (c: Clip) => !isDrawn(c) && !c.freeze && p.media.find((m) => m.id === c.mediaId)?.kind !== 'image'
  // (a 3D shot fills the frame and is moved through its camera: of the plain settings only its mask's can be animated)
  const plain = (c: Clip) => c.kind !== 'scene' || maskOnly
  if (prop !== 'speed' && prop !== 'volume' && !maskOnly && p.clips.some((c) => want.includes(c.id) && c.kind === 'scene') && !p.clips.some((c) => want.includes(c.id) && c.kind !== 'scene' && !audio.has(c.trackId)))
    throw new Error(`A 3D shot is not moved by "${prop}": it fills the picture, and what moves is its camera (cam.orbit, cam.rise, cam.dist, cam.pan, cam.tilt, cam.roll, cam.lens, cam.x, cam.y, cam.z) and what is in it (<subject id>.x, .y, .z, .turn, .size). getScene lists them.`)
  const out = p.clips
    .filter((c) => want.includes(c.id) && (prop === 'speed' ? plays(c) : prop === 'volume' ? audio.has(c.trackId) : !audio.has(c.trackId) && plain(c) && (!shapeOnly || c.kind === 'shape') && (!maskOnly || !!c.mask)))
    .map((c) => c.id)
  if (!out.length)
    throw new Error(
      prop === 'speed'
        ? 'Only video and sound clips have a speed: pass the id of one, or select one first.'
        : maskOnly
        ? 'No clip with a mask to animate: give the clip a mask first (setMask), then pass its id or select it.'
        : prop === 'volume'
        ? 'No audio clip to animate: pass ids, or select a clip first.'
        : shapeOnly
          ? `Only shapes can animate "${prop}": pass the id of a shape clip, or select one first.`
          : 'No video, picture, text or shape clip to animate: pass ids, or select a clip first.'
    )
  return out
}
const snapTime = (t: number) => {
  const fps = getState().project.settings.fps
  return Math.round(t * fps) / fps
}
// Set a keyframe: at `time` (timeline seconds; default the playhead) the property has `value` (default: what it is
// there now). ease: how the move leaves this keyframe ("linear", "in", "out", "inout", "hold"). x, y: centre of the picture
// (0..1 of the frame); scale: 1 = fits the frame (titles: 1 = their own size); opacity 0..1; volume 1 = normal.
// With live: true the change is shown without an undo step (a drag in progress).
export function setKeyframe(a: { id?: string; ids?: string[]; prop: KeyProp; time?: number; value?: number; ease?: Ease; live?: boolean }): { clips: number; time: number; value: number } {
  const ids = new Set(keyTargets(a.prop, a.ids?.length ? a.ids : a.id ? [a.id] : undefined))
  const time = snapTime(a.time ?? getPlayhead().time)
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const [lo, hi] = keyRange(a.prop)
  let shown = 0
  const next = withKeys(getState().project, ids, a.prop, (c, keys) => {
    const v = clampTo(a.value ?? propAt(c, a.prop, time), lo, hi, baseValue(c, a.prop))
    shown = v
    const key: Key = { t: time - c.start, v: Math.round(v * 10000) / 10000 }
    if (a.ease) key.ease = a.ease
    return withKey(keys, key)
  })
  if (a.live) setLive(next)
  else commit(next)
  return { clips: ids.size, time, value: shown }
}
// Remove the keyframe at `time` (default: the playhead).
export function removeKeyframe(a: { id?: string; ids?: string[]; prop: KeyProp; time?: number }): { clips: number } {
  const ids = new Set(keyTargets(a.prop, a.ids?.length ? a.ids : a.id ? [a.id] : undefined))
  const time = snapTime(a.time ?? getPlayhead().time)
  commit(withKeys(getState().project, ids, a.prop, (c, keys) => withoutKey(keys, time - c.start)))
  return { clips: ids.size }
}
// Take the animation off: one property, or all of them. The property keeps the value it has at the playhead.
export function clearKeyframes(a: { id?: string; ids?: string[]; prop?: KeyProp } = {}): { clips: number } {
  const s = getState()
  const want = new Set(targetClips(a.ids?.length ? a.ids : a.id ? [a.id] : undefined))
  let p = s.project
  const every = [...new Set(s.project.clips.filter((c) => want.has(c.id)).flatMap((c) => keyPropsOf(c)))]
  for (const prop of a.prop ? [a.prop] : every) p = withKeys(p, want, prop, () => undefined)
  if (p === s.project) return { clips: 0 }
  commit(p)
  return { clips: want.size }
}
// One move in one call: the property goes from `from` to `to` between `start` and `end` (timeline seconds;
// default: the whole clip). Any keyframes the property had are replaced.
export function animate(a: { id?: string; ids?: string[]; prop: KeyProp; from: number; to: number; start?: number; end?: number; ease?: Ease }): { clips: number } {
  const ids = new Set(keyTargets(a.prop, a.ids?.length ? a.ids : a.id ? [a.id] : undefined))
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const [lo, hi] = keyRange(a.prop)
  commit(
    withKeys(getState().project, ids, a.prop, (c) => {
      const t0 = snapTime(a.start ?? c.start) - c.start
      const t1 = snapTime(a.end ?? c.start + c.duration) - c.start
      const first: Key = { t: t0, v: clampTo(a.from, lo, hi, 1) }
      if (a.ease) first.ease = a.ease
      return withKey(withKey([], first), { t: Math.max(t1, t0 + 0.02), v: clampTo(a.to, lo, hi, 1) })
    })
  )
  return { clips: ids.size }
}
// The keyframes of a clip, with timeline times.
export function getKeyframes(a: { id: string }): Record<string, { time: number; value: number; ease: Ease }[]> {
  const c = getState().project.clips.find((x) => x.id === a.id)
  if (!c) throw new Error(`No clip ${a.id}.`)
  const out: Record<string, { time: number; value: number; ease: Ease }[]> = {}
  for (const prop of keyPropsOf(c)) if (c.keys?.[prop]?.length) out[prop] = c.keys[prop]!.map((k) => ({ time: Math.round((c.start + k.t) * 1000) / 1000, value: k.v, ease: k.ease || 'linear' }))
  return out
}
// Change how the move leaves the keyframe at `time` (default: the playhead).
export function setKeyEase(a: { id?: string; ids?: string[]; prop: KeyProp; time?: number; ease: Ease }): { clips: number } {
  if (!EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const ids = new Set(keyTargets(a.prop, a.ids?.length ? a.ids : a.id ? [a.id] : undefined))
  const time = snapTime(a.time ?? getPlayhead().time)
  commit(
    withKeys(getState().project, ids, a.prop, (c, keys) => {
      const k = keyNear(keys, time - c.start)
      return k ? withKey(keys, { ...k, ease: a.ease }).map((x) => (x.t === k.t && a.ease === 'linear' ? { t: x.t, v: x.v } : x)) : keys
    })
  )
  return { clips: ids.size }
}

// ---- picture and sound: linked or apart ----
// The toolbar's Linked switch. Off: clicking, moving and trimming a clip leaves the clips linked to it alone.
export function setLinkedSelection(on: boolean): boolean {
  setFollowLinks(!!on)
  setState({ linked: !!on })
  status(on ? 'Linked selection on: a clip and its own sound are selected and moved together' : 'Linked selection off: picture and sound can be selected, moved and trimmed separately')
  return !!on
}
// Unlink clips (ids, or the selection) from the clips they are linked to: they become separate for good.
export function unlinkClips(a: { ids?: string[] } = {}): { clips: number } {
  const s = getState()
  const ids = a.ids?.length ? a.ids : s.selection
  const group = linkGroup(s.project, ids).filter((id) => s.project.clips.find((c) => c.id === id)?.linkId)
  if (!group.length) throw new Error('Nothing to unlink: select a clip that is linked to its sound (or pass ids).')
  commit(withoutLinks(s.project, group))
  status(`Unlinked ${group.length} clips. They now move and trim separately; Ctrl+L with both selected links them again.`)
  return { clips: group.length }
}
// Link clips (ids, or the selection: usually a video clip and its sound) so they are selected and moved together.
export function linkClips(a: { ids?: string[] } = {}): { clips: number } {
  const s = getState()
  const want = a.ids?.length ? a.ids : s.selection
  const ids = s.project.clips.filter((c) => want.includes(c.id) && !isDrawn(c)).map((c) => c.id)
  if (ids.length < 2) throw new Error('Select two or more clips to link (for example a video clip and its sound).')
  commit(withLink(withoutLinks(s.project, ids), ids))
  status(`Linked ${ids.length} clips`)
  return { clips: ids.length }
}

// ---- speed and freeze frames ----
// Play clips faster or slower: speed 2 = twice as fast, 0.5 = slow motion, 1 = normal. The same footage is used, so
// the clip gets shorter or longer. ripple (default true): the clips after it move along, so nothing is covered and no
// gap is left. The linked sound changes with the picture and keeps its pitch.
export function setSpeed(a: { ids?: string[]; speed: number; ripple?: boolean }): { clips: number; speed: number; lengths: number[] } {
  const speed = clampTo(a.speed, 0.1, 16, 1)
  const ids = targetClips(a.ids)
  const before = getState().project
  const next = withSpeed(before, ids, speed, a.ripple !== false)
  const changed = next.clips.filter((c) => ids.includes(c.id) && (c.speed || 1) === (Math.abs(speed - 1) < 1e-6 ? 1 : speed) && !isDrawn(c) && !c.freeze)
  if (!changed.length) throw new Error('No video or audio clip to change the speed of: pass ids, or select a clip first. (Titles, still pictures and freeze frames have no speed.)')
  commit(next)
  status(`Speed ${Math.round(speed * 100)}%: the clip is now ${changed[0].duration.toFixed(2)}s long`)
  return { clips: changed.length, speed, lengths: changed.map((c) => Math.round(c.duration * 100) / 100) }
}

// Hold the frame at a moment for `duration` seconds (default 2): the clip is cut there, the still goes in, and
// everything after moves later. at: timeline seconds (default: the playhead). id: which clip (default: the selected
// video clip under that moment, or the top one). Returns the id of the freeze frame.
export function freezeFrame(a: { at?: number; duration?: number; id?: string } = {}): string {
  const s = getState()
  const p = s.project
  const fps = p.settings.fps
  const at = Math.round((a.at ?? getPlayhead().time) * fps) / fps
  const duration = clampTo(a.duration ?? 2, 1 / fps, 600, 2)
  const video = p.tracks.filter((t) => t.kind === 'video' && !t.locked)
  const under = (c: { start: number; duration: number; kind?: string; freeze?: boolean }) => !isDrawn(c) && at >= c.start - 1e-6 && at < c.start + c.duration - 1e-6
  let clip = a.id ? p.clips.find((c) => c.id === a.id) : undefined
  if (!clip) clip = p.clips.find((c) => s.selection.includes(c.id) && video.some((t) => t.id === c.trackId) && under(c))
  if (!clip) for (const t of [...video].reverse()) if ((clip = p.clips.find((c) => c.trackId === t.id && under(c)))) break
  if (!clip || !under(clip)) throw new Error('No video clip under that moment to freeze. Park the playhead on the frame you want to hold.')
  const r = insertFreeze(p, clip.id, at, duration)
  if (!r) throw new Error('That clip cannot be frozen there (is its track locked?).')
  commit(r.project)
  setState({ selection: [r.id], sideTab: 'clip' })
  status(`Freeze frame added: ${duration.toFixed(2)}s. Change its length in the Clip tab.`)
  return r.id
}
// Make a freeze frame longer or shorter (seconds); the clips after it move along. id: the freeze frame (default: the selected one).
export function setFreezeLength(a: { id?: string; duration: number }): { duration: number } {
  const s = getState()
  const clip = s.project.clips.find((c) => c.freeze && (a.id ? c.id === a.id : s.selection.includes(c.id)))
  if (!clip) throw new Error('No freeze frame to change: pass its id, or select it first.')
  const next = withFreezeLength(s.project, clip.id, clampTo(a.duration, 0.04, 600, 2))
  if (next !== s.project) commit(next)
  return { duration: Math.round((next.clips.find((c) => c.id === clip.id)?.duration || 0) * 1000) / 1000 }
}

// ---- text / titles ----
const TEXT_KEYS = Object.keys({ ...DEFAULT_TEXT, opacity: 1, maxWidth: 0.9, rotation: 0 }) as (keyof TextProps)[]
function cleanText(patch: Record<string, unknown> | undefined): Partial<TextProps> {
  const out: Record<string, unknown> = {}
  for (const k of TEXT_KEYS) if (patch && patch[k] !== undefined) out[k] = patch[k]
  return out as Partial<TextProps>
}
// Add a text clip at `time` (default: the playhead) for `duration` seconds (default 5).
// New text copies the look of the last text you made, so a video's titles stay consistent.
// ---- saved looks for titles and captions ----
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const findTextStyle = (name: string): SavedTextStyle | undefined =>
  getState().styles.text.find((x) => sameName(x.name, name)) || BUILTIN_TEXT_STYLES.find((x) => sameName(x.name, name))
const findCaptionStyle = (name: string): SavedCaptionStyle | undefined => {
  const mine = getState().styles.captions.find((x) => sameName(x.name, name))
  if (mine) return mine
  const builtin = CAPTION_STYLES.find((x) => sameName(x.name, name))
  return builtin ? { name: builtin.name, style: builtin } : undefined
}
export async function loadStyles(): Promise<void> {
  setState({ styles: await window.api.getStyles() })
}
// Every look there is: the ready-made ones and your saved ones.
export function listStyles(): { text: { name: string; saved: boolean }[]; captions: { name: string; saved: boolean }[] } {
  const s = getState().styles
  return {
    text: [...BUILTIN_TEXT_STYLES.filter((b) => !s.text.some((x) => sameName(x.name, b.name))).map((x) => ({ name: x.name, saved: false })), ...s.text.map((x) => ({ name: x.name, saved: true }))],
    captions: [...CAPTION_STYLES.filter((b) => !s.captions.some((x) => sameName(x.name, b.name))).map((x) => ({ name: x.name, saved: false })), ...s.captions.map((x) => ({ name: x.name, saved: true }))]
  }
}
// Save the look of a text clip (kind "text": the clip `id`, or the selected one) or of the captions (kind
// "captions") under a name, to use in any project. Saving under an existing name replaces it.
export async function saveStyle(a: { kind: 'text' | 'captions'; name: string; id?: string }): Promise<{ name: string }> {
  const name = String(a.name || '').trim().slice(0, 40)
  if (!name) throw new Error('Give the style a name.')
  const s = getState()
  const lib = { text: [...s.styles.text], captions: [...s.styles.captions] }
  if (a.kind === 'captions') {
    const style = s.project.captions?.style
    if (!style) throw new Error('There are no captions in this project yet.')
    lib.captions = [...lib.captions.filter((x) => !sameName(x.name, name)), { name, style: { ...style, name } }]
    // the captions now carry that name, so the Captions tab shows it as the one in use
    commit({ ...s.project, captions: { ...s.project.captions!, style: { ...style, name } } })
  } else {
    const clip = s.project.clips.find((c) => c.kind === 'text' && c.text && (a.id ? c.id === a.id : s.selection.includes(c.id)))
    if (!clip?.text) throw new Error('No text clip to take the look from: pass id, or select a text clip first.')
    const { text: _words, ...style } = clip.text
    const saved: SavedTextStyle = { name, style }
    if (clip.fadeIn) saved.fadeIn = clip.fadeIn
    if (clip.fadeOut) saved.fadeOut = clip.fadeOut
    if (clip.anim) saved.anim = { ...clip.anim }
    lib.text = [...lib.text.filter((x) => !sameName(x.name, name)), saved]
  }
  await window.api.setStyles(lib)
  setState({ styles: lib })
  status(`Saved the style "${name}". It is there in every project now.`)
  return { name }
}
// Put a saved or ready-made look on text clips (ids, or the selection), or on the captions.
export function applyStyle(a: { kind: 'text' | 'captions'; name: string; ids?: string[] }): { clips?: number; name: string } {
  const s = getState()
  if (a.kind === 'captions') {
    const found = findCaptionStyle(a.name)
    if (!found) throw new Error(`No caption style called "${a.name}". There are: ${listStyles().captions.map((x) => x.name).join(', ')}`)
    const cur = s.project.captions
    commit({ ...s.project, captions: { on: true, vocab: cur?.vocab, style: { ...found.style, name: found.name } } })
    return { name: found.name }
  }
  const found = findTextStyle(a.name)
  if (!found) throw new Error(`No title style called "${a.name}". There are: ${listStyles().text.map((x) => x.name).join(', ')}`)
  const want = a.ids?.length ? a.ids : s.selection
  const ids = new Set(s.project.clips.filter((c) => want.includes(c.id) && c.kind === 'text').map((c) => c.id))
  if (!ids.size) throw new Error('No text clip to put the look on: pass ids, or select a text clip first.')
  let next = withText(s.project, ids, found.style)
  next = withFades(next, ids, { fadeIn: found.fadeIn || 0, fadeOut: found.fadeOut || 0 })
  if (found.anim) next = withAnim(next, ids, found.anim) // a style without motion leaves the title's motion as it is
  commit(next)
  return { clips: ids.size, name: found.name }
}
export async function deleteStyle(a: { kind: 'text' | 'captions'; name: string }): Promise<boolean> {
  const s = getState()
  const lib = { text: s.styles.text.filter((x) => a.kind !== 'text' || !sameName(x.name, a.name)), captions: s.styles.captions.filter((x) => a.kind !== 'captions' || !sameName(x.name, a.name)) }
  if (lib.text.length === s.styles.text.length && lib.captions.length === s.styles.captions.length) return false
  await window.api.setStyles(lib)
  setState({ styles: lib })
  return true
}

// ---- shapes ----
const SHAPE_KEYS = Object.keys(DEFAULT_SHAPE) as (keyof ShapeProps)[]
function cleanShape(patch: Record<string, unknown> | undefined): Partial<ShapeProps> {
  const out: Record<string, unknown> = {}
  if (!patch) return out
  const num = (k: string, lo: number, hi: number) => {
    if (patch[k] !== undefined && Number.isFinite(Number(patch[k]))) out[k] = Math.max(lo, Math.min(hi, Number(patch[k])))
  }
  if (['rect', 'ellipse', 'triangle', 'line'].includes(String(patch.type))) out.type = patch.type
  if (['center', 'left', 'right', 'top', 'bottom'].includes(String(patch.anchor))) out.anchor = patch.anchor
  if (['none', 'linear', 'radial'].includes(String(patch.gradient))) out.gradient = patch.gradient
  for (const k of ['fill', 'fill2', 'stroke']) if (typeof patch[k] === 'string' && /^#[0-9a-f]{6}$/i.test(patch[k] as string)) out[k] = patch[k]
  if (patch.noFill !== undefined) out.noFill = !!patch.noFill
  if (typeof patch.name === 'string') out.name = patch.name.slice(0, 60)
  num('x', -2, 3)
  num('y', -2, 3)
  num('w', 0, 4)
  num('h', 0, 4)
  num('rotation', -36000, 36000)
  num('fillAlpha', 0, 1)
  num('fill2Alpha', 0, 1)
  num('angle', -3600, 3600)
  num('strokeWidth', 0, 20)
  num('radius', 0, 1)
  num('opacity', 0, 1)
  return out as Partial<ShapeProps>
}
export function listShapePresets(): { name: string; what: string }[] {
  return SHAPE_PRESETS.map(({ name, what }) => ({ name, what }))
}
// Add a shape at `time` (default: the playhead). preset: one of listShapePresets ("Lower-third bar", "Bottom gradient" ...);
// style: any shape settings on top (type "rect" | "ellipse" | "triangle" | "line", x, y, w, h (0..1 of the frame), anchor,
// rotation, fill "#rrggbb", fillAlpha, gradient "none" | "linear" | "radial", fill2, fill2Alpha, angle, stroke, strokeWidth,
// radius, opacity, noFill). square: true makes it as tall as it is wide (a true circle / square).
export function addShape(a: { preset?: string; time?: number; duration?: number; track?: string; style?: Partial<ShapeProps>; square?: boolean } = {}): string {
  const s = getState()
  const preset = a.preset ? findShapePreset(a.preset) : undefined
  if (a.preset && !preset) throw new Error(`No shape called "${a.preset}". There are: ${SHAPE_PRESETS.map((p) => p.name).join(', ')}`)
  const shape: ShapeProps = { ...shapeFrom(preset), ...cleanShape(a.style as Record<string, unknown>) }
  if (!shape.name && preset) shape.name = preset.name
  const { width: W, height: H } = s.project.settings
  if (a.square ?? preset?.round) shape.h = Math.round(((shape.w * W) / H) * 10000) / 10000
  let { project, id } = addShapeClip(s.project, a.time ?? getPlayhead().time, a.duration ?? preset?.duration ?? 5, shape, a.track)
  const one = new Set([id])
  if (preset?.keys) for (const [prop, keys] of Object.entries(preset.keys)) project = withKeys(project, one, prop as KeyProp, () => keys!.map((k) => ({ ...k })))
  if (preset?.fadeIn || preset?.fadeOut) project = withFades(project, one, { fadeIn: preset.fadeIn || 0, fadeOut: preset.fadeOut || 0 })
  commit(project)
  setState({ selection: [id], sideTab: 'clip' })
  return id
}
// Change shape clips (ids, or the selection): any of the settings addShape's style takes.
export function setShape(a: { id?: string; ids?: string[]; square?: boolean } & Partial<ShapeProps>): number {
  const s = getState()
  const want = a.ids?.length ? a.ids : a.id ? [a.id] : s.selection
  const ids = new Set(s.project.clips.filter((c) => want.includes(c.id) && c.kind === 'shape').map((c) => c.id))
  if (!ids.size) throw new Error('No shape clip to change: pass id, or select a shape first.')
  let next = withShape(s.project, ids, cleanShape(a as Record<string, unknown>))
  if (a.square) {
    const { width: W, height: H } = s.project.settings
    for (const c of next.clips) if (ids.has(c.id) && c.shape) next = withShape(next, new Set([c.id]), { h: Math.round(((c.shape.w * W) / H) * 10000) / 10000 })
  }
  commit(next)
  return ids.size
}

// ================= 3D shots (shared/scene.ts) =================
// A 3D shot is a clip the editor draws from a small scene: a camera and stand-ins made of blocks,
// each in one colour. It is for working a shot out before any footage exists; its export is the
// reference clip a video model is given. Camera and subjects move by ordinary keyframes, under the
// names "cam.orbit", "cam.lens" ... and "<subject id>.x", ".z", ".turn" ...
// the shots a command is about: the ids given, else the selected ones, else the one under the playhead, else the only one
function sceneTargets(a?: { id?: string; ids?: string[] }): Clip[] {
  const s = getState()
  const shots = s.project.clips.filter((c) => c.kind === 'scene' && c.scene)
  const asked = a?.ids?.length ? a.ids : a?.id ? [a.id] : null
  if (asked) {
    const got = shots.filter((c) => asked.includes(c.id))
    if (!got.length) throw new Error(`No 3D shot with the id ${asked.join(', ')}. get_timeline lists the clips; a 3D shot is marked "3D shot".`)
    return got
  }
  const chosen = shots.filter((c) => s.selection.includes(c.id))
  if (chosen.length) return chosen
  const t = getPlayhead().time
  const order = new Map(s.project.tracks.map((tr, i) => [tr.id, i]))
  const under = shots.filter((c) => t >= c.start && t < clipEnd(c)).sort((x, y) => (order.get(y.trackId) ?? 0) - (order.get(x.trackId) ?? 0))
  if (under.length) return [under[0]]
  if (shots.length === 1) return shots
  throw new Error(shots.length ? 'Which 3D shot? Pass its id, select it, or put the playhead on it.' : 'There is no 3D shot yet: addScene makes one.')
}
// a subject by its id, by its name, or (when only one fits) by its colour or what it is: "s2", "Rider", "red", "vehicle"
function findSubject(sc: SceneProps, ref: unknown): SceneSubject {
  const want = String(ref ?? '').trim().toLowerCase()
  if (!want) throw new Error('Which subject? Pass subject: its id ("s1"), its name, or its colour. getScene lists them.')
  const by = (test: (s: SceneSubject) => boolean) => sc.subjects.filter(test)
  const exact = by((s) => s.id.toLowerCase() === want)[0] || by((s) => (s.name || '').toLowerCase() === want)[0] || by((s) => subjectName(s, sc.subjects).toLowerCase() === want)[0]
  if (exact) return exact
  const loose = [by((s) => colorName(s.color) === want), by((s) => s.kind === want), by((s) => `${colorName(s.color)} ${s.kind}` === want), by((s) => (s.name || '').toLowerCase().includes(want))].find((l) => l.length === 1)
  if (loose) return loose[0]
  throw new Error(`No subject "${ref}" in that shot (or more than one fits). There ${sc.subjects.length === 1 ? 'is' : 'are'}: ${sc.subjects.map((s) => `${s.id} (${subjectName(s, sc.subjects)}, ${colorName(s.color)})`).join(', ') || 'none'}.`)
}
const aOrAn = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`
const kindWords = (s: SceneSubject) => (s.kind === 'custom' ? `object of ${sceneParts(s).length} part${sceneParts(s).length === 1 ? '' : 's'}` : s.kind)
const subjectWords = (s: SceneSubject, list: SceneSubject[]) => `${subjectName(s, list)} (${s.id}, ${aOrAn(colorName(s.color))} ${kindWords(s)})`
// (parts that were handed over but cannot be used are said, not passed over in silence)
function checkParts(parts: unknown): void {
  if (parts === undefined) return
  if (!Array.isArray(parts) || !parts.length) throw new Error('parts is a list: [{shape: "box" | "ball" | "cyl" | "cone", at: [x, y, z], size: [wide, high, deep], turn?: [x, y, z], tone?, color?}, ...].')
  if (parts.length > MAX_PARTS) throw new Error(`An object holds at most ${MAX_PARTS} parts (this one has ${parts.length}). Make it two objects.`)
  const good = cleanParts(parts).length
  if (good < parts.length) throw new Error(`${parts.length - good} of the ${parts.length} parts cannot be used. Each needs a shape (box, ball, cyl, cone) and a size: [wide, high, deep] in metres.`)
}

// What can stand in a 3D shot, and the colours that have names.
export function listSceneKinds(): { subjects: { kind: string; name: string; what: string }[]; colors: { name: string; hex: string }[]; angles: { angle: string; what: string }[]; camera: string[]; subject: string[] } {
  return { subjects: SUBJECT_KINDS.map((k) => ({ kind: k.id, name: k.name, what: k.what })), colors: SCENE_COLORS, angles: SHOT_ANGLES.map((x) => ({ angle: x.id, what: x.what })), camera: CAM_FIELDS.map((f) => `cam.${f}`), subject: SUB_FIELDS.map((f) => `<id>.${f}`) }
}
// Add a 3D shot at `time` (default: the playhead), `duration` seconds long (default 5). Without `subjects` it
// starts with one person in the middle; empty: true starts with nothing but the ground.
export function addScene(
  a: { time?: number; duration?: number; track?: string; name?: string; camera?: Partial<SceneCamera>; subjects?: Partial<SceneSubject>[]; empty?: boolean; ground?: string; sky?: string; grid?: boolean; shade?: number; sunTurn?: number; sunRise?: number; grey?: boolean } = {}
): { id: string; subjects: { id: string; name: string }[]; text: string } {
  const s = getState()
  const base: SceneProps = { ...DEFAULT_SCENE, subjects: a.empty || a.subjects ? [] : [{ id: 's1', kind: 'person', color: SCENE_COLORS[0].hex, x: 0, y: 0, z: 0, turn: 0, size: 1 }] }
  const scene = cleanScene(a, base)
  const { project, id } = addSceneClip(s.project, a.time ?? getPlayhead().time, a.duration ?? 5, scene, a.track)
  commit(project)
  setState({ selection: [id], sideTab: 'clip', sceneSubject: null })
  const text = `Added a 3D shot${scene.name ? ` "${scene.name}"` : ''} with ${scene.subjects.length ? scene.subjects.map((x) => subjectWords(x, scene.subjects)).join(', ') : 'nothing in it yet'}. The camera looks ${cameraWords(scene.camera)}.`
  status(text)
  return { id, subjects: scene.subjects.map((x) => ({ id: x.id, name: subjectName(x, scene.subjects) })), text }
}
// Change a shot's look: name, ground and sky colour, grid (the metre lines), shade (0 = flat colours, 1 = sun and shadows),
// sunTurn / sunRise (where the sun stands, degrees), grey (a grey box: greys, lit, no outlines; see SceneProps.grey).
export function setScene(a: { id?: string; ids?: string[]; name?: string; ground?: string; sky?: string; grid?: boolean; shade?: number; sunTurn?: number; sunRise?: number; grey?: boolean; live?: boolean }): { clips: number } {
  const ids = new Set(sceneTargets(a).map((c) => c.id))
  const { id: _i, ids: _d, live, ...patch } = a
  void _i
  void _d
  const next = withScene(getState().project, ids, (sc) => cleanScene({ ...patch, camera: undefined, subjects: undefined }, sc))
  if (live) setLive(next)
  else commit(next)
  return { clips: ids.size }
}
// the camera settings a command names, in the words people use for them
function cameraPatch(a: Record<string, unknown>, now: SceneCamera): Partial<SceneCamera> {
  const clean = cleanCamera(a, now)
  const also: Partial<Record<CamField, string[]>> = { dist: ['distance'], rise: ['height', 'elevation'], lens: ['mm', 'focal'] }
  const out: Partial<SceneCamera> = {}
  for (const f of CAM_FIELDS) if (a[f] !== undefined || also[f]?.some((k) => a[k] !== undefined)) out[f] = clean[f]
  return out
}
// Move a shot's camera. orbit: degrees around the point it looks at (0 = from the front, 90 = from the right, 180 = from behind);
// rise (or height): degrees above the horizon; dist (or distance): metres away; pan / tilt: turned on the spot; roll;
// lens: millimetres (24 wide, 35 normal, 85 close); shake: hand-held wobble in degrees; x, y, z: the point it looks at,
// or lookAt: a subject, to look at its middle. A setting that is animated gets a keyframe at `time` (default: the
// playhead); key: true gives every setting named a keyframe there, which is how a camera MOVE is made: one call for
// where it starts, one for where it ends (or setCameraPath for several moments at once).
// still: true takes the camera's MOVE away (all its keyframes in the shot) and leaves it as it is at `time`;
// reset: true does that too, and puts it where a new shot has it.
export function setCamera(a: { id?: string; ids?: string[]; time?: number; key?: boolean; live?: boolean; lookAt?: string; angle?: string; reset?: boolean; still?: boolean; fit?: boolean | string | string[] } & Partial<SceneCamera> & { distance?: number; height?: number; mm?: number }): { clips: number; time: number; camera: SceneCamera; stopped: number; text: string } {
  const shots = sceneTargets(a)
  // (a ready-made angle: "front", "side", "behind", "high", "top", "low"; what is named beside it wins)
  if (a.angle !== undefined) {
    const angle = findAngle(a.angle)
    if (!angle) throw new Error(`No angle called "${a.angle}". There are: ${SHOT_ANGLES.map((x) => x.id).join(', ')}.`)
    a = { ...angle.camera, ...a }
  }
  // (reset: the camera as a new shot has it, standing still; what is named beside it wins)
  if (a.reset) a = { ...DEFAULT_CAMERA, still: true, ...a }
  const { width: W, height: H } = getState().project.settings
  const time = snapTime(a.time ?? getPlayhead().time)
  let p = getState().project
  let shown = shots[0].scene!.camera
  let stopped = 0
  for (const c0 of shots) {
    const at = Math.max(c0.start, Math.min(clipEnd(c0), time))
    // (still: its keyframes go first, so everything named beside it is a plain setting)
    if (a.still && (c0.scene?.movement || c0.scene?.exposure || CAM_FIELDS.some((f) => c0.keys?.[camProp(f)]?.length))) {
      p = withoutCameraMove(p, c0.id, at)
      stopped++
    }
    const c = p.clips.find((x) => x.id === c0.id)!
    const now = authoredScene(c, at)
    const patch = cameraPatch(a as Record<string, unknown>, now.camera)
    if (a.lookAt !== undefined) {
      const m = subjectMiddle(findSubject(now, a.lookAt))
      Object.assign(patch, { x: r3(m[0]), y: r3(m[1]), z: r3(m[2]) })
    }
    // fit: true = everything in the shot in the picture; a subject or a list of them = those. The angle and the lens stay.
    if (a.fit) {
      const list = a.fit === true || a.fit === 'all' ? now.subjects : (Array.isArray(a.fit) ? a.fit : [a.fit]).map((x) => findSubject(now, x))
      const fit = fitCamera({ ...now.camera, ...patch }, W / H, list)
      if (!fit) throw new Error('There is nothing in the shot to fit the picture to.')
      const named = a as Record<string, unknown>
      for (const f of ['x', 'y', 'z', 'dist'] as const) if (named[f] === undefined && !(f === 'dist' && named.distance !== undefined)) patch[f] = fit[f]
      Object.assign(patch, { pan: patch.pan ?? 0, tilt: patch.tilt ?? 0 })
    }
    if (!Object.keys(patch).length && !a.still) throw new Error('setCamera needs something to set: orbit, rise, dist, pan, tilt, roll, lens, shake, x, y, z, lookAt (a subject), angle, fit, still or reset.')
    if (Object.keys(patch).length) p = withCameraAt(p, c.id, patch, at, !!a.key)
    if (c0 === shots[0]) shown = sceneAt(p.clips.find((x) => x.id === c.id)!, at, W/H).camera
  }
  if (a.still && !stopped && !a.reset && Object.keys(cameraPatch(a as Record<string, unknown>, shown)).length === 0 && !a.fit && a.lookAt === undefined) {
    status('The camera of this shot does not move: there was nothing to take away.')
    return { clips: shots.length, time, camera: shown, stopped: 0, text: 'The camera of this shot does not move: there was nothing to take away.' }
  }
  if (a.live) setLive(p)
  else commit(p)
  return { clips: shots.length, time, camera: shown, stopped, text: `${stopped ? 'The camera stands still now (its move was taken away). It' : 'The camera'} looks ${cameraWords(shown)}.` }
}
// Several moments of one thing at once: the keyframes for each setting the points name.
function withPath(p: Project, c: Clip, fields: readonly string[], prop: (f: string) => KeyProp, points: Record<string, unknown>[], ease: Ease | undefined, replace: boolean, tidy: (f: string, v: unknown, base: number) => number): Project {
  const ids = new Set([c.id])
  for (const f of fields) {
    const given = points.filter((q) => q[f] !== undefined)
    if (!given.length && (!replace || prop(f).startsWith('cam.'))) continue
    p = withKeys(p, ids, prop(f), (clip, keys) => {
      let out: Key[] = replace ? [] : keys
      for (const q of given) {
        const key: Key = { t: Math.max(0, Math.min(clip.duration, snapTime(Number(q.time)) - clip.start)), v: tidy(f, q[f], baseValue(clip, prop(f))) }
        if (ease) key.ease = ease
        out = withKey(out, key)
      }
      return out
    })
  }
  return p
}
function pathPoints(points: unknown, what: string): Record<string, unknown>[] {
  if (!Array.isArray(points) || !points.length) throw new Error(`${what} needs points: [{time, ...}, ...], one for each moment you know where it should be.`)
  if (points.some((q) => !Number.isFinite(Number((q as { time?: unknown })?.time)))) throw new Error('Every point needs a "time" (seconds on the timeline).')
  return points.map((q) => {
    const o = { ...(q as Record<string, unknown>) }
    // (the same words setCamera takes)
    if (o.dist === undefined && o.distance !== undefined) o.dist = o.distance
    if (o.rise === undefined && o.height !== undefined && what === 'setCameraPath') o.rise = o.height
    if (o.lens === undefined && o.mm !== undefined) o.lens = o.mm
    return o
  })
}
// A camera move through several moments: points [{time, orbit?, rise?, dist?, pan?, tilt?, roll?, lens?, shake?, x?, y?, z?}, ...]
// (time in timeline seconds). Between them the camera glides; ease says how ("inout" = gently away and gently in).
// replace: true forgets the keyframes those settings had.
export function setCameraPath(a: { id?: string; points: Record<string, unknown>[]; ease?: Ease; replace?: boolean }): { points: number; settings: string[]; text: string } {
  const c = sceneTargets(a)[0]
  const points = pathPoints(a.points, 'setCameraPath')
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const next = withPath(getState().project, c, CAM_FIELDS, (f) => `cam.${f}` as KeyProp, points, a.ease, !!a.replace, (f, v, base) => cleanCamera({ [f]: v }, { ...DEFAULT_SCENE.camera, [f]: base })[f as CamField])
  commit(next)
  const settings = CAM_FIELDS.filter((f) => points.some((q) => q[f] !== undefined))
  return { points: points.length, settings, text: `The camera now moves through ${points.length} moment${points.length === 1 ? '' : 's'} (${settings.join(', ') || 'nothing named'}).` }
}
// Put something into a shot. kind: person, vehicle, creature, box, ball, tree, wall, building (listSceneKinds). color: "#rrggbb"
// or a name (red, blue, yellow, green, orange, purple, pink, teal, white, black, grey, brown). x: metres to the right,
// z: metres towards the camera at orbit 0, y: metres above the ground, turn: degrees (0 = facing the camera at orbit 0),
// size: 1 = real size.
export function addSubject(a: { id?: string; ids?: string[]; hidden?: boolean; keep?: boolean } & Partial<Omit<SceneSubject, 'id' | 'hidden' | 'keep'>> = {}): { id: string; subject: string; name: string; text: string } {
  const c = sceneTargets(a)[0]
  const sc = c.scene!
  if (sc.subjects.length >= MAX_SUBJECTS) throw new Error(`A shot holds at most ${MAX_SUBJECTS} subjects.`)
  if (a.kind !== undefined && !SUBJECT_KINDS.some((k) => k.id === String(a.kind).toLowerCase())) throw new Error(`No stand-in called "${a.kind}". There are: ${SUBJECT_KINDS.map((k) => k.id).join(', ')}.`)
  checkParts(a.parts)
  const sid = newSubjectId(sc.subjects, sc.movement?.subject || sc.exposure?.subject)
  // (each new one gets the next clear colour nothing in the shot has yet)
  const free = SCENE_COLORS.slice(0, 8).find((col) => !sc.subjects.some((s) => s.color === col.hex)) || SCENE_COLORS[sc.subjects.length % 8]
  const { id: _i, ids: _d, ...rest } = a
  void _i
  void _d
  const one = cleanSubject(rest, { id: sid, kind: 'person', color: free.hex, x: 0, y: 0, z: 0, turn: 0, size: 1 })
  commit(withScene(getState().project, new Set([c.id]), (x) => ({ ...x, subjects: [...x.subjects, one] })))
  setState({ sceneSubject: sid })
  const list = [...sc.subjects, one]
  const text = `Added ${subjectWords(one, list)} to the 3D shot.`
  status(text)
  return { id: c.id, subject: sid, name: subjectName(one, list), text }
}
// Change one subject of a shot (subject: its id, its name or its colour): kind, name, color, hidden, and where it is:
// x, y, z, turn, size. A setting that is animated gets a keyframe at `time` (default: the playhead); key: true gives
// every one of x, y, z, turn, size that is named a keyframe there, which is how a subject is made to MOVE: one call
// for where it starts, one for where it ends (or setSubjectPath for several moments at once).
export function setSubject(a: { id?: string; ids?: string[]; subject: string; time?: number; key?: boolean; live?: boolean; hidden?: boolean; keep?: boolean } & Partial<Omit<SceneSubject, 'id' | 'hidden' | 'keep'>>): { id: string; subject: string; time: number; text: string } {
  const c = sceneTargets(a)[0]
  const time = snapTime(Math.max(c.start, Math.min(clipEnd(c), a.time ?? getPlayhead().time)))
  const who = findSubject(c.scene!, a.subject)
  if (a.kind !== undefined && !SUBJECT_KINDS.some((k) => k.id === String(a.kind).toLowerCase())) throw new Error(`No stand-in called "${a.kind}". There are: ${SUBJECT_KINDS.map((k) => k.id).join(', ')}.`)
  checkParts(a.parts)
  const now = sceneAt(c, time).subjects.find((s) => s.id === who.id)!
  const clean = cleanSubject(a, now)
  const where: Partial<Record<SubField, number>> = {}
  for (const f of SUB_FIELDS) if ((a as Record<string, unknown>)[f] !== undefined) where[f] = clean[f] ?? 0
  let p = withSubjectAt(getState().project, c.id, who.id, where, time, !!a.key)
  if (a.kind !== undefined || a.name !== undefined || a.color !== undefined || a.hidden !== undefined || a.keep !== undefined || a.parts !== undefined)
    p = withScene(p, new Set([c.id]), (sc) => ({
      ...sc,
      subjects: sc.subjects.map((s) => (s.id === who.id ? cleanSubject({ kind: a.kind, name: a.name, color: a.color, hidden: a.hidden, keep: a.keep, parts: a.parts }, s) : s))
    }))
  if (p === getState().project) throw new Error('setSubject needs something to set: x, y, z, turn, tip, lean, size, kind, name, color, hidden, keep or parts.')
  if (a.live) setLive(p)
  else commit(p)
  const after = p.clips.find((x) => x.id === c.id)!.scene!
  return { id: c.id, subject: who.id, time, text: `Changed ${subjectWords(after.subjects.find((s) => s.id === who.id)!, after.subjects)}.` }
}
// A subject's way through the shot: points [{time, x?, y?, z?, turn?, size?}, ...] (time in timeline seconds).
// Between them it glides; ease says how. replace: true forgets the keyframes those settings had.
export function setSubjectPath(a: { id?: string; subject: string; points: Record<string, unknown>[]; ease?: Ease; replace?: boolean }): { subject: string; points: number; settings: string[]; text: string } {
  const c = sceneTargets(a)[0]
  const who = findSubject(c.scene!, a.subject)
  const points = pathPoints(a.points, 'setSubjectPath')
  if (a.ease !== undefined && !EASE_IDS.includes(a.ease)) throw new Error(`Unknown ease "${a.ease}". Use: ${EASE_IDS.join(', ')}`)
  const next = withPath(getState().project, c, SUB_FIELDS, (f) => `${who.id}.${f}` as KeyProp, points, a.ease, !!a.replace, (f, v, base) => cleanSubject({ [f]: v }, { ...who, [f]: base })[f as SubField] ?? 0)
  commit(next)
  const settings = SUB_FIELDS.filter((f) => points.some((q) => q[f] !== undefined))
  return { subject: who.id, points: points.length, settings, text: `${subjectName(who, c.scene!.subjects)} now moves through ${points.length} moment${points.length === 1 ? '' : 's'} (${settings.join(', ') || 'nothing named'}).` }
}
// Take a subject out of a shot (its keyframes go with it).
export function removeSubject(a: { id?: string; ids?: string[]; subject: string }): { id: string; removed: string; left: number } {
  const c = sceneTargets(a)[0]
  const who = findSubject(c.scene!, a.subject)
  commit(withoutSubject(getState().project, c.id, who.id))
  if (getState().sceneSubject === who.id) setState({ sceneSubject: null })
  return { id: c.id, removed: who.id, left: c.scene!.subjects.length - 1 }
}
// A shot in numbers and in words, as it is at `time` (default: the playhead, or the shot's start when the playhead
// is not on it): the camera, every subject with where it is in the scene AND where it shows in the picture
// (percent from the left and from the top; null = not in the picture), and what is animated.
export function getScene(a: { id?: string; time?: number } = {}): {
  id: string
  name: string
  start: number
  end: number
  time: number
  camera: SceneCamera
  movementInfo: ReturnType<typeof cameraInfo>
  cameraInWords: string
  look: { ground: string; sky: string; grid: boolean; shade: number; greyBox: boolean }
  subjects: { id: string; name: string; kind: string; color: string; colorName: string; x: number; y: number; z: number; turn: number; tip: number; lean: number; size: number; hidden: boolean; keepsColor: boolean; parts: number; metres: [number, number, number]; inPicture: { left: number; top: number; metresAway: number } | null }[]
  animated: Record<string, { time: number; value: number; ease: Ease }[]>
  text: string
} {
  const c = sceneTargets(a)[0]
  const ph = getPlayhead().time
  const time = a.time !== undefined ? Math.max(c.start, Math.min(clipEnd(c), Number(a.time))) : ph >= c.start && ph < clipEnd(c) ? ph : c.start
  const { width: W, height: H } = getState().project.settings
  const sc = sceneAt(monitorClip(c), time, W/H)
  const info = cameraInfo(c,time)
  const pose = cameraPose(sc.camera, W / H, time - c.start)
  const subjects = sc.subjects.map((s) => {
    const at = projectPoint(pose, subjectMiddle(s))
    const seen = at && at.u >= 0 && at.u <= 1 && at.v >= 0 && at.v <= 1
    return { id: s.id, name: subjectName(s, sc.subjects), kind: s.kind, color: s.color, colorName: colorName(s.color), x: s.x, y: s.y, z: s.z, turn: s.turn, tip: s.tip || 0, lean: s.lean || 0, size: s.size, hidden: !!s.hidden, keepsColor: !!s.keep, parts: sceneParts(s).length, metres: subjectSize(s), inPicture: seen && !s.hidden ? { left: Math.round(at.u * 1000) / 10, top: Math.round(at.v * 1000) / 10, metresAway: Math.round(at.depth * 10) / 10 } : null }
  })
  const animated = getKeyframes({ id: c.id })
  for (const k of Object.keys(animated)) if (!isSceneKeyProp(k)) delete animated[k]
  const name = c.name || sc.name || '3D shot'
  const lines = [
    `3D shot ${c.id}${c.name || sc.name ? ` "${name}"` : ''}, ${c.start.toFixed(2)}s to ${clipEnd(c).toFixed(2)}s, as it is at ${time.toFixed(2)}s.`,
    `Camera: ${cameraWords(sc.camera)}. (orbit ${sc.camera.orbit}, rise ${sc.camera.rise}, dist ${sc.camera.dist}, pan ${sc.camera.pan}, tilt ${sc.camera.tilt}, roll ${sc.camera.roll}, lens ${sc.camera.lens}, looking at x ${sc.camera.x}, y ${sc.camera.y}, z ${sc.camera.z})`,
    ...subjects.map((s) => `- ${s.id} ${s.name}: ${aOrAn(s.colorName)} ${s.kind === 'custom' ? `object of ${s.parts} parts` : s.kind}, ${s.metres[0]} m wide, ${s.metres[1]} high, ${s.metres[2]} deep, at x ${s.x}, z ${s.z}${s.y ? `, ${s.y} m up` : ''}, turned ${s.turn}°${s.tip ? `, tipped ${s.tip}°` : ''}${s.lean ? `, leaning ${s.lean}°` : ''}${s.size !== 1 ? `, size ${s.size}` : ''}${s.hidden ? ' (hidden)' : s.inPicture ? `; in the picture ${s.inPicture.left}% from the left, ${s.inPicture.top}% from the top, ${s.inPicture.metresAway} m from the camera` : '; NOT in the picture'}`),
    Object.keys(animated).length ? `Animated: ${Object.entries(animated).map(([k, v]) => `${k} (${v.length} keyframes)`).join(', ')}.` : 'Nothing is animated.'
  ]
  if (!subjects.length) lines.splice(2, 0, 'Nothing is in the shot yet (addSubject).')
  if (sc.grey) {
    const kept = subjects.filter((s) => s.keepsColor && !s.hidden)
    lines.push(`It is drawn as a grey box: greys, lit, no outlines. ${kept.length ? `In colour: ${kept.map((s) => `${s.name} (${s.colorName})`).join(', ')}.` : 'Nothing keeps its colour (setSubject {keep: true}).'}`)
  }
  if (info.procedural || info.baked) lines.push('Movement: ' + info.rig + (info.baked ? ' (baked)' : '') + ' ' + info.warning)
  return { movementInfo:info, id: c.id, name, start: c.start, end: clipEnd(c), time: r3(time), camera: sc.camera, cameraInWords: cameraWords(sc.camera), look: { ground: sc.ground, sky: sc.sky, grid: sc.grid, shade: sc.shade, greyBox: !!sc.grey }, subjects, animated, text: lines.join('\n') }
}
void SHAPE_KEYS

// ---- animated titles (the motion presets) ----
// The clean, condensed type the presets were designed with (plain fill, no outline).
const MOTION_TYPE: Partial<TextProps> = { font: 'Bahnschrift Condensed', color: '#F3EDE3', bold: true, italic: false, align: 'center', x: 0.5, y: 0.5, outline: 0, shadow: false, box: false }
export function listMotionPresets(): { name: string; what: string; text: string; settings: { id: string; label: string; min: number; max: number; default: number; onOff?: boolean }[]; playsOut: boolean }[] {
  return MOTION_PRESETS.map(({ name, what, text, knobs, noOut }) => ({
    name,
    what,
    text,
    settings: knobs.map((k) => ({ id: k.id, label: k.label, min: k.min, max: k.max, default: k.value, ...(k.toggle ? { onOff: true } : {}) })),
    playsOut: !noOut
  }))
}
// Animate text clips (ids, or the selection) with a motion preset; preset: null takes it off.
// accent / second: the preset's colors ("#rrggbb"). speed: 2 = twice as fast. delay: seconds before it starts.
// out: also play it backwards at the end of the clip. set: the preset's own settings by id (see listMotionPresets;
// times in frames at 30 a second), for example {gap: 4}. reset: true puts speed, delay, out and settings back.
export function setMotion(a: { ids?: string[]; preset?: string | null; accent?: string; second?: string; speed?: number; delay?: number; out?: boolean; set?: Record<string, number>; reset?: boolean }): { clips: number; preset: string | null } {
  const s = getState()
  const want = a.ids?.length ? a.ids : s.selection
  const ids = new Set(s.project.clips.filter((c) => want.includes(c.id) && c.kind === 'text').map((c) => c.id))
  if (!ids.size) throw new Error('No text clip to animate: pass ids, or select a text clip first.')
  if (a.preset === null || a.preset === '') {
    commit(withAnim(s.project, ids, null))
    return { clips: ids.size, preset: null }
  }
  const patch: Partial<TextAnim> = {}
  if (a.preset !== undefined) {
    const found = findPreset(a.preset)
    if (!found) throw new Error(`No motion preset called "${a.preset}". There are: ${MOTION_PRESETS.map((p) => p.name).join(', ')}`)
    patch.preset = found.name
  }
  if (a.accent !== undefined) patch.accent = a.accent
  if (a.second !== undefined) patch.second = a.second
  if (a.speed !== undefined) patch.speed = clampTo(a.speed, 0.1, 8, 1)
  if (a.delay !== undefined) patch.delay = clampTo(a.delay, 0, 60, 0)
  if (a.out !== undefined) patch.out = !!a.out
  if (a.set) {
    // only settings the preset really has, kept inside their range
    const current = patch.preset || s.project.clips.find((c) => ids.has(c.id))?.anim?.preset
    const knobs = findPreset(current)?.knobs || []
    const clean: Record<string, number> = {}
    for (const [id, v] of Object.entries(a.set)) {
      const kn = knobs.find((k) => k.id === id)
      if (!kn) throw new Error(`"${current}" has no setting called "${id}". It has: ${knobs.map((k) => k.id).join(', ') || 'none'}`)
      clean[id] = clampTo(v, kn.min, kn.max, kn.value)
    }
    patch.set = clean
  }
  let next = withAnim(s.project, ids, patch)
  if (a.reset) {
    next = {
      ...next,
      clips: next.clips.map((c) => {
        if (!ids.has(c.id) || !c.anim) return c
        const { speed: _s, delay: _d, out: _o, set: _set, ...rest } = c.anim
        return { ...c, anim: rest }
      })
    }
  }
  commit(next)
  return { clips: ids.size, preset: next.clips.find((c) => ids.has(c.id))?.anim?.preset || null }
}

// look: the name of a saved or ready-made title style ("Lower third"). motion: the name of a motion preset
// ("Stomp"): the title is animated and, unless you give text / style, starts with sample words and the preset's type.
// Without either, new text copies the last text's look.
export function addText(a: { text?: string; time?: number; duration?: number; track?: string; style?: Partial<TextProps>; look?: string; motion?: string } = {}): string {
  const s = getState()
  const last = [...s.project.clips].reverse().find((c) => c.kind === 'text' && c.text)?.text
  const look = a.look ? findTextStyle(a.look) : undefined
  if (a.look && !look) throw new Error(`No title style called "${a.look}". There are: ${listStyles().text.map((x) => x.name).join(', ')}`)
  const preset = a.motion ? findPreset(a.motion) : undefined
  if (a.motion && !preset) throw new Error(`No motion preset called "${a.motion}". There are: ${MOTION_PRESETS.map((p) => p.name).join(', ')}`)
  const basis = look ? look.style : preset ? { ...MOTION_TYPE, size: preset.size } : last ? { ...last, x: DEFAULT_TEXT.x, y: DEFAULT_TEXT.y } : {}
  const text: TextProps = { ...DEFAULT_TEXT, ...basis, ...cleanText(a.style), text: a.text ?? (preset ? preset.sample : DEFAULT_TEXT.text) }
  let { project, id } = addTextClip(s.project, a.time ?? getPlayhead().time, a.duration ?? 5, text, a.track)
  if (look && (look.fadeIn || look.fadeOut)) project = withFades(project, new Set([id]), { fadeIn: look.fadeIn || 0, fadeOut: look.fadeOut || 0 })
  const anim = preset ? { preset: preset.name } : look?.anim
  if (anim) project = withAnim(project, new Set([id]), anim)
  commit(project)
  setState({ selection: [id], sideTab: 'clip' })
  return id
}
// Change a text clip: its words and/or any look setting (see TextProps).
export function setText(a: { id?: string; ids?: string[] } & Partial<TextProps>): number {
  const s = getState()
  const want = a.ids?.length ? a.ids : a.id ? [a.id] : s.selection
  const ids = new Set(s.project.clips.filter((c) => want.includes(c.id) && c.kind === 'text').map((c) => c.id))
  if (!ids.size) throw new Error('No text clip to change: pass id, or select a text clip first.')
  commit(withText(s.project, ids, cleanText(a as Record<string, unknown>)))
  return ids.size
}
// Each text clip drawn as a transparent picture, for the export.
// A still title is one picture. An animated one is a picture per frame while it moves, then one
// held picture; only the part inside the export range is made.
export async function textImagesFor(project: Project, range: ExportRange | null = null): Promise<Record<string, TextPicture>> {
  const out: Record<string, TextPicture> = {}
  // (the masks go the same way: each one a picture the export multiplies its clip by, named "mask:<clip id>";
  // a mask that moves is a run of pictures)
  const masks = await maskImagesFor(project, range, (n) => status(`Preparing moving masks… ${n} pictures`))
  for (const [id, picture] of Object.entries(masks)) out[`mask:${id}`] = picture
  const { width: W, height: H, fps } = project.settings
  const hidden = new Set(project.tracks.filter((t) => t.hidden).map((t) => t.id))
  const R0 = range ? range.start : 0
  const R1 = range ? range.end : projectDuration(project)
  const blends = clipBlends(project)
  const moves = (c: Project['clips'][number]) => !!(c.anim && findPreset(c.anim.preset))
  const drawn = (c: Project['clips'][number]) => (c.kind === 'text' && !!c.text) || (c.kind === 'shape' && !!c.shape) || (c.kind === 'scene' && !!c.scene)
  const animated = project.clips.filter((c) => drawn(c) && (c.kind === 'scene' ? sceneMoves(c) : moves(c) || hasPictureKeys(c)) && !hidden.has(c.trackId))
  let sheet: HTMLCanvasElement | null = null
  // one frame of a keyframed title that has no motion preset
  const plainFrame = (t: Parameters<typeof drawTextClip>[3]) => {
    sheet ||= document.createElement('canvas')
    if (sheet.width !== W || sheet.height !== H) {
      sheet.width = W
      sheet.height = H
    }
    const ctx = sheet.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, W, H)
    drawTextClip(ctx, W, H, t)
    return sheet
  }
  let made = 0
  for (const c of project.clips) {
    if (hidden.has(c.trackId) || !drawn(c)) continue
    if (!animated.includes(c)) {
      out[c.id] = c.kind === 'scene' ? sceneFrame(W, H, sceneAt(c,c.start,W/H)).toDataURL('image/png') : c.kind === 'shape' ? shapeFrame(W, H, c.shape!).toDataURL('image/png') : renderTextPng(W, H, c.text!)
      continue
    }
    const win = clipWindow(c, blends.get(c.id), R0, R1, fps)
    if (!win) continue
    // A picture per frame while something moves (the preset coming in, playing out again at the end,
    // or keyframes running); while nothing moves, one picture stands for all those frames.
    // (a camera that shakes moves for the whole clip)
    const lastKey = c.kind === 'scene' && continuousScene(c) ? Infinity : lastKeyTime(c)
    const images: string[] = []
    const items: { image: number; frames: number }[] = []
    const frames = win.f1 - win.f0
    let hold = -1 // the picture that stands for the frames where nothing moves
    for (let j = 0; j < frames; j++) {
      const local = R0 + (win.f0 + j) / fps - c.start
      const moving = local < lastKey || (c.kind === 'text' && moves(c) && motionMoving(c.text!, c.anim!, local, c.duration))
      if (!moving && hold >= 0) {
        const lastItem = items[items.length - 1]
        if (lastItem.image === hold) lastItem.frames++
        else items.push({ image: hold, frames: 1 })
        continue
      }
      if (c.kind === 'scene') images.push(shotFrame(W, H, c, c.start + local, fps).toDataURL('image/png'))
      else if (c.kind === 'shape') images.push(shapeFrame(W, H, shapeAt(c, c.start + local)).toDataURL('image/png'))
      else {
        const look = c.keys ? textAt(c, c.start + local) : c.text!
        images.push((moves(c) ? motionFrame(W, H, look, c.anim!, local, c.duration) : plainFrame(look)).toDataURL('image/png'))
      }
      items.push({ image: images.length - 1, frames: 1 })
      hold = moving ? -1 : images.length - 1
      if (++made % 4 === 0) {
        status(c.kind === 'scene' ? `Drawing the 3D shot… ${made} pictures` : `Preparing animated titles… ${made} pictures`)
        await new Promise((r) => setTimeout(r)) // let the window breathe
      }
    }
    out[c.id] = { images, items }
  }
  return out
}

// ---- captions ----
// Transcribe the audio of media files (default: every file on the timeline that has sound and no
// transcript yet) and turn captions on. Runs on this computer; one file at a time.
export async function transcribeMedia(a: { mediaIds?: string[]; redo?: boolean; captions?: boolean } = {}): Promise<{ transcribed: string[]; words: number }> {
  const start = getState().project
  const onTimeline = new Set(start.clips.map((c) => c.mediaId))
  const todo = start.media.filter(
    (m) => m.hasAudio && !m.sequenceId && (a.mediaIds?.length ? a.mediaIds.includes(m.id) : onTimeline.has(m.id)) && (a.redo || !start.transcripts?.[m.id])
  )
  if (!todo.length) {
    if (start.captions && !start.captions.on && a.captions !== false) setCaptions({ on: true })
    return { transcribed: [], words: 0 }
  }
  const off = window.api.onSpeechProgress((p) => {
    const i = todo.findIndex((m) => m.id === p.mediaId)
    if (i >= 0) setState({ speech: { name: todo[i].name, fraction: p.fraction, done: i, total: todo.length } })
  })
  const got: Record<string, Transcript> = {}
  try {
    for (let i = 0; i < todo.length; i++) {
      setState({ speech: { name: todo[i].name, fraction: 0, done: i, total: todo.length } })
      got[todo[i].id] = await window.api.transcribe(todo[i].id, todo[i].path, getState().project.captions?.vocab || '')
    }
  } finally {
    off()
    setState({ speech: null })
    if (Object.keys(got).length) {
      const p = getState().project
      commit({
        ...p,
        transcripts: { ...(p.transcripts || {}), ...got },
        captions: { on: a.captions === false ? !!p.captions?.on : true, style: p.captions?.style || CAPTION_STYLES[0], vocab: p.captions?.vocab }
      })
      if (a.captions !== false) setState({ sideTab: 'captions' })
    }
  }
  const words = Object.values(got).reduce((n, t) => n + t.words.length, 0)
  status(`Transcribed ${Object.keys(got).length} file(s), ${words} words`)
  return { transcribed: Object.keys(got), words }
}

// Turn captions on/off, pick a style by name, change style values, or set the names-to-get-right list.
export function setCaptions(a: { on?: boolean; preset?: string; style?: Partial<CaptionStyle>; vocab?: string }): void {
  const p = getState().project
  const cur = p.captions || { on: true, style: CAPTION_STYLES[0] }
  let style = cur.style
  if (a.preset !== undefined) {
    const found = findCaptionStyle(String(a.preset))?.style
    if (!found) throw new Error(`Unknown caption style "${a.preset}". Styles: ${listStyles().captions.map((s) => s.name).join(', ')}`)
    style = { ...found, y: a.style?.y ?? found.y }
  }
  if (a.style) style = { ...style, ...a.style }
  commit({ ...p, captions: { on: a.on ?? cur.on, style, vocab: a.vocab ?? cur.vocab } })
}

function setWords(changes: { mediaId: string; index: number; w: string }[]): void {
  const p = getState().project
  const transcripts = { ...(p.transcripts || {}) }
  for (const ch of changes) {
    const t = transcripts[ch.mediaId]
    if (!t || !t.words[ch.index]) continue
    if (transcripts[ch.mediaId] === p.transcripts?.[ch.mediaId]) transcripts[ch.mediaId] = { ...t, words: [...t.words] }
    transcripts[ch.mediaId].words[ch.index] = { ...transcripts[ch.mediaId].words[ch.index], w: ch.w }
  }
  commit({ ...p, transcripts })
}

const wordNorm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']+/g, '')

// Once a caption is changed by hand it keeps exactly its words: the automatic line breaking no
// longer moves words in or out of it. `groups` are the captions (lists of word numbers).
function pinCaptions(words: Word[], groups: number[][]): Word[] {
  const out = [...words]
  let lastIndex = -1
  for (const g of groups) {
    const shown = g.filter((i) => out[i]?.w)
    shown.forEach((i, k) => {
      const { b: _b, j: _j, ...rest } = out[i]
      out[i] = k === 0 ? { ...rest, b: 1 } : { ...rest, j: 1 }
    })
    if (shown.length) lastIndex = Math.max(lastIndex, shown[shown.length - 1])
  }
  // the caption after them starts on its own first word
  for (let i = lastIndex + 1; lastIndex >= 0 && i < out.length; i++) {
    if (!out[i].w) continue
    if (!out[i].b) {
      const { j: _j, ...rest } = out[i]
      out[i] = { ...rest, b: 1 }
    }
    break
  }
  return out
}
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)

// Rewrite one caption. Words you did not change keep their own timing. Where you changed, added
// or removed words, the new words share the time of the words they replace (longer words get
// more of it), so the caption still starts and ends when it did.
export function setCueText(cue: Cue, text: string): void {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  const old = cue.words
  const p = getState().project
  const mediaId = old[0].mediaId
  const t = p.transcripts?.[mediaId]
  if (!t) return
  const i0 = old[0].index
  let i1 = old[old.length - 1].index
  let words = [...t.words]
  if (!parts.length) {
    for (const w of old) words[w.index] = { ...words[w.index], w: '' }
  } else if (parts.length === old.length) {
    old.forEach((w, i) => (words[w.index] = { ...words[w.index], w: parts[i] }))
  } else {
    let pre = 0
    while (pre < Math.min(parts.length, old.length) && wordNorm(parts[pre]) === wordNorm(old[pre].w)) pre++
    let suf = 0
    while (suf < Math.min(parts.length, old.length) - pre && wordNorm(parts[parts.length - 1 - suf]) === wordNorm(old[old.length - 1 - suf].w)) suf++
    // words added between two words that stayed: they share the time of a neighbour
    if (old.length - pre - suf === 0) {
      if (pre > 0) pre--
      else suf--
    }
    const oldMid = old.slice(pre, old.length - suf)
    const newMid = parts.slice(pre, parts.length - suf)
    const first = oldMid[0].index
    const last = oldMid[oldMid.length - 1].index
    // unchanged words may still have new capitals or punctuation
    old.forEach((w, i) => {
      const k = i < pre ? i : i >= old.length - suf ? parts.length - (old.length - i) : -1
      if (k >= 0) words[w.index] = { ...words[w.index], w: parts[k] }
    })
    if (!newMid.length) {
      for (const w of oldMid) words[w.index] = { ...words[w.index], w: '' }
    } else {
      const s0 = t.words[first].s
      const e0 = t.words[last].e
      const weights = newMid.map((w) => w.length + 1)
      const total = weights.reduce((n, x) => n + x, 0)
      let at = s0
      const made: Word[] = newMid.map((w, i) => {
        const s = at
        at = i === newMid.length - 1 ? e0 : at + ((e0 - s0) * weights[i]) / total
        return { s: Math.round(s * 1000) / 1000, e: Math.round(at * 1000) / 1000, w }
      })
      if (t.words[last].h) made[made.length - 1].h = 1
      words.splice(first, last - first + 1, ...made)
      i1 += made.length - (last - first + 1)
    }
  }
  if (parts.length) words = pinCaptions(words, [range(i0, i1)])
  commit({ ...p, transcripts: { ...p.transcripts, [mediaId]: { ...t, words } } })
}

// Change when a caption shows (timeline seconds). Its words are stretched to fit, the caption
// keeps its own words from then on, and it ends exactly at `end`. With live: true the change is
// shown without an undo step (a drag in progress; the drag commits at the end).
export function setCueTiming(cue: Cue, start: number, end: number, live = false): void {
  const p = getState().project
  const clip = p.clips.find((c) => c.id === cue.clip)
  const mediaId = cue.words[0].mediaId
  const t = p.transcripts?.[mediaId]
  if (!clip || !t) return
  const i0 = cue.words[0].index
  const i1 = cue.words[cue.words.length - 1].index
  const toSource = (x: number) => sourceAt(clip, x)
  const S = t.words[i0].s
  const E = t.words[i1].e
  // never into the words of the captions around it
  const lo = i0 > 0 ? t.words[i0 - 1].e : 0
  const hi = i1 + 1 < t.words.length ? t.words[i1 + 1].s : Infinity
  let S2 = Math.max(lo, toSource(start))
  let E2 = Math.min(hi, toSource(end))
  if (E2 - S2 < 0.08) {
    if (Math.abs(toSource(start) - S) > Math.abs(toSource(end) - E)) S2 = E2 - 0.08
    else E2 = S2 + 0.08
  }
  const k = (E2 - S2) / Math.max(0.001, E - S)
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  let words = t.words.map((w, i) => {
    if (i < i0 || i > i1) return w
    const out: Word = { ...w, s: r3(S2 + (w.s - S) * k), e: r3(S2 + (w.e - S) * k) }
    if (i === i1) out.h = 1
    return out
  })
  words = pinCaptions(words, [range(i0, i1)])
  const next = { ...p, transcripts: { ...p.transcripts, [mediaId]: { ...t, words } } }
  if (live) setLive(next)
  else commit(next)
}

// Break a caption in two before its word number `at` (1 = before the second word).
export function splitCue(cue: Cue, at: number): void {
  if (at <= 0 || at >= cue.words.length) return
  const p = getState().project
  const mediaId = cue.words[0].mediaId
  const t = p.transcripts?.[mediaId]
  if (!t) return
  const idx = cue.words.map((w) => w.index)
  const words = pinCaptions(t.words, [idx.slice(0, at), idx.slice(at)])
  commit({ ...p, transcripts: { ...p.transcripts, [mediaId]: { ...t, words } } })
}

// Join a caption with the one after it (they must be in the same clip).
export function joinCueWithNext(cue: Cue): boolean {
  const p = getState().project
  const cues = captionCues(p)
  const i = cues.findIndex((c) => c.clip === cue.clip && c.words[0].index === cue.words[0].index && c.words[0].mediaId === cue.words[0].mediaId)
  const next = cues[i + 1]
  if (i < 0 || !next || next.clip !== cue.clip) return false
  const mediaId = cue.words[0].mediaId
  const t = p.transcripts?.[mediaId]
  if (!t) return false
  let words = [...t.words]
  // the first caption no longer ends by hand: it runs on into the joined words
  const lastIdx = cue.words[cue.words.length - 1].index
  if (words[lastIdx].h) {
    const { h: _h, ...keep } = words[lastIdx]
    words[lastIdx] = keep
  }
  words = pinCaptions(words, [[...cue.words.map((w) => w.index), ...next.words.map((w) => w.index)]])
  commit({ ...p, transcripts: { ...p.transcripts, [mediaId]: { ...t, words } } })
  return true
}

// For the AI: change caption number i (from getCaptions): its text, its start and/or end, split it or join it with the next.
export function setCaption(a: { i: number; text?: string; start?: number; end?: number; splitAt?: number; joinNext?: boolean }): void {
  const find = () => {
    const cue = captionCues(getState().project)[a.i]
    if (!cue) throw new Error(`There is no caption ${a.i}. getCaptions lists them.`)
    return cue
  }
  if (a.text !== undefined) setCueText(find(), a.text)
  if (a.start !== undefined || a.end !== undefined) {
    const cue = find()
    setCueTiming(cue, a.start ?? cue.start, a.end ?? cue.end)
  }
  if (a.splitAt !== undefined) splitCue(find(), a.splitAt)
  if (a.joinNext) joinCueWithNext(find())
}

// Find a word or phrase in the captions and replace it everywhere (ignores capitals and punctuation when matching).
export function replaceInCaptions(a: { find: string; replace: string }): number {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9']+/g, '')
  const want = a.find.trim().split(/\s+/).map(norm).filter(Boolean)
  if (!want.length) return 0
  const p = getState().project
  const changes: { mediaId: string; index: number; w: string }[] = []
  let count = 0
  for (const [mediaId, t] of Object.entries(p.transcripts || {})) {
    const idx = t.words.map((w, i) => ({ w, i })).filter((x) => x.w.w) // skip words already removed
    for (let k = 0; k + want.length <= idx.length; k++) {
      if (!want.every((token, j) => norm(idx[k + j].w.w) === token)) continue
      const lastWord = idx[k + want.length - 1].w.w
      const trailing = (/[.,!?;:]+$/.exec(lastWord) || [''])[0]
      want.forEach((_, j) => changes.push({ mediaId, index: idx[k + j].i, w: j === 0 ? a.replace.trim() + trailing : '' }))
      count++
      k += want.length - 1
    }
  }
  if (count) setWords(changes)
  return count
}

// The captions as they will show on the timeline right now.
export function getCaptions(): { on: boolean; style: string; captions: { i: number; start: number; end: number; text: string }[] } {
  const p = getState().project
  return {
    on: !!p.captions?.on,
    style: p.captions?.style.name || '',
    captions: captionCues(p).map((c, i) => ({ i, start: Math.round(c.start * 1000) / 1000, end: Math.round(c.end * 1000) / 1000, text: c.words.map((w) => w.w).join(' ') }))
  }
}

// ---- editing by transcript ----
const r3 = (x: number) => Math.round(x * 1000) / 1000
const secs = (x: number) => (x >= 60 ? `${Math.floor(x / 60)}m ${Math.round(x % 60)}s` : `${x.toFixed(1)}s`)

// The spoken words on the timeline in order, with the pauses between them. `i` is what cutWords takes.
export function getTranscript(): { text: string; duration: number; tokens: { i: number; start: number; end: number; w?: string; pause?: 'silent' | 'sound' }[] } {
  const p = getState().project
  const tokens = scriptTokens(p)
  return {
    text: tokens.filter((t) => t.kind === 'word').map((t) => t.w).join(' '),
    duration: r3(projectDuration(p)),
    tokens: tokens.map((t, i) => (t.kind === 'word' ? { i, start: r3(t.start), end: r3(t.end), w: t.w } : { i, start: r3(t.start), end: r3(t.end), pause: t.quiet ? 'silent' : 'sound' }))
  }
}

// Remove stretches of time from every unlocked track and close the gaps. One undo step.
export function cutTime(ranges: Range[], what = 'Cut'): { cuts: number; removed: number } {
  const s = getState()
  const { project, removed, cuts } = cutRanges(s.project, ranges)
  if (!cuts.length) return { cuts: 0, removed: 0 }
  commit(project)
  const left = new Set(project.clips.map((c) => c.id))
  setState({ selection: s.selection.filter((id) => left.has(id)), cutPreview: [] })
  engine.pause()
  engine.seek(Math.max(0, cuts[0].start - 1))
  status(`${what}: ${cuts.length} cut${cuts.length > 1 ? 's' : ''}, ${secs(removed)} shorter. Space plays the join; Ctrl+Z brings it back.`)
  return { cuts: cuts.length, removed: r3(removed) }
}

// Cut words out of the edit: by their place in getTranscript ({from, to}, both included), or by what is
// said ({text: "the phrase"}, every time it is said unless all is false).
export function cutWords(a: { from?: number; to?: number; text?: string; all?: boolean }): { cuts: number; removed: number } {
  const tokens = scriptTokens(getState().project)
  let spans: { from: number; to: number }[] = []
  if (a.text) {
    spans = findPhrase(tokens, a.text)
    if (!spans.length) throw new Error(`"${a.text}" is not said on the timeline.`)
    if (a.all === false) spans = spans.slice(0, 1)
  } else if (a.from !== undefined) spans = [{ from: Number(a.from), to: Number(a.to ?? a.from) }]
  else throw new Error('cutWords needs {from, to} or {text}.')
  const ranges = spans.map((sp) => tokenRange(tokens, sp.from, sp.to)).filter((r): r is Range => !!r)
  return cutTime(ranges, 'Words removed')
}

// Take out "um", "uh" and the like (or your own list of words and phrases). dryRun only counts them.
export function removeFillers(a: { words?: string[]; dryRun?: boolean } = {}): { found: string[]; cuts: number; removed: number } {
  const list = a.words?.length ? a.words : DEFAULT_FILLERS
  const { ranges, found } = fillerRanges(scriptTokens(getState().project), list)
  if (a.dryRun || !ranges.length) return { found, cuts: ranges.length, removed: r3(ranges.reduce((n, r) => n + r.end - r.start, 0)) }
  return { found, ...cutTime(ranges, 'Filler words removed') }
}

// Shorten silent pauses longer than `longerThan` seconds so about `leave` seconds stay. dryRun only counts them.
export function tightenPauses(a: { longerThan?: number; leave?: number; dryRun?: boolean } = {}): { cuts: number; removed: number } {
  const longerThan = Math.max(0.3, Number(a.longerThan ?? 0.75))
  const leave = Math.max(0.1, Math.min(longerThan, Number(a.leave ?? 0.35)))
  const { ranges, saved } = pauseRanges(scriptTokens(getState().project), longerThan, leave)
  if (a.dryRun || !ranges.length) return { cuts: ranges.length, removed: r3(saved) }
  return cutTime(ranges, 'Pauses tightened')
}

// The captions of an export as a strip of pictures (see CaptionLayer), drawn by the same code as the preview.
export function captionLayerFor(project: Project, range: ExportRange | null): CaptionLayer | null {
  const p = range ? sliceProject(project, range.start, range.end) : project
  if (!p.captions?.on) return null
  const cues = captionCues(p)
  if (!cues.length) return null
  const { width: W, height: H, fps } = p.settings
  const style = p.captions.style
  const total = Math.round((range ? range.end - range.start : projectDuration(p)) * fps)
  const band = captionBand(W, H, style, cues)
  const fr = (t: number) => Math.max(0, Math.min(total, Math.round(t * fps)))
  const items: CaptionLayer['items'] = []
  let at = 0
  const show = (f0: number, f1: number, cue: Cue, active: number) => {
    f0 = Math.max(f0, at)
    if (f1 <= f0) return
    if (f0 > at) items.push({ frames: f0 - at })
    items.push({ png: renderCaptionStrip(W, H, band, style, cue, active), frames: f1 - f0 })
    at = f1
  }
  for (const cue of cues) {
    if (!style.highlight) show(fr(cue.start), fr(cue.end), cue, -1)
    else
      cue.words.forEach((w, i) => {
        const from = i === 0 ? cue.start : w.ts
        const to = i === cue.words.length - 1 ? cue.end : cue.words[i + 1].ts
        show(fr(from), fr(to), cue, i)
      })
  }
  if (at < total) items.push({ frames: total - at })
  return { top: band.top, blank: renderCaptionStrip(W, H, band, style, null, -1), items }
}

// ---- notes ----
function setNotes(notes: Note[]): void {
  const p = getState().project
  commit({ ...p, notes: [...notes].sort((a, b) => a.time - b.time) })
}

export function addNote(a: { id?: string; time?: number; text: string; area?: NoteArea; image?: string; author?: 'user' | 'ai' }): Note {
  const p = getState().project
  const note: Note = {
    id: a.id || newId('note'),
    time: snap(Math.max(0, a.time ?? getPlayhead().time)),
    text: String(a.text || ''),
    author: a.author === 'ai' ? 'ai' : 'user',
    resolved: false,
    created: new Date().toISOString()
  }
  if (a.area) note.area = a.area
  if (a.image) note.image = a.image
  setNotes([...(p.notes || []), note])
  return note
}

// A note made in the viewer: saves a picture of the frame with the circle on it,
// so the AI sees exactly what was pointed at.
export async function addUserNote(text: string, area: NoteArea | null, rect: { x: number; y: number; width: number; height: number }): Promise<void> {
  const s = getState()
  const id = newId('note')
  let image: string | undefined
  if (s.file) {
    // Full-quality picture of the frame with the circle drawn on it (sharper than a screen grab,
    // so small text stays readable). Falls back to a screen grab of the viewer.
    let dataUrl: string | null = null
    try {
      const c = engine.frameCanvas(1280)
      if (c) {
        if (area) {
          const g = c.getContext('2d')!
          const draw = (color: string, width: number) => {
            g.strokeStyle = color
            g.lineWidth = width
            g.beginPath()
            g.ellipse((area.x + area.w / 2) * c.width, (area.y + area.h / 2) * c.height, (area.w * c.width) / 2, (area.h * c.height) / 2, 0, 0, Math.PI * 2)
            g.stroke()
          }
          const w = Math.max(4, Math.round(Math.max(c.width, c.height) / 200))
          draw('#000', w + 4)
          draw('#ffd23f', w)
        }
        dataUrl = c.toDataURL('image/jpeg', 0.9)
      }
    } catch {
      dataUrl = null
    }
    const saved = dataUrl ? window.api.saveNoteImage(s.file, id, dataUrl) : window.api.captureNote(s.file, id, rect)
    image = (await saved.catch(() => null)) || undefined
  }
  const note = addNote({ id, text, area: area || undefined, image })
  // Held until "Send notes" (the default), or handed over at once: the owner's choice in the AI panel.
  const how = noteSending()
  if (how.mode === 'now' && how.to) handOver([note.id])
  setState({ sideTab: 'notes' })
  const hint = s.file ? '' : ' (save the project to also keep a picture with each note)'
  // (the count already has this note in it)
  const wait = how.to && how.mode === 'hold' ? ` ${how.waiting <= 1 ? 'It waits' : `${how.waiting} notes wait`} until you press "Send notes".` : ''
  status(`Note added at ${formatTC(note.time, s.project.settings.fps)}${hint}.${wait}`)
}

// ---- handing notes to an AI ----
const AI_NAMES = { claude: 'Claude Code', codex: 'Codex' } as const
// Who would get notes right now: the AI in a chat that is watching, else the one picked in "New notes go to".
const notesGoTo = (): string | null => {
  const s = getState()
  return s.aiListening ? 'the AI in your chat' : s.agent.helper !== 'off' ? AI_NAMES[s.agent.helper] : null
}
function handOver(ids: string[]): void {
  window.api.sendNotes(ids)
  setState({ notesQueued: [...new Set([...getState().notesQueued, ...ids])] })
}
// How the owner's notes reach an AI, and how many are where. mode "hold": notes wait until they
// are sent together; "now": each goes the moment it is saved. to: who gets them (null = nobody is
// set to). waiting: written, not handed over; queued: sent, the AI has not picked them up yet;
// unanswered: handed over, no reply came back.
export function noteSending(): { mode: 'hold' | 'now'; to: string | null; waiting: number; queued: number; unanswered: number } {
  const s = getState()
  const notes = s.project.notes || []
  const queued = new Set(s.notesQueued)
  return {
    mode: s.agent.send === 'now' ? 'now' : 'hold',
    to: notesGoTo(),
    waiting: notes.filter((n) => noteWaiting(n) && !queued.has(n.id)).length,
    queued: notes.filter((n) => queued.has(n.id)).length,
    unanswered: notes.filter((n) => noteUnanswered(n) && !queued.has(n.id)).length
  }
}
// "hold" (notes wait for Send notes) or "now" (each note goes as it is saved). Kept with the editor.
export async function setNoteSending(a: { mode: string } | string): Promise<{ mode: 'hold' | 'now' }> {
  const want = String(typeof a === 'string' ? a : a?.mode).toLowerCase()
  if (want !== 'hold' && want !== 'now') throw new Error('setNoteSending: mode is "hold" (notes wait until Send notes) or "now" (each note goes the moment it is saved).')
  setState({ agent: await window.api.setNoteSending(want) })
  return { mode: want }
}
// Send notes to the AI together: the ones that are waiting, or the given ids (also notes that
// were sent before and got no answer). One hand-over = one run that reads them all.
export function sendNotes(a: { ids?: string[]; unanswered?: boolean } = {}): { sent: number; to: string } {
  const s = getState()
  const to = notesGoTo()
  if (!to) throw new Error('No AI is set to get your notes. In the Working with AI panel, set "New notes go to" to Claude Code or Codex, or tell the AI in your chat to watch your notes.')
  const queued = new Set(s.notesQueued)
  const notes = (s.project.notes || []).filter((n) => n.author !== 'ai' && !n.resolved && !queued.has(n.id))
  const pick = a.ids?.length ? notes.filter((n) => a.ids!.includes(n.id)) : notes.filter(a.unanswered ? noteUnanswered : noteWaiting)
  if (!pick.length) throw new Error(a.ids?.length ? 'Those notes are done, or already on their way.' : a.unanswered ? 'Every note that was sent has an answer.' : 'No note is waiting to be sent.')
  handOver(pick.map((n) => n.id))
  const busy = !s.aiListening && !!s.agent.busy
  status(`${pick.length === 1 ? 'Your note goes' : `Your ${pick.length} notes go`} to ${to}${pick.length > 1 ? ' together' : ''}${busy ? ', as soon as it has finished what it is doing' : ''}.`)
  return { sent: pick.length, to }
}
// (main says which notes an AI really picked up: they get the date, and leave the queue)
function notesSent(ids: string[]): void {
  const s = getState()
  const got = new Set(ids)
  setState({ notesQueued: s.notesQueued.filter((id) => !got.has(id)) })
  const notes = s.project.notes || []
  if (!notes.some((n) => got.has(n.id) && !n.sent)) return
  const at = new Date().toISOString()
  // (not an undo step: nothing the owner did)
  setState({ project: { ...getState().project, notes: notes.map((n) => (got.has(n.id) && !n.sent ? { ...n, sent: at } : n)) }, dirty: true })
}
// (nobody could take them: they are waiting again)
function notesBack(ids: string[]): void {
  const back = new Set(ids)
  setState({ notesQueued: getState().notesQueued.filter((id) => !back.has(id)) })
}

export function updateNote(id: string, patch: Partial<Pick<Note, 'text' | 'reply' | 'resolved'>>): Note {
  const notes = getState().project.notes || []
  const old = notes.find((n) => n.id === id)
  if (!old) throw new Error(`No note with id "${id}".`)
  const next = { ...old, ...patch }
  setNotes(notes.map((n) => (n.id === id ? next : n)))
  return next
}

export function deleteNote(id: string): void {
  setNotes((getState().project.notes || []).filter((n) => n.id !== id))
}

// ---- export ----
export async function loadExportPresets(): Promise<void> {
  const list = await window.api.getExportPresets()
  setState({ exportPresets: (Array.isArray(list) ? list : []).map((p) => ({ ...cleanPreset(p as Partial<ExportPreset>), mine: true })) })
}
// every preset: the ready-made ones, then the user's own
export const allExportPresets = (): ExportPreset[] => [...EXPORT_PRESETS, ...getState().exportPresets]
// The presets, with what each would make from the sequence as it is now.
export const listExportPresets = () => {
  const seq = getState().project.settings
  return allExportPresets().map((p) => {
    const o = resolveExport(p, seq)
    return { id: p.id, name: p.name, what: p.what || '', mine: !!p.mine, format: o.format, file: o.ext, ...(o.video ? { width: o.width, height: o.height, fps: o.fps, fit: o.reshape ? o.fit : undefined, quality: p.quality || 'high' } : {}), loudness: o.loudness }
  })
}
// Save a preset of your own (a name that is already yours is replaced). Kept with the editor, for every project.
export async function saveExportPreset(a: Partial<ExportPreset> & { name: string }): Promise<{ name: string; id: string }> {
  const name = String(a.name || '').trim()
  if (!name) throw new Error('The preset needs a name.')
  if (EXPORT_PRESETS.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error(`"${name}" is the name of a ready-made preset. Pick another name.`)
  const mine = getState().exportPresets
  const old = mine.find((p) => p.name.toLowerCase() === name.toLowerCase())
  const preset: ExportPreset = { ...cleanPreset({ ...a, id: old?.id || undefined, name }), mine: true }
  delete preset.group
  const next = old ? mine.map((p) => (p === old ? preset : p)) : [...mine, preset]
  setState({ exportPresets: next })
  await window.api.setExportPresets(next.map(({ mine: _m, ...rest }) => rest))
  return { name: preset.name, id: preset.id }
}
export async function deleteExportPreset(a: { name: string } | string): Promise<{ removed: number }> {
  const ref = String(typeof a === 'string' ? a : a.name).toLowerCase()
  const mine = getState().exportPresets
  const next = mine.filter((p) => p.name.toLowerCase() !== ref && p.id.toLowerCase() !== ref)
  if (next.length === mine.length) {
    if (EXPORT_PRESETS.some((p) => p.name.toLowerCase() === ref || p.id === ref)) throw new Error('The ready-made presets cannot be removed.')
    return { removed: 0 }
  }
  setState({ exportPresets: next })
  await window.api.setExportPresets(next.map(({ mine: _m, ...rest }) => rest))
  return { removed: mine.length - next.length }
}
// The preset an export uses: a named one (or "match"), with any settings given on top of it.
export function exportPresetFor(a: { preset?: string; format?: string; width?: number; height?: number; fit?: string; fps?: number; quality?: string; loudness?: number | null }): ExportPreset {
  let base: ExportPreset = EXPORT_PRESETS[0]
  if (a.preset) {
    const found = findExportPreset(allExportPresets(), a.preset)
    if (!found) throw new Error(`No export preset called "${a.preset}". There are: ${allExportPresets().map((p) => p.name).join(', ')}`)
    base = found
  }
  const over: Partial<ExportPreset> = {}
  if (a.format !== undefined) {
    if (!FORMATS.some((f) => f.id === a.format)) throw new Error(`No format called "${a.format}". There are: ${FORMATS.map((f) => f.id).join(', ')}`)
    over.format = a.format as ExportPreset['format']
  }
  if (a.width !== undefined || a.height !== undefined) {
    if (!(Number(a.width) >= 16 && Number(a.height) >= 16)) throw new Error('Give both width and height (in pixels).')
    over.width = Number(a.width)
    over.height = Number(a.height)
  }
  if (a.fit !== undefined) {
    if (!FIT_MODES.some((m) => m.id === a.fit)) throw new Error(`fit is one of: ${FIT_MODES.map((m) => m.id).join(', ')}`)
    over.fit = a.fit as ExportPreset['fit']
  }
  if (a.fps !== undefined) over.fps = Number(a.fps)
  if (a.quality !== undefined) {
    if (!QUALITIES.some((q) => q.id === a.quality)) throw new Error(`quality is one of: ${QUALITIES.map((q) => q.id).join(', ')}`)
    over.quality = a.quality as ExportPreset['quality']
  }
  const merged = { ...base, ...over }
  if (a.loudness !== undefined) merged.loudness = a.loudness
  return merged
}
// The file name with the ending its format needs ("clip" or "clip.mp4" -> "clip.mov" for ProRes).
export const withExportExt = (file: string, ext: string) => (new RegExp(`\\.${ext}$`, 'i').test(file) ? file : file.replace(/\.(mp4|mov|wav|mp3|m4a|mkv)$/i, '') + '.' + ext)

// range: 'all' (default) = whole sequence, 'inout' = the marked In/Out range, or exact times.
// preset: a preset by name ("Reels", "YouTube 1080p", "Master", one of your own; see listExportPresets);
// left out = the sequence's own size as MP4. format / width / height / fit / fps / quality / loudness
// change single settings on top of it. loudness: LUFS to bring the mix to (null = as mixed).
// The file gets the ending its format needs: the result says where it really went.
// captionsFile: true (or 'srt' / 'vtt') also saves the captions as a file next to it, with the same name.
// encoder: "gpu" (the graphics card, when one works here: faster, a larger file) or "cpu" (the
// processor) for THIS export; left out = what the owner set in the Export window. The result's
// madeBy says who really made the file, and note says so when the card gave up and the processor took over.
export async function exportTo(
  a: string | { path: string; range?: 'all' | 'inout' | ExportRange; preset?: string; format?: string; width?: number; height?: number; fit?: string; fps?: number; quality?: string; loudness?: number | null; captionsFile?: boolean | string; encoder?: string }
): Promise<{ outputPath: string; start: number; end: number; format: string; width?: number; height?: number; fps?: number; loudness?: { before: number | null; gain: number; limited: boolean }; captionsFile?: string; madeBy?: string; note?: string }> {
  const project = getState().project
  const want = typeof a === 'string' ? 'all' : (a.range ?? 'all')
  let range: ExportRange | null = null
  if (want === 'inout') {
    range = rangeOf(project)
    if (!range) throw new Error('No In/Out range is marked.')
  } else if (want !== 'all') range = { start: Number(want.start), end: Number(want.end) }
  const preset = exportPresetFor(typeof a === 'string' ? {} : a)
  const output = withEncoder(resolveExport(preset, project.settings), typeof a === 'string' ? undefined : a.encoder)
  const loudness = output.loudness === null ? null : clampTo(output.loudness, -40, -5, -14)
  const outputPath = withExportExt(typeof a === 'string' ? a : a.path, output.ext)
  const r = await window.api.runExport(await renderNests(project), outputPath, range, output.video ? await textImagesFor(project, range) : {}, output.video ? captionLayerFor(project, range) : null, loudness, output)
  const captionsFile = typeof a !== 'string' && a.captionsFile ? await captionsBeside(r.outputPath, range, a.captionsFile === true ? 'srt' : String(a.captionsFile)) : undefined
  return {
    ...(captionsFile ? { captionsFile } : {}),
    outputPath: r.outputPath,
    start: range?.start ?? 0,
    end: range?.end ?? projectDuration(project),
    format: output.format,
    ...(output.video ? { width: output.width, height: output.height, fps: output.fps } : {}),
    ...(r.loudness ? { loudness: r.loudness } : {}),
    ...madeBy(r.encoder)
  }
}
// "gpu" / "cpu" as an AI or a suite may write it, put on an export's settings (nothing given: the owner's own setting decides).
function withEncoder(o: ExportOutput, asked: unknown): ExportOutput {
  if (asked === undefined || asked === null || asked === '') return o
  const w = String(asked).toLowerCase()
  const encoder: EncodeWith | null = /^(gpu|card|graphics)/.test(w) ? 'gpu' : /^(cpu|processor)/.test(w) ? 'cpu' : w === 'auto' ? 'auto' : null
  if (!encoder) throw new Error(`encoder is "gpu" (the graphics card) or "cpu" (the processor), not "${String(asked)}".`)
  return { ...o, encoder }
}
// Who made an exported file, in words for a result.
const madeBy = (e: EncodedBy | undefined): { madeBy?: string; note?: string } =>
  !e ? {} : { madeBy: e.used === 'gpu' ? `graphics card (${e.name})` : 'processor', ...(e.fellBack ? { note: `${encodedByText(e)} The card's own words: ${e.fellBack}` } : {}) }

// Which graphics card can make an export's video file on this computer (found by trying it, not
// by its name), and who makes the files now, for each of the two kinds of MP4. again: true =
// try the cards afresh. Not chosen by the owner: the card makes H.264, the processor H.265
// (a card's H.265 comes out much larger, and H.265 is chosen for its small files).
type MadeByNow = { card: string | null; use: 'graphics card' | 'processor' }
export async function getExportEncoder(a?: { again?: boolean } | null): Promise<{ mp4: MadeByNow; hevc: MadeByNow; text: string }> {
  const { cards, use } = await window.api.exportCards(!!a?.again)
  const one = (k: CardKind): MadeByNow => ({ card: cards[k], use: use[k] === 'gpu' && cards[k] ? 'graphics card' : 'processor' })
  const mp4 = one('h264')
  const hevc = one('hevc')
  const say = (name: string, m: MadeByNow) => (m.card ? `${name}: the ${m.use === 'graphics card' ? `graphics card (${m.card})` : `processor (the graphics card, ${m.card}, could: it is several times faster, the file larger)`}` : `${name}: the processor (no graphics card here can make it)`)
  const text = !mp4.card && !hevc.card ? 'No graphics card on this computer can make the video file, so the processor makes every export.' : `Who makes the video file. ${say('MP4 (H.264)', mp4)}. ${say('MP4 (H.265)', hevc)}. ProRes and sound alone: always the processor.`
  return { mp4, hevc, text }
}
// Who makes the video files from now on: use "gpu" or "cpu"; format "mp4" (H.264, the default)
// or "hevc". The owner's own setting, kept with the editor (not in a project): change it only
// when they ask. For one export alone: exportTo {encoder}.
export async function setExportEncoder(a: { use: string; format?: string } | string): Promise<{ mp4: MadeByNow; hevc: MadeByNow; text: string }> {
  const w = String(typeof a === 'string' ? a : a?.use || '').toLowerCase()
  const use = /^(gpu|card|graphics)/.test(w) ? 'gpu' : /^(cpu|processor)/.test(w) ? 'cpu' : null
  if (!use) throw new Error('use: "gpu" (the graphics card) or "cpu" (the processor).')
  const f = String((typeof a === 'string' ? '' : a?.format) || 'mp4').toLowerCase()
  const kind: CardKind | null = /265|hevc/.test(f) ? 'hevc' : /264|mp4/.test(f) ? 'h264' : null
  if (!kind) throw new Error('format: "mp4" (H.264) or "hevc" (H.265). ProRes and sound alone are always made by the processor.')
  await window.api.setExportUse(kind, use)
  return getExportEncoder()
}

// The captions as a file next to an exported video: the same name, the same part of the timeline.
// Nothing is written (and nothing is wrong) when there are no captions in that part.
export async function captionsBeside(video: string, range: ExportRange | null, format = 'srt'): Promise<string | undefined> {
  if (!subtitleCues(getState().project, { range }).length) return undefined
  return (await exportCaptions({ path: video.replace(/\.[^.\\/]+$/, '') + '.' + format, format, range: range || 'all' })).path
}

// ---- several presets at once ----
export interface BatchItem {
  preset: string // the preset's name
  file: string // where it goes
  what: string // "1080×1920 MP4", "WAV"
  state: 'waiting' | 'running' | 'done' | 'failed' | 'canceled'
  replaces?: true // a file with this name is already there and will be replaced
  error?: string
  loudness?: { before: number | null; gain: number; limited: boolean }
  madeBy?: string // "graphics card (NVIDIA)" or "processor", once it is made
  note?: string // the graphics card gave up and the processor made it
}
type BatchAsk = { folder: string; presets: (string | ExportPreset)[]; name?: string; replace?: boolean; captionsFile?: boolean; encoder?: string }
const sameFile = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
// The files a batch would make, with their final names. Without `replace`, a name that is taken
// (on disk, or by another file of the same batch) gets a number: "My video - Reels (2).mp4".
export async function planExportBatch(a: BatchAsk): Promise<{ folder: string; items: (BatchItem & { use: ExportPreset })[] }> {
  const project = getState().project
  const folder = String(a.folder || '').replace(/[\\/]+$/, '')
  if (!folder) throw new Error('Choose a folder to export into.')
  if (!a.presets?.length) throw new Error('Pick at least one preset.')
  const base = String(a.name || project.name || 'Export').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Export'
  const presets = a.presets.map((ref) => {
    if (typeof ref !== 'string') return ref
    const found = findExportPreset(allExportPresets(), ref)
    if (!found) throw new Error(`No export preset called "${ref}". There are: ${allExportPresets().map((p) => p.name).join(', ')}`)
    return found
  })
  const sep = folder.includes('\\') ? '\\' : '/'
  const items: (BatchItem & { use: ExportPreset })[] = []
  for (const p of presets) {
    if (items.some((i) => i.use.id === p.id && i.use.name === p.name)) continue // the same preset twice makes one file
    const o = resolveExport(p, project.settings)
    const tag = fileTag(p)
    const stem = `${base}${tag ? ` - ${tag}` : ''}`
    let file = `${folder}${sep}${stem}.${o.ext}`
    let n = 1
    let replaces = false
    for (;;) {
      const taken = items.some((i) => sameFile(i.file, file))
      const onDisk = !taken && (await window.api.exists([file]))[0]
      if (!taken && (!onDisk || a.replace)) {
        replaces = onDisk
        break
      }
      file = `${folder}${sep}${stem} (${++n}).${o.ext}`
    }
    items.push({ preset: p.name, file, what: o.video ? `${o.width}×${o.height} ${o.ext.toUpperCase()}` : o.ext.toUpperCase(), state: 'waiting', ...(replaces ? { replaces: true as const } : {}), use: p })
  }
  return { folder, items }
}
// Export the same video with several presets, one after the other, into one folder.
// presets: names ("Reels", "YouTube 1080p", one of the user's own). name: the start of the file
// names (default: the project's name); each preset adds its own label. replace: true writes over
// files with the same name; left out, a taken name gets a number. A failed one does not stop the rest.
// captionsFile: true also saves the captions once, as "<name>.srt" in the same folder (it fits every file of the batch).
export async function exportBatch(
  a: BatchAsk & { range?: 'all' | 'inout' | ExportRange },
  onUpdate?: (items: BatchItem[]) => void
): Promise<{ folder: string; done: number; failed: number; canceled: boolean; files: BatchItem[]; captionsFile?: string }> {
  const project = getState().project
  const want = a.range ?? 'all'
  let range: ExportRange | null = null
  if (want === 'inout') {
    range = rangeOf(project)
    if (!range) throw new Error('No In/Out range is marked.')
  } else if (want !== 'all') range = { start: Number(want.start), end: Number(want.end) }
  const plan = await planExportBatch(a)
  const items: BatchItem[] = plan.items.map(({ use: _use, ...rest }) => rest)
  const tell = () => onUpdate?.(items.map((i) => ({ ...i })))
  tell()
  // the titles and captions are drawn once and used for every file: they are the same in each
  const outputs = plan.items.map((i) => resolveExport(i.use, project.settings))
  const anyVideo = outputs.some((o) => o.video)
  const pictures = anyVideo ? await textImagesFor(project, range) : {}
  const flat = await renderNests(project) // sequences used inside this one, made into files once for all the exports
  const captions = anyVideo ? captionLayerFor(project, range) : null
  let canceled = false
  for (let i = 0; i < items.length; i++) {
    if (canceled) {
      items[i].state = 'canceled'
      continue
    }
    const o = outputs[i]
    items[i].state = 'running'
    tell()
    try {
      const r = await window.api.runExport(flat, items[i].file, range, o.video ? pictures : {}, o.video ? captions : null, o.loudness === null ? null : clampTo(o.loudness, -40, -5, -14), withEncoder(o, a.encoder))
      items[i].state = 'done'
      items[i].file = r.outputPath
      if (r.loudness) items[i].loudness = r.loudness
      Object.assign(items[i], madeBy(r.encoder))
    } catch (e) {
      const msg = String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      if (/Export canceled/.test(msg)) {
        canceled = true
        items[i].state = 'canceled'
      } else {
        items[i].state = 'failed'
        items[i].error = msg.split('\n').slice(0, 3).join(' ').slice(0, 300)
      }
    }
    tell()
  }
  const done = items.filter((i) => i.state === 'done').length
  let captionsFile: string | undefined
  if (a.captionsFile && done) {
    const base = String(a.name || project.name || 'Export').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Export'
    captionsFile = await captionsBeside(`${plan.folder}${plan.folder.includes('\\') ? '\\' : '/'}${base}.srt`, range).catch(() => undefined)
  }
  return { folder: plan.folder, done, failed: items.filter((i) => i.state === 'failed').length, canceled, files: items, ...(captionsFile ? { captionsFile } : {}) }
}

// ---- questions from the AI ----
export function answerQuestion(id: string, answer: string): void {
  const s = getState()
  const q = s.questions.find((x) => x.id === id)
  if (!q) return
  window.api.answerQuestion(id, answer)
  setState({ questions: s.questions.filter((x) => x.id !== id) })
  logActivity('answer', answer)
}

// ---- LUT files: ready-made looks (see shared/lut.ts) ----
// The library is kept with the editor (and a packaged project brings its own along).
export async function loadLuts(): Promise<{ name: string; where: 'editor' | 'project'; size: number }[]> {
  const luts = await window.api.listLuts()
  forgetLuts() // (tables are fetched again: a file may have been added, replaced or taken away)
  setState({ luts })
  return luts
}
export async function listLuts(): Promise<{ luts: { name: string; where: string; size: number; usedBy: number }[]; missing: string[] }> {
  const luts = await loadLuts()
  const p = getState().project
  const used = new Map<string, number>()
  const everyClip = [...p.clips, ...(p.sequences || []).flatMap((q) => q.clips)]
  for (const c of everyClip) for (const l of lutsOf(c.color)) used.set(l.name.toLowerCase(), (used.get(l.name.toLowerCase()) || 0) + 1)
  const have = new Set(luts.map((l) => l.name.toLowerCase()))
  return {
    luts: luts.map((l) => ({ ...l, where: l.where === 'project' ? 'next to this project' : "the editor's library", usedBy: used.get(l.name.toLowerCase()) || 0 })),
    // (LUTs that clips of this project ask for but that are not on this computer)
    missing: [...new Set(everyClip.flatMap((c) => lutsOf(c.color).map((l) => l.name)).filter((n) => !have.has(n.toLowerCase())))]
  }
}
// Bring a .cube file into the library (with no path, a window to pick files opens). The file is
// copied; the original stays where it is. Returns the name each one goes by.
export async function addLut(a?: { path?: string } | string): Promise<{ name: string; size: number; already: boolean }[]> {
  const file = typeof a === 'string' ? a : a?.path
  const added = await window.api.addLut(file)
  if (added.length) {
    await loadLuts()
    status(added.length === 1 ? `LUT ${added[0].already ? 'was already in the library' : 'added'}: ${added[0].name}` : `${added.length} LUTs added`)
  }
  return added
}
export async function removeLut(a: { name: string } | string): Promise<void> {
  await window.api.removeLut(typeof a === 'string' ? a : a?.name)
  await loadLuts()
}
// Everything colour on a clip (its LUTs that are on, then the colour sliders) written out as ONE
// LUT file in the library, so the look can go on any clip, in any project, and into other programs
// (a .cube file is what Premiere, DaVinci Resolve and cameras take too). See shared/bake.ts.
//   id: the clip (default: the selected one). name: what the LUT is called (default: the clip's name + " look").
//   size: entries a side of its table, 17, 33 (the default, the usual size) or 65.
//   replace: a LUT of that name in the editor's library is written over (without it, the new one gets a number).
//   apply: the clip's own colour settings are swapped for the new LUT (one undo step; the picture stays the same).
// Blur, sharpen, masks and blend modes are not colour tables: they are not part of a LUT.
export async function saveGradeAsLut(a: { id?: string; name?: string; size?: number; replace?: boolean; apply?: boolean } = {}): Promise<{ name: string; size: number; file: string; from: string; holds: string[]; leftOut: string[]; replaced: boolean; applied: boolean }> {
  const c = lutTargets(a.id ? [a.id] : undefined)[0]
  if (!c) throw new Error('No clip to take the color from: pass id, or select a video clip, a picture or an adjustment layer first.')
  const p = getState().project
  const on = activeLuts(c.color)
  if (!on.length && slidersNeutral(c.color)) throw new Error('That clip has no color change to save yet: set its color first (the Color sliders and wheels in the Clip tab, setClipColor, or a LUT), then save it as a LUT.')
  const size = a.size === undefined ? 33 : Math.round(Number(a.size))
  if (!(size >= 2 && size <= LUT_MAX_SIZE)) throw new Error(`size is how many entries a side the table has: a whole number from 2 to ${LUT_MAX_SIZE}. 33 is the usual one.`)
  const tables: { lut: Lut; amount: number }[] = []
  for (const l of on) {
    const t = await window.api.readLut(l.name)
    if (!t) throw new Error(`The LUT "${l.name}" is on that clip but its file is not on this computer, so the look cannot be worked out. Add the .cube file again (LUTs tab), or take that LUT off the clip.`)
    tables.push({ lut: { size: t.size, data: t.data instanceof Float32Array ? t.data : new Float32Array(t.data) }, amount: l.amount })
  }
  const from = c.name || p.media.find((m) => m.id === c.mediaId)?.name?.replace(/\.[a-z0-9]+$/i, '') || (c.kind === 'adjust' ? 'Adjustment layer' : 'Clip')
  const name = cleanLutName(a.name === undefined || a.name === null || !String(a.name).trim() ? `${from} look` : String(a.name))
  if (!name) throw new Error('The LUT needs a name (letters or numbers).')
  const holds = [...on.map((l) => `LUT ${l.name}${l.amount < 1 ? ` at ${Math.round(l.amount * 100)}%` : ''}`), ...(slidersNeutral(c.color) ? [] : [colorControlsInUse(c.color)])]
  const saved = await window.api.saveLut(name, lookFileText(name, bakeLut(c.color, tables, size), `the color of ${from} (${holds.join(', then ')})`), !!a.replace)
  await loadLuts()
  const leftOut = [...(c.fx?.blur ? ['blur'] : []), ...(c.fx?.sharpen ? ['sharpen'] : []), ...(c.mask ? ['mask'] : [])]
  let applied = false
  if (a.apply) {
    const now = getState().project
    const next = withClipColor(now, new Set([c.id]), withLutList({ ...NEUTRAL_COLOR }, [{ name: saved.name }]))
    if (next !== now) commit(next)
    applied = true
  }
  status(`Saved the look as the LUT “${saved.name}”${applied ? ' and put it on the clip in place of its color settings' : ': it is in the LUTs tab, for any clip and any project'}`)
  return { name: saved.name, size: saved.size, file: saved.file, from, holds, leftOut, replaced: saved.replaced, applied }
}
// The clips a LUT can go on among the given ones (or the selection): anything on a video track
// that has footage or stands for it (video, pictures, sequences used as clips, adjustment layers).
function lutTargets(ids?: string[]): Clip[] {
  const s = getState()
  const p = s.project
  const video = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  return p.clips.filter((c) => (ids?.length ? ids : s.selection).includes(c.id) && video.has(c.trackId) && c.kind !== 'text' && c.kind !== 'shape')
}
async function lutNamed(name: string): Promise<string> {
  const luts = getState().luts || (await loadLuts())
  const found = luts.find((l) => l.name.toLowerCase() === String(name).trim().toLowerCase().replace(/\.cube$/, ''))
  if (!found) throw new Error(`There is no LUT called "${name}". ${luts.length ? `There are: ${luts.map((l) => l.name).join(', ')}.` : 'The library is empty.'} Add a .cube file first (addLut, or "Add LUT files…" in the LUTs tab).`)
  return found.name
}
const lutStrength = (v: unknown): number => {
  if (!Number.isFinite(Number(v))) throw new Error('amount is how strongly the LUT shows: a number from 0 to 1.')
  return Math.round(lutAmountOf(Number(v) > 1 ? Number(v) / 100 : Number(v)) * 1000) / 1000
}
const lutReport = (c?: Clip) => lutsOf(c?.color).map((l) => ({ lut: l.name, amount: lutAmountOf(l.amount), on: !l.off }))
// The LUTs on a clip (or on the selected one), in the order the picture goes through them.
export function getLuts(a?: { id?: string }): { clip: string | null; luts: { lut: string; amount: number; on: boolean }[] } {
  const c = lutTargets(a?.id ? [a.id] : undefined)[0]
  return { clip: c?.id || null, luts: lutReport(c) }
}
// LUTs on clips (video, pictures, sequences used as clips, adjustment layers). A clip can carry
// several: the picture goes through them in order, then through the color sliders.
//   {lut: "name"}                 that LUT becomes the clip's only one
//   {lut: "name", add: true}      it is added after the ones the clip has (or changed, if it is there)
//   {lut: "name", remove: true}   that one is taken off
//   {lut: null}                   every LUT is taken off
//   amount: 0..1 (or a percent) how strongly it shows; on: false switches it off without taking it off.
//   With amount / on and no lut, the clip's only LUT is meant.
export async function setLut(a: { ids?: string[]; lut?: string | null; amount?: number; on?: boolean; add?: boolean; remove?: boolean }): Promise<{ clips: number; lut: string | null; amount: number; luts: { lut: string; amount: number; on: boolean }[] }> {
  const targets = lutTargets(a.ids)
  if (!targets.length) throw new Error('No clip to put a LUT on: pass ids, or select a video clip, a picture or an adjustment layer first.')
  const name = typeof a.lut === 'string' ? await lutNamed(a.lut) : a.lut
  const amount = a.amount === undefined ? undefined : lutStrength(a.amount)
  const p = getState().project
  const next = withClipLuts(p, new Set(targets.map((c) => c.id)), (list) => {
    if (name === null) return []
    const set = (l: ClipLut): ClipLut => ({ ...l, ...(amount !== undefined ? { amount } : {}), ...(a.on !== undefined ? { off: !a.on } : {}) })
    if (name === undefined) {
      if (!list.length) throw new Error('That clip has no LUT to change: say which one to put on with "lut".')
      if (list.length > 1) throw new Error(`That clip has ${list.length} LUTs (${list.map((l) => l.name).join(', ')}): say which one with "lut".`)
      return [set(list[0])]
    }
    const at = list.findIndex((l) => l.name.toLowerCase() === name.toLowerCase())
    if (a.remove) return list.filter((_, i) => i !== at)
    if (a.add) return at >= 0 ? list.map((l, i) => (i === at ? set(l) : l)) : [...list, set({ name })]
    return [set(at >= 0 ? list[at] : { name })]
  })
  if (next !== p) commit(next)
  const now = lutReport(getState().project.clips.find((c) => c.id === targets[0].id))
  return { clips: targets.length, lut: now[0]?.lut || null, amount: now[0]?.amount ?? 0, luts: now }
}
// The whole list of a clip's LUTs at once, in order: [{lut, amount?, on?}, ...] (an empty list takes them all off).
export async function setLuts(a: { ids?: string[]; luts: { lut: string; amount?: number; on?: boolean }[] }): Promise<{ clips: number; luts: { lut: string; amount: number; on: boolean }[] }> {
  const targets = lutTargets(a.ids)
  if (!targets.length) throw new Error('No clip to put a LUT on: pass ids, or select a video clip, a picture or an adjustment layer first.')
  if (!Array.isArray(a.luts)) throw new Error('setLuts needs luts: [{lut: "name", amount?, on?}, ...] in the order they are applied.')
  const list: ClipLut[] = []
  for (const l of a.luts) {
    const name = await lutNamed(String(l?.lut ?? ''))
    if (list.some((x) => x.name === name)) continue
    list.push({ name, ...(l.amount !== undefined ? { amount: lutStrength(l.amount) } : {}), ...(l.on === false ? { off: true } : {}) })
  }
  const p = getState().project
  const next = withClipLuts(p, new Set(targets.map((c) => c.id)), () => list)
  if (next !== p) commit(next)
  return { clips: targets.length, luts: lutReport(getState().project.clips.find((c) => c.id === targets[0].id)) }
}

// ---- folding the groups of settings in the side panels ----
// A group is known by its heading in small letters ("place and size", "mask"). What is folded is
// a habit of the person, remembered on this computer: never part of a project, never undone.
export const sectionKey = (name: string): string => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ')
// sections: headings to fold away (fold: false = show them again); all: false = show every group
// again; beginner: true = as a new user finds it (Blend mode, Mask and Stabilize folded).
export function foldSections(a: { sections?: string[] | string; fold?: boolean; all?: boolean; beginner?: boolean } = {}): { folded: string[] } {
  let folded = a.all === false ? [] : a.beginner ? [...FOLDED_FOR_BEGINNERS] : [...getState().folded]
  const names = (Array.isArray(a.sections) ? a.sections : a.sections ? [a.sections] : []).map(sectionKey).filter(Boolean)
  for (const n of names) {
    const at = folded.indexOf(n)
    if (a.fold !== false && at < 0) folded.push(n)
    if (a.fold === false && at >= 0) folded.splice(at, 1)
  }
  if (a.all === true) throw new Error('Say which groups to fold: sections: ["Mask", "Fades"]. all: false shows every group again.')
  folded = folded.slice(-80)
  setState({ folded })
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(folded))
  } catch {
    /* not remembered, no harm */
  }
  return { folded }
}

// ---- guides in the program monitor (safe zones, thirds, what an app covers) ----
// Which guides are chosen and whether they show is a habit of the person, not part of a project:
// it is remembered on this computer. The user's own guides are kept with the editor (user/guides.json).
const GUIDE_KEY = 'vedit-guides'
function rememberGuides(): void {
  try {
    localStorage.setItem(GUIDE_KEY, JSON.stringify({ guides: getState().guides, on: getState().guidesOn }))
  } catch {
    /* not remembered, no harm */
  }
}
export async function loadGuides(): Promise<void> {
  const mine = (await window.api.getGuides()).map(cleanGuide).filter((g): g is Guide => !!g)
  let guides: string[] = []
  let on = false
  try {
    const v = JSON.parse(localStorage.getItem(GUIDE_KEY) || 'null')
    if (v && Array.isArray(v.guides)) {
      guides = v.guides.map(String)
      on = !!v.on
    }
  } catch {
    /* start without guides */
  }
  setState({ myGuides: mine, guides, guidesOn: on })
}
export function listGuides() {
  const s = getState()
  const frame = s.project.settings
  const all = allGuides(s.myGuides)
  return {
    on: s.guidesOn,
    showing: s.guidesOn ? s.guides.filter((id) => all.some((g) => g.id === id)) : [],
    // (the part of the picture no shaded guide covers, as fractions: how far in from the top, right, bottom and left)
    clear: clearArea(s.guidesOn ? all.filter((g) => s.guides.includes(g.id)) : [], frame),
    guides: all.map((g) => {
      const misfit = guideMisfit(g, frame)
      const shapes = guideShapes(g, frame)
      return { id: g.id, name: g.name, group: g.group, what: g.what, chosen: s.guides.includes(g.id), ...(g.mine ? { mine: true } : {}), ...(misfit ? { doesNotFit: misfit } : {}), ...(shapes.cover ? { covers: { top: shapes.cover[0], right: shapes.cover[1], bottom: shapes.cover[2], left: shapes.cover[3] } } : {}), ...(shapes.areas.length ? { areas: shapes.areas, cutOffEachSide: shapes.sides } : {}) }
    })
  }
}
// Show guides over the picture. guides: which ones, by name or id (see listGuides); on: show or
// hide. With nothing at all it switches them on and off; switched on for the first time, it
// picks the guide that suits the shape of the sequence.
export function setGuides(a: { guides?: string[] | string; on?: boolean } = {}): { on: boolean; showing: string[] } {
  const s = getState()
  const all = allGuides(s.myGuides)
  let guides = s.guides.filter((id) => all.some((g) => g.id === id))
  if (a.guides !== undefined) {
    guides = (Array.isArray(a.guides) ? a.guides : [a.guides]).map((ref) => {
      const g = findGuide(all, String(ref))
      if (!g) throw new Error(`No guide called "${ref}". There are: ${all.map((x) => x.name).join(', ')}`)
      return g.id
    })
    guides = [...new Set(guides)]
  }
  let on = a.on !== undefined ? !!a.on : a.guides !== undefined ? guides.length > 0 : !s.guidesOn
  // switched on without saying which: when none of the remembered ones has anything to show on a
  // picture of this shape (phone guides on a wide video), the one that suits this shape joins them
  const frame = s.project.settings
  if (on && a.guides === undefined && !guides.some((id) => !guideMisfit(all.find((g) => g.id === id)!, frame))) guides = [...guides, ...defaultGuides(frame)]
  if (!guides.length) on = false
  setState({ guides, guidesOn: on })
  rememberGuides()
  return { on, showing: on ? guides : [] }
}
// One guide on or off (the list under the Guides button).
export function toggleGuide(id: string): void {
  const s = getState()
  // (while the guides are hidden, picking one starts afresh with just that one)
  const guides = !s.guidesOn ? [id] : s.guides.includes(id) ? s.guides.filter((x) => x !== id) : [...s.guides, id]
  setState({ guides, guidesOn: guides.length > 0 })
  rememberGuides()
}
// A guide of your own: a name, and how much of each edge is covered, in percent (top, right, bottom, left).
export async function saveGuide(a: { name: string; top?: number; right?: number; bottom?: number; left?: number }): Promise<{ id: string; name: string }> {
  const g = cleanGuide(a)
  if (!g) throw new Error('A guide needs a name and at least one edge that is covered (top, right, bottom or left, in percent).')
  if (GUIDES.some((x) => x.id === g.id || x.name.toLowerCase() === g.name.toLowerCase())) throw new Error(`"${g.name}" is the name of a ready-made guide. Pick another name.`)
  const s = getState()
  const mine = [...s.myGuides.filter((x) => x.id !== g.id), g]
  await window.api.setGuides(mine)
  setState({ myGuides: mine, guides: [...new Set([...s.guides, g.id])], guidesOn: true })
  rememberGuides()
  return { id: g.id, name: g.name }
}
export async function deleteGuide(a: { name: string } | string): Promise<void> {
  const s = getState()
  const g = findGuide(s.myGuides, typeof a === 'string' ? a : a?.name)
  if (!g) throw new Error(`You have no guide of your own called "${typeof a === 'string' ? a : a?.name}". (The ready-made ones cannot be deleted.)`)
  const mine = s.myGuides.filter((x) => x.id !== g.id)
  await window.api.setGuides(mine)
  const guides = s.guides.filter((x) => x !== g.id)
  setState({ myGuides: mine, guides, guidesOn: s.guidesOn && guides.length > 0 })
  rememberGuides()
}

// ---- searching the Media tab ----
// The files that fit what is typed (see shared/media-search.ts). show (the default) also puts
// the words in the Media tab's search box, so the user sees the same list.
export function searchMedia(a: { text: string; show?: boolean } | string): { text: string; found: { id: string; name: string; kind: string; folder?: string; used: boolean; offline: boolean }[] } {
  const text = String(typeof a === 'string' ? a : (a?.text ?? '')).trim()
  const s = getState()
  const p = s.project
  const words = searchWords(text)
  const used = new Set([...p.clips, ...(p.sequences || []).flatMap((q) => q.clips)].map((c) => c.mediaId))
  const folders = new Map((p.bins || []).map((b) => [b.id, b.name]))
  const found = p.media
    .map((m) => ({ m, facts: { folder: m.binId ? folders.get(m.binId) : undefined, used: used.has(m.id), offline: s.offline.includes(m.id) } }))
    .filter(({ m, facts }) => mediaMatches(m, words, facts))
    .map(({ m, facts }) => ({ id: m.id, name: m.name, kind: m.sequenceId ? 'sequence' : m.kind, ...(facts.folder ? { folder: facts.folder } : {}), used: facts.used, offline: facts.offline }))
  if (typeof a === 'string' || a?.show !== false) setState({ mediaQuery: text, sideTab: 'media' })
  return { text, found }
}

// ---- the captions as a file of their own (.srt, .vtt, plain text) ----
// path: where it goes (its ending picks the kind when format is left out). lines: 'shown' = the
// same captions as in the video, 'reading' = longer ones of up to two lines; left out, the one
// that suits the caption style. range: 'all' (default), 'inout', or exact times: with a range the
// times count from its start, so the file fits a video exported from that range.
// The "Show captions" tick does not matter here: the file can be made with the captions hidden.
export async function exportCaptions(
  a: string | { path: string; format?: string; lines?: string; range?: 'all' | 'inout' | ExportRange }
): Promise<{ path: string; format: SubtitleFormat; lines: SubtitleLines; captions: number; start: number; end: number }> {
  const o = typeof a === 'string' ? { path: a } : a
  if (!o?.path) throw new Error('exportCaptions needs a path: where the captions file goes.')
  const project = getState().project
  const named = (/\.(srt|vtt|txt)$/i.exec(o.path)?.[1] || '').toLowerCase()
  const format = String(o.format || named || 'srt').toLowerCase() as SubtitleFormat
  if (!SUBTITLE_FORMATS.some((f) => f.id === format)) throw new Error(`Unknown kind of captions file "${o.format}". There are: ${SUBTITLE_FORMATS.map((f) => f.id).join(', ')}.`)
  const lines = (o.lines ? String(o.lines).toLowerCase() : suggestedLines(project)) as SubtitleLines
  if (!SUBTITLE_LINES.some((l) => l.id === lines)) throw new Error(`Unknown way to divide the lines "${o.lines}". There are: ${SUBTITLE_LINES.map((l) => l.id).join(', ')}.`)
  const want = o.range ?? 'all'
  let range: ExportRange | null = null
  if (want === 'inout') {
    range = rangeOf(project)
    if (!range) throw new Error('No In/Out range is marked.')
  } else if (want !== 'all') range = { start: Number(want.start), end: Number(want.end) }
  const cues = subtitleCues(project, { lines, range })
  if (!cues.length) throw new Error(Object.keys(project.transcripts || {}).length ? 'There are no captions in that part of the timeline.' : 'There are no captions yet. Make them first: Captions tab, "Make captions from the audio".')
  const file = subtitleExt(o.path, format)
  if (project.media.some((m) => !m.sequenceId && pathKey(m.path) === pathKey(file))) throw new Error("That is one of this project's own files. Pick another name for the captions file.")
  await window.api.writeCaptions(file, subtitleFile(cues, format))
  status(`Captions saved: ${file}`)
  return { path: file, format, lines, captions: cues.length, start: range?.start ?? 0, end: range?.end ?? projectDuration(project) }
}

// ---- the timeline as a file another editor opens (Premiere, DaVinci Resolve): see shared/timeline-xml.ts ----
// It carries the cut, not the look, and points at the same media files; `left` says in words what did not go along.
export async function exportTimeline(a: string | { path: string }): Promise<{ path: string; summary: string } & TimelineXmlReport> {
  const o = typeof a === 'string' ? { path: a } : a
  if (!o?.path) throw new Error('exportTimeline needs a path: where the timeline file goes (it ends in .xml).')
  const project = getState().project
  const file = /\.xml$/i.test(o.path) ? o.path : o.path.replace(/\.[A-Za-z0-9]{1,5}$/, '') + '.xml'
  if (project.media.some((m) => !m.sequenceId && pathKey(m.path) === pathKey(file))) throw new Error("That is one of this project's own files. Pick another name for the timeline file.")
  // how many sound channels each used file has: a one-channel file takes one track there, a two-channel file a pair
  const used = new Set(project.clips.map((c) => c.mediaId))
  const channels: Record<string, number> = {}
  for (const m of project.media) {
    if (!used.has(m.id) || m.sequenceId || !m.path || !(m.kind === 'audio' || (m.kind === 'video' && m.hasAudio))) continue
    channels[m.id] = await window.api.audioChannels(m.path).catch(() => 2)
  }
  const { xml, report } = timelineXml(project, { channels })
  if (!report.clips) throw new Error('There is nothing on this timeline that another editor could open: it needs at least one clip of a video, sound or picture file.')
  await window.api.writeTimeline(file, xml)
  const summary = timelineSummary(report)
  status(`Timeline saved for Premiere / DaVinci: ${file}`)
  return { path: file, summary, ...report }
}

// ---- version history: earlier states of this project, kept by the editor (see main/history.ts) ----
function versionFile(): string {
  const file = getState().file
  if (!file) throw new Error('Versions are kept per project file, and this project has not been saved to a file yet. Save it first.')
  return file
}
const WHY: Record<string, string> = { auto: 'kept while you worked', opened: 'as it was when it was opened', outside: 'before a change from outside the editor (the AI, or another program)', before: 'what you had before going back to an older version', kept: 'you asked for it' }
const whenText = (at: number) => new Date(at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export async function listVersions(): Promise<{ file: string; folder: string; versions: { id: string; at: number; when: string; why: string; name?: string; clips: number; seconds: number; sequences: number }[] }> {
  const file = versionFile()
  const r = await window.api.versions(file)
  return { file, folder: r.folder, versions: r.versions.map((v) => ({ id: v.id, at: v.at, when: whenText(v.at), why: WHY[v.why] || v.why, ...(v.name ? { name: v.name } : {}), clips: v.clips, seconds: v.seconds, sequences: v.sequences })) }
}
// Keep the project as it is right now as a version (with a name it is never cleared away).
export async function saveVersion(a: { name?: string } | string = {}): Promise<{ id: string; when: string; name?: string }> {
  const file = versionFile()
  const name = (typeof a === 'string' ? a : a?.name) || ''
  const v = await window.api.addVersion(file, getState().project, { why: 'kept', name })
  if (!v) throw new Error('The version could not be kept.')
  status(name ? `Version kept: ${name}` : 'Version kept')
  return { id: v.id, when: whenText(v.at), ...(v.name ? { name: v.name } : {}) }
}
// What going back to a version would change, in a line.
export async function compareVersion(a: { id: string } | string): Promise<{ id: string; when: string; same: boolean; text: string }> {
  const file = versionFile()
  const id = typeof a === 'string' ? a : a?.id
  const r = await window.api.readVersion(file, id)
  const now = getState().project
  const then = { ...r.project, name: now.name }
  // (the same file can be written with / or \\ in its path: that is no difference)
  const plain = (p: Project) => JSON.stringify({ ...withSequenceMedia(p), media: withSequenceMedia(p).media.map((m) => ({ ...m, path: pathKey(m.path) })) })
  const same = plain(then) === plain(now)
  const otherSeq = (now.sequence?.id || '') !== (then.sequence?.id || '')
  const text = same ? 'the same as what you have now' : otherSeq ? `another sequence was open then (${then.sequence?.name || 'the first one'}); ${r.info.clips} clips, ${secs(r.info.seconds)} long` : describeChange(now, then)
  return { id, when: whenText(r.info.at), same, text }
}
// Go back to a version. What you have now is kept as a version first, and it is one undo step.
export async function restoreVersion(a: { id: string } | string): Promise<{ id: string; when: string; clips: number; seconds: number; offline: number }> {
  const file = versionFile()
  const id = typeof a === 'string' ? a : a?.id
  if (!id) throw new Error('restoreVersion needs the id of a version (see listVersions).')
  const r = await window.api.readVersion(file, id)
  const s = getState()
  await window.api.addVersion(file, s.project, { why: 'before' })
  engine.pause()
  const next = withSequenceMedia({ ...r.project, name: s.project.name })
  commit(next)
  setState({ selection: [], offline: r.missing, moveClip: null, maskEdit: null, maskDraw: null, maskPen: false, cutPreview: [] })
  engine.seek(Math.min(getPlayhead().time, projectDuration(next)))
  const when = whenText(r.info.at)
  status(`Went back to the version of ${when}${r.info.name ? ` (${r.info.name})` : ''}. Ctrl+Z brings back what you had.`)
  logActivity('change', `Went back to the version of ${when}${r.info.name ? ` (${r.info.name})` : ''}. Ctrl+Z undoes it.`)
  return { id, when, clips: next.clips.length, seconds: r3(projectDuration(next)), offline: r.missing.length }
}
export async function renameVersion(a: { id: string; name: string }): Promise<{ id: string; name?: string }> {
  const v = await window.api.nameVersion(versionFile(), a.id, String(a.name ?? ''))
  return { id: v.id, ...(v.name ? { name: v.name } : {}) }
}
export async function deleteVersion(a: { id: string } | string): Promise<{ left: number }> {
  return { left: await window.api.deleteVersion(versionFile(), typeof a === 'string' ? a : a.id) }
}

watchTakes()
export const commands: Record<string, (args?: any) => unknown> = {
  ...cameraCommands(a=>sceneTargets(a)[0],(c,ref)=>findSubject(c.scene!,ref)),
  save: () => save(false),
  saveAs: () => save(true),
  open: (file?: string) => open(file),
  newProject,
  import: async () => addMedia(await window.api.importMedia()),
  importPaths: (a: { paths: string[]; placeAt?: number; bin?: string }) => importPaths(a.paths, a.placeAt, a.bin),
  importFolder: (a: { path: string } | string) => importDropped([typeof a === 'string' ? a : a.path]),
  addBin: (a?: { name?: string; mediaIds?: string[] }) => addBin(a || {}),
  renameBin: (a: { bin: string; name: string }) => renameBin(a),
  deleteBin: (a: { bin: string } | string) => deleteBin(typeof a === 'string' ? { bin: a } : a),
  moveToBin: (a: { mediaIds: string[]; bin: string | null }) => moveToBin(a),
  addOverlay: (a: Parameters<typeof addOverlay>[0]) => addOverlay(a),
  place: (a: { mediaId: string; time: number; videoTrack?: string; audioTrack?: string }) =>
    place(a.mediaId, a.time, a.videoTrack, a.audioTrack),
  play: () => engine.play(),
  pause: () => engine.pause(),
  toggle: () => engine.toggle(),
  seek: (t: number) => engine.seek(Number(t)),
  getPlayers: () => ({ playhead: getPlayhead().time, players: engine.players() }),
  split,
  delete: () => remove(false),
  rippleDelete: () => remove(true),
  select: (ids: string[]) => select(ids),
  undo,
  redo,
  setSettings: (s: ProjectSettings) => setSettings(s),
  exportTo: (a: Parameters<typeof exportTo>[0]) => exportTo(a),
  listExportPresets,
  exportBatch: (a: Parameters<typeof exportBatch>[0]) => exportBatch(a),
  getExportEncoder: (a?: Parameters<typeof getExportEncoder>[0]) => getExportEncoder(a),
  setExportEncoder: (a: Parameters<typeof setExportEncoder>[0]) => setExportEncoder(a),
  saveExportPreset: (a: Parameters<typeof saveExportPreset>[0]) => saveExportPreset(a),
  deleteExportPreset: (a: { name: string } | string) => deleteExportPreset(a),
  setVolume: (a: Parameters<typeof setVolume>[0]) => setVolume(a),
  setEffects: (a: Parameters<typeof setEffects>[0]) => setEffects(a),
  addAdjustment: (a?: Parameters<typeof addAdjustment>[0]) => addAdjustment(a || {}),
  setChannels: (a: Parameters<typeof setChannels>[0]) => setChannels(a),
  setProxies: (a?: Parameters<typeof setProxies>[0]) => setProxies(a || {}),
  proxyStatus,
  useProxies: (a: Parameters<typeof useProxies>[0]) => useProxies(a),
  setDenoise: (a: Parameters<typeof setDenoise>[0]) => setDenoise(a),
  noiseStatus: (a?: Parameters<typeof noiseStatus>[0]) => noiseStatus(a || {}),
  getMixer,
  setTrackMix: (a: Parameters<typeof setTrackMix>[0]) => setTrackMix(a),
  setMaster: (a: Parameters<typeof setMaster>[0]) => setMaster(a),
  listMixPresets,
  showMixer: (a?: Parameters<typeof showMixer>[0]) => showMixer(a),
  listVideoStyles,
  applyVideoStyle: (a: Parameters<typeof applyVideoStyle>[0]) => applyVideoStyle(a),
  saveVideoStyle: (a: Parameters<typeof saveVideoStyle>[0]) => saveVideoStyle(a),
  deleteVideoStyle: (a: Parameters<typeof deleteVideoStyle>[0]) => deleteVideoStyle(a),
  listRules,
  // (a rule that comes in as a command was written by an AI, unless it says otherwise)
  addRule: (a: Parameters<typeof addRule>[0]) => addRule(typeof a === 'string' ? { text: a, from: 'ai' } : { from: 'ai', ...a }),
  updateRule: (a: Parameters<typeof updateRule>[0]) => updateRule(a),
  removeRule: (a: Parameters<typeof removeRule>[0]) => removeRule(a),
  listTemplates,
  saveTemplate: (a?: Parameters<typeof saveTemplate>[0]) => saveTemplate(a || {}),
  insertTemplate: (a: Parameters<typeof insertTemplate>[0] | string) => insertTemplate(typeof a === 'string' ? { template: a } : a),
  deleteTemplate: (a: Parameters<typeof deleteTemplate>[0]) => deleteTemplate(a),
  renameTemplate: (a: Parameters<typeof renameTemplate>[0]) => renameTemplate(a),
  listSequences,
  newSequence: (a?: Parameters<typeof newSequence>[0]) => newSequence(a || {}),
  openSequence: (a: Parameters<typeof openSequence>[0]) => openSequence(a),
  renameSequence: (a: Parameters<typeof renameSequence>[0]) => renameSequence(a),
  deleteSequence: (a: Parameters<typeof deleteSequence>[0]) => deleteSequence(a),
  closeSequence: (a?: Parameters<typeof closeSequence>[0]) => closeSequence(a || {}),
  nestSequence: (a: Parameters<typeof nestSequence>[0]) => nestSequence(a),
  sequenceFromClips: (a?: Parameters<typeof sequenceFromClips>[0]) => sequenceFromClips(a || {}),
  setBlend: (a: Parameters<typeof setBlend>[0] | string) => setBlend(typeof a === 'string' ? { mode: a } : a),
  listBlendModes,
  setMask: (a: Parameters<typeof setMask>[0]) => setMask(a || {}),
  setMaskOverTime: (a: Parameters<typeof setMaskOverTime>[0]) => setMaskOverTime(a),
  moveKeyframe: (a: Parameters<typeof moveKeyframe>[0]) => moveKeyframe(a),
  setSpeedRamp: (a: Parameters<typeof setSpeedRamp>[0]) => setSpeedRamp(a),
  showCurves: (on?: boolean) => {
    setState({ curves: on === undefined ? !getState().curves : !!on })
    return getState().curves
  },
  setAdjustment: (a: Parameters<typeof setAdjustment>[0]) => setAdjustment(a),
  copy: (a?: { ids?: string[] }) => copyClips(a || {}),
  cut: (a?: { ids?: string[] }) => cutClips(a || {}),
  paste: (a?: { at?: number; insert?: boolean }) => pasteClipboard(a || {}),
  setClipsEnabled: (a?: { ids?: string[]; on?: boolean }) => setClipsEnabled(a || {}),
  renameClip: (a: { id?: string; name: string }) => renameClip(a),
  addTrack: (a: { kind: 'video' | 'audio' } | 'video' | 'audio') => newTrack(typeof a === 'string' ? { kind: a } : a),
  removeTrack: (a: { track: string; withClips?: boolean } | string) => deleteTrack(typeof a === 'string' ? { track: a } : a),
  setSnap: (a?: { on?: boolean } | boolean) => setSnap(typeof a === 'boolean' ? a : a?.on),
  listShortcuts,
  setShortcut: (a: Parameters<typeof setShortcut>[0]) => setShortcut(a),
  resetShortcuts: (a?: Parameters<typeof resetShortcuts>[0]) => resetShortcuts(a || {}),
  openSource: (a: { mediaId: string | null } | string | null) => openSource(a && typeof a === 'object' ? a.mediaId : a),
  setSourceMarks: (a: Parameters<typeof setSourceMarks>[0]) => setSourceMarks(a),
  insertFromSource: (a?: Parameters<typeof insertFromSource>[0]) => insertFromSource(a || {}),
  setTargets: (a: { video?: string; audio?: string }) => setTargets(a),
  rippleTrim: (a: Parameters<typeof rippleTrimClip>[0]) => rippleTrimClip(a),
  rollEdit: (a: Parameters<typeof rollCut>[0]) => rollCut(a),
  slipClip: (a: Parameters<typeof slip>[0]) => slip(a),
  slideClip: (a: Parameters<typeof slide>[0]) => slide(a),
  rippleToPlayhead: (a: { side: 'before' | 'after' } | 'before' | 'after') => rippleToPlayhead(typeof a === 'string' ? a : a.side),
  razor: (a: { id: string; time: number }) => razorAt(a),
  cutAtScenes: (a: Parameters<typeof cutAtScenes>[0]) => cutAtScenes(a),
  setTool: (a: { tool: Tool } | Tool) => setTool(typeof a === 'string' ? a : a.tool),
  addMarker: (a?: Parameters<typeof addMarker>[0]) => addMarker(a || {}),
  removeMarker: (a?: Parameters<typeof removeMarker>[0]) => removeMarker(a || {}),
  updateMarker: (a: Parameters<typeof updateMarker>[0]) => updateMarker(a),
  listMarkers,
  shuttle: (a: { dir: -1 | 0 | 1 } | -1 | 0 | 1) => shuttle(typeof a === 'number' ? a : a.dir),
  duck: (a?: Parameters<typeof duck>[0]) => duck(a || {}),
  measureLoudness: (a?: { ids?: string[] }) => measureLoudness(a || {}),
  matchLoudness: (a?: { ids?: string[]; target?: number }) => matchLoudness(a || {}),
  measureMix: (a?: Parameters<typeof measureMix>[0]) => measureMix(a || {}),
  getLevels,
  setRange: (r: { in?: number | null; out?: number | null }) => setRange(r),
  markIn,
  markOut,
  clearRange,
  markSelection: (a?: { ids?: string[] }) => markSelection(a || {}),
  goToIn,
  goToOut,
  addNote: (a: { time?: number; text: string; area?: NoteArea; author?: 'user' | 'ai' }) => addNote(a),
  replyNote: (a: { id: string; reply: string; resolved?: boolean }) =>
    updateNote(a.id, a.resolved === undefined ? { reply: a.reply } : { reply: a.reply, resolved: a.resolved }),
  resolveNote: (a: { id: string; resolved?: boolean }) => updateNote(a.id, { resolved: a.resolved ?? true }),
  deleteNote: (id: string) => deleteNote(id),
  getNoteSending: () => noteSending(),
  setNoteSending: (a: Parameters<typeof setNoteSending>[0]) => setNoteSending(a),
  sendNotes: (a?: Parameters<typeof sendNotes>[0]) => sendNotes(a || {}),
  setClipColor: (a: { ids?: string[]; look?: string; color?: Partial<ClipColor> | null }) => setClipColor(a),
  setKeyframe: (a: Parameters<typeof setKeyframe>[0]) => setKeyframe({ ...a, live: false }),
  removeKeyframe: (a: Parameters<typeof removeKeyframe>[0]) => removeKeyframe(a),
  clearKeyframes: (a?: Parameters<typeof clearKeyframes>[0]) => clearKeyframes(a || {}),
  setKeyEase: (a: Parameters<typeof setKeyEase>[0]) => setKeyEase(a),
  animate: (a: Parameters<typeof animate>[0]) => animate(a),
  getKeyframes: (a: { id: string }) => getKeyframes(a),
  setSpeed: (a: { ids?: string[]; speed: number; ripple?: boolean }) => setSpeed(a),
  freezeFrame: (a?: { at?: number; duration?: number; id?: string }) => freezeFrame(a || {}),
  setFreezeLength: (a: { id?: string; duration: number }) => setFreezeLength(a),
  setTransform: (a: Parameters<typeof setTransform>[0]) => setTransform(a),
  setFades: (a: { ids?: string[]; fadeIn?: number; fadeOut?: number; volume?: number }) => setFades(a),
  setDissolve: (a?: { ids?: string[]; at?: number; duration?: number }) => setDissolve(a || {}),
  setTransition: (a?: Parameters<typeof setTransition>[0]) => setTransition(a || {}),
  listTransitions,
  addText: (a?: { text?: string; time?: number; duration?: number; track?: string; style?: Partial<TextProps>; look?: string; motion?: string }) => addText(a || {}),
  listMotionPresets,
  listShapePresets,
  addShape: (a?: Parameters<typeof addShape>[0]) => addShape(a || {}),
  setShape: (a: Parameters<typeof setShape>[0]) => setShape(a),
  listSceneKinds,
  addScene: (a?: Parameters<typeof addScene>[0]) => addScene(a || {}),
  setScene: (a: Parameters<typeof setScene>[0]) => setScene(a || {}),
  getScene: (a?: Parameters<typeof getScene>[0]) => getScene(a || {}),
  setCamera: (a: Parameters<typeof setCamera>[0]) => setCamera(a || {}),
  setCameraPath: (a: Parameters<typeof setCameraPath>[0]) => setCameraPath(a),
  addSubject: (a?: Parameters<typeof addSubject>[0]) => addSubject(a || {}),
  setSubject: (a: Parameters<typeof setSubject>[0]) => setSubject(a),
  setSubjectPath: (a: Parameters<typeof setSubjectPath>[0]) => setSubjectPath(a),
  removeSubject: (a: Parameters<typeof removeSubject>[0]) => removeSubject(a),
  setMotion: (a: Parameters<typeof setMotion>[0]) => setMotion(a),
  listStyles,
  saveStyle: (a: { kind: 'text' | 'captions'; name: string; id?: string }) => saveStyle(a),
  applyStyle: (a: { kind: 'text' | 'captions'; name: string; ids?: string[] }) => applyStyle(a),
  deleteStyle: (a: { kind: 'text' | 'captions'; name: string }) => deleteStyle(a),
  setText: (a: { id?: string; ids?: string[] } & Partial<TextProps>) => setText(a),
  transcribe: (a?: { mediaIds?: string[]; redo?: boolean; captions?: boolean }) => transcribeMedia(a || {}),
  getTranscript,
  cutWords: (a: { from?: number; to?: number; text?: string; all?: boolean }) => cutWords(a),
  cutTime: (a: Range | Range[] | { ranges: Range[] }) => cutTime(Array.isArray(a) ? a : 'ranges' in a ? a.ranges : [a]),
  removeFillers: (a?: { words?: string[]; dryRun?: boolean }) => removeFillers(a || {}),
  tightenPauses: (a?: { longerThan?: number; leave?: number; dryRun?: boolean }) => tightenPauses(a || {}),
  setCaptions: (a: { on?: boolean; preset?: string; style?: Partial<CaptionStyle>; vocab?: string }) => setCaptions(a),
  replaceInCaptions: (a: { find: string; replace: string }) => replaceInCaptions(a),
  getCaptions,
  setCaption: (a: { i: number; text?: string; start?: number; end?: number; splitAt?: number; joinNext?: boolean }) => setCaption(a),
  selectAll: () => setState({ selection: getState().project.clips.map((c) => c.id) }),
  // Slide clips along the timeline by `by` seconds (negative = earlier). Linked audio moves too.
  // solo: move only these clips, leaving the clips linked to them where they are.
  moveClips: (a: { ids: string[]; by: number; solo?: boolean }) => {
    const p = getState().project
    if (!Array.isArray(a?.ids) || !a.ids.length) throw new Error('moveClips needs ids: the clips to move.')
    if (!Number.isFinite(Number(a.by))) throw new Error('moveClips needs "by": how many seconds to move the clips (negative = earlier).')
    commit(moveClips(p, a.solo ? a.ids : withLinks(p, a.ids), Number(a.by), null))
  },
  unlink: (a?: { ids?: string[] }) => unlinkClips(a || {}),
  link: (a?: { ids?: string[] }) => linkClips(a || {}),
  setLinkedSelection: (on: boolean) => setLinkedSelection(on),
  // Make a clip longer or shorter at its start or end by `by` seconds (negative at the end = shorter).
  trimClip: (a: { id: string; edge: 'start' | 'end'; by: number; solo?: boolean }) => {
    if (!Number.isFinite(Number(a?.by))) throw new Error('trimClip needs "by": how many seconds to trim.')
    commit(trimClip(getState().project, a.id, a.edge === 'start' ? 'left' : 'right', Number(a.by), !!a.solo))
  },
  answerQuestion: (a: { id: string; answer: string }) => answerQuestion(a.id, a.answer),
  reloadFromDisk,
  saveTo: (file: string) => saveProjectFile(file, false),
  packageTo: (a: { dest: string; includeUnused?: boolean }) =>
    window.api.packageProject(getState().project, !!a.includeUnused, a.dest, getState().file),
  relinkSearch: async (folder: string) => {
    const s = getState()
    const missing = s.project.media.filter((m) => s.offline.includes(m.id))
    return window.api.searchForMedia(folder, missing.map((m) => ({ mediaId: m.id, name: m.name, size: m.size })))
  },
  relinkApply: (updates: { mediaId: string; path: string }[]) => relinkMedia(updates),
  showDialog: (d: 'relink' | 'package' | 'export' | 'settings' | 'versions' | null) => setState({ dialog: d }),
  listLuts,
  addLut: (a?: Parameters<typeof addLut>[0]) => addLut(a),
  removeLut: (a: Parameters<typeof removeLut>[0]) => removeLut(a),
  areaEffect: (a: Parameters<typeof areaEffect>[0]) => areaEffect(a),
  setStabilize: (a: Parameters<typeof setStabilize>[0]) => setStabilize(a),
  stabilizeStatus: (a?: Parameters<typeof stabilizeStatus>[0]) => stabilizeStatus(a || {}),
  setReverse: (a?: Parameters<typeof setReverse>[0]) => setReverse(a || {}),
  reverseStatus: (a?: Parameters<typeof reverseStatus>[0]) => reverseStatus(a || {}),
  setLut: (a: Parameters<typeof setLut>[0]) => setLut(a),
  setLuts: (a: Parameters<typeof setLuts>[0]) => setLuts(a),
  getLuts: (a?: Parameters<typeof getLuts>[0]) => getLuts(a),
  foldSections,
  showStart: (a?: { on?: boolean }) => showStart(a || {}),
  getFileLink: () => getFileLink(),
  setFileLink: (a?: { on?: boolean }) => setFileLink(a || {}),
  listGuides,
  setGuides: (a?: Parameters<typeof setGuides>[0]) => setGuides(a || {}),
  saveGuide: (a: Parameters<typeof saveGuide>[0]) => saveGuide(a),
  deleteGuide: (a: Parameters<typeof deleteGuide>[0]) => deleteGuide(a),
  searchMedia: (a: Parameters<typeof searchMedia>[0]) => searchMedia(a),
  showInMedia: (a?: Parameters<typeof showInMedia>[0]) => showInMedia(a || {}),
  getClipSize: (a?: Parameters<typeof getClipSize>[0]) => getClipSize(a || {}),
  setProgramView: (a?: Parameters<typeof setProgramView>[0]) => setProgramView(a === undefined ? {} : a),
  saveGradeAsLut: (a?: Parameters<typeof saveGradeAsLut>[0]) => saveGradeAsLut(a || {}),
  exportCaptions: (a: Parameters<typeof exportCaptions>[0]) => exportCaptions(a),
  exportTimeline: (a: Parameters<typeof exportTimeline>[0]) => exportTimeline(a),
  listVersions,
  saveVersion: (a?: Parameters<typeof saveVersion>[0]) => saveVersion(a || {}),
  compareVersion: (a: Parameters<typeof compareVersion>[0]) => compareVersion(a),
  restoreVersion: (a: Parameters<typeof restoreVersion>[0]) => restoreVersion(a),
  renameVersion: (a: Parameters<typeof renameVersion>[0]) => renameVersion(a),
  deleteVersion: (a: Parameters<typeof deleteVersion>[0]) => deleteVersion(a)
}

window.__vedit = {
  // (for the tests: the preview's own track chain, to render a file through and compare with an export)
  soundKit: { TrackChain, loadCompressor },
  getState: () => {
    const s = getState()
    const ph = getPlayhead()
    return {
      file: s.file,
      dirty: s.dirty,
      playhead: ph.time,
      playing: ph.playing,
      duration: projectDuration(s.project),
      range: rangeOf(s.project),
      selection: s.selection,
      offline: s.offline,
      waitingQuestions: s.questions,
      // what the person has on screen: the side tab, the Media tab's search, how closely the program monitor looks (null = Fit)
      sideTab: s.sideTab,
      mediaQuery: s.mediaQuery,
      timelineZoom: s.zoom, // pixels of timeline per second
      programView: s.programView,
      // the owner's rules for every video, as an AI is handed them ('' = none)
      rules: rulesText(s.rules),
      project: s.project
    }
  },
  // Like run, but reports a failure as a value so the AI gets the real error message.
  safeRun: async (name: string, args?: unknown) => {
    try {
      return { ok: true, result: (await window.__vedit.run(name, args)) ?? null }
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }
    }
  },
  // how long an animated title takes to draw (milliseconds per frame, averaged over its move), for tuning
  motionMs: (id: string) => {
    const p = getState().project
    const c = p.clips.find((x) => x.id === id)
    if (!c?.text || !c.anim) return null
    const t0 = performance.now()
    let n = 0
    for (let local = 0; local < 2; local += 0.1, n++) motionFrame(p.settings.width, p.settings.height, c.text, c.anim, local)
    return (performance.now() - t0) / n
  },
  status: (text: string) => setState({ status: text }),
  // Called by the bridge (main process), not by the user.
  activity: (kind: 'ai' | 'action' | 'note', text: string) => logActivity(kind, text),
  agent: (a: AgentState) => setState({ agent: a, agentLoaded: true }),
  ask: (q: Question) => {
    setState({ questions: [...getState().questions, q] })
    logActivity('question', q.text)
  },
  usage: (u: Usage) => setState({ usage: u }),
  listening: (on: boolean) => {
    if (getState().aiListening !== on) setState({ aiListening: on })
  },
  notesSent,
  notesBack,
  frame: async (time: number | null, max: number) => {
    if (time !== null) {
      engine.pause()
      engine.seek(time)
    }
    await engine.settle()
    return { time: getPlayhead().time, dataUrl: engine.frameDataUrl(max) }
  },
  run: (name: string, args?: unknown) => {
    const fn = commands[name]
    if (!fn) throw new Error(`Unknown action "${name}". Known: ${Object.keys(commands).join(', ')}`)
    return fn(args)
  }
}
