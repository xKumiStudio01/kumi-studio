// Export presets: what kind of file an export makes. A preset is plain data (format, size,
// how a different shape is fitted, frame rate, quality, loudness), so the ready-made ones and the
// ones the user saves are the same thing, and every setting can be changed before exporting.
// The same resolved settings are used by the Export window, the commands and the exporter.
import type { ProjectSettings } from './project'

export type ExportFormat = 'mp4' | 'hevc' | 'prores' | 'wav' | 'mp3'
export type FitMode = 'fit' | 'fill' | 'blur'
export type Quality = 'best' | 'high' | 'good' | 'small'
// What makes the video file of an export: the graphics card where one works (several times
// faster, a somewhat larger file), or the processor. 'auto' (or nothing) = the owner's own
// setting for that kind of file; 'gpu' still means the processor where no card can do it.
// Only MP4 files have the choice: ProRes and sound alone are always made by the processor.
export type EncodeWith = 'auto' | 'gpu' | 'cpu'
// The cards that work on this computer, found by trying them (main/encoders.ts): the maker's
// name for each kind of file a card can make, null where none can.
export interface ExportCards {
  h264: string | null
  hevc: string | null
}
export type CardKind = keyof ExportCards
// The kind of video a format holds that a card could make (null: ProRes and sound alone).
export const cardKind = (format: ExportFormat): CardKind | null => (format === 'mp4' ? 'h264' : format === 'hevc' ? 'hevc' : null)
export const cardFor = (cards: ExportCards | null | undefined, format: ExportFormat): string | null => {
  const k = cardKind(format)
  return cards && k ? cards[k] : null
}
// Who makes each kind when the owner has not chosen: the card for H.264. H.265 stays with the
// processor: it is chosen for its small files, and a card's H.265 gives much of that away
// (measured on one AMD card: 1.4 to 4 times the size of the processor's).
export const CARD_BY_DEFAULT: Record<CardKind, 'gpu' | 'cpu'> = { h264: 'gpu', hevc: 'cpu' }
export type ExportUse = Record<CardKind, 'gpu' | 'cpu'>
// What an export says afterwards about who made its video file.
export interface EncodedBy {
  used: 'gpu' | 'cpu'
  name?: string // the card's maker ("NVIDIA")
  fellBack?: string // the card was tried and gave up: why, in ffmpeg's words (the processor then made the file)
}
export const encodedByText = (e: EncodedBy | undefined): string =>
  !e ? '' : e.fellBack ? `The graphics card (${e.name}) could not finish this export, so the processor made the file.` : e.used === 'gpu' ? `Made by the graphics card (${e.name}).` : ''

export interface ExportPreset {
  id: string
  name: string
  what?: string // one line: what it is for
  group?: string // where it sits in the list
  format: ExportFormat
  width?: number // missing = the size of the sequence
  height?: number
  fit?: FitMode // what happens when the sequence has another shape than the export
  fps?: number // missing = the frame rate of the sequence
  quality?: Quality
  loudness?: number | null // bring the mix to this many LUFS; missing / null = as mixed
  mine?: boolean // saved by the user (kept in the editor's user folder)
  tag?: string // what is added to the file name when several presets are exported at once ("Reels")
}

export const FORMATS: { id: ExportFormat; name: string; ext: string; video: boolean; what: string }[] = [
  { id: 'mp4', name: 'MP4 (H.264)', ext: 'mp4', video: true, what: 'Plays everywhere. The one to upload.' },
  { id: 'hevc', name: 'MP4 (H.265 / HEVC)', ext: 'mp4', video: true, what: 'About half the size at the same quality, but slower to make and not accepted everywhere.' },
  { id: 'prores', name: 'MOV (ProRes 422 HQ)', ext: 'mov', video: true, what: 'A very large, near-lossless file for archiving or handing to another editor.' },
  { id: 'wav', name: 'WAV (sound only)', ext: 'wav', video: false, what: 'The sound alone, uncompressed.' },
  { id: 'mp3', name: 'MP3 (sound only)', ext: 'mp3', video: false, what: 'The sound alone, small.' }
]
export const FIT_MODES: { id: FitMode; name: string; what: string }[] = [
  { id: 'fit', name: 'Show all of it (black bars)', what: 'The whole picture, with black bars where the shapes differ.' },
  { id: 'fill', name: 'Fill the frame (crop the edges)', what: 'No bars: the picture is enlarged and its edges are cut off.' },
  { id: 'blur', name: 'Show all of it on a blurred copy', what: 'The whole picture, with a blurred, enlarged copy of itself behind it instead of bars.' }
]
// crf for H.264 (lower = better and bigger); H.265 looks the same about 5 higher
export const QUALITIES: { id: Quality; name: string; crf: number; what: string }[] = [
  { id: 'best', name: 'Best', crf: 15, what: 'Hard to tell from the original. Big file.' },
  { id: 'high', name: 'High', crf: 18, what: 'Right for uploading: the site compresses it again anyway.' },
  { id: 'good', name: 'Good', crf: 22, what: 'Smaller, still clean.' },
  { id: 'small', name: 'Small file', crf: 28, what: 'For sending a review copy quickly.' }
]
export const FRAME_RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60]

export const EXPORT_PRESETS: ExportPreset[] = [
  { id: 'match', name: 'Match the sequence', group: 'General', what: 'The same size and frame rate as your sequence, high quality.', format: 'mp4', quality: 'high' },
  { id: 'reels', tag: 'Reels', name: 'Reels / TikTok / Shorts (9:16)', group: 'Social', what: 'Vertical 1080×1920 at the loudness those apps use.', format: 'mp4', width: 1080, height: 1920, fit: 'blur', quality: 'high', loudness: -14 },
  { id: 'feed45', tag: 'Feed 4x5', name: 'Instagram / Facebook feed (4:5)', group: 'Social', what: 'Portrait 1080×1350: the tallest a feed post shows.', format: 'mp4', width: 1080, height: 1350, fit: 'fill', quality: 'high', loudness: -14 },
  { id: 'square', tag: 'Square', name: 'Square (1:1)', group: 'Social', what: '1080×1080.', format: 'mp4', width: 1080, height: 1080, fit: 'fill', quality: 'high', loudness: -14 },
  { id: 'youtube', tag: 'YouTube 1080p', name: 'YouTube 1080p (16:9)', group: 'YouTube', what: 'Landscape 1920×1080.', format: 'mp4', width: 1920, height: 1080, fit: 'fit', quality: 'high', loudness: -14 },
  { id: 'youtube4k', tag: 'YouTube 4K', name: 'YouTube 4K (16:9)', group: 'YouTube', what: 'Landscape 3840×2160.', format: 'mp4', width: 3840, height: 2160, fit: 'fit', quality: 'high', loudness: -14 },
  { id: 'review', tag: 'Review', name: 'Review copy (small file)', group: 'General', what: 'Half size and lighter quality, to send for a quick look.', format: 'mp4', quality: 'small' },
  { id: 'master', tag: 'Master', name: 'Master (ProRes)', group: 'General', what: 'A very large near-lossless file to keep, or to hand to another editor.', format: 'prores' },
  { id: 'wav', name: 'Sound only (WAV)', group: 'Sound', what: 'Just the mix, uncompressed.', format: 'wav' },
  { id: 'mp3', name: 'Sound only (MP3)', group: 'Sound', what: 'Just the mix, small.', format: 'mp3' }
]

const even = (x: number) => Math.max(2, Math.round(x / 2) * 2)
// What an export with this preset really produces for a given sequence.
export interface ExportOutput {
  format: ExportFormat
  ext: string
  video: boolean
  width: number
  height: number
  fit: FitMode
  resize: boolean // the picture is scaled (the size differs from the sequence)
  reshape: boolean // the shape differs too, so `fit` matters
  fps: number
  crf: number
  loudness: number | null
  // (set by the editor for a sequence used inside another) the picture keeps its see-through parts:
  // the file gets a second picture that says how solid each point is (see the end of buildExportArgs)
  seeThrough?: boolean
  // (set by the editor) who makes the video file; missing = the owner's own setting (see EncodeWith)
  encoder?: EncodeWith
}
export function resolveExport(p: ExportPreset, seq: ProjectSettings): ExportOutput {
  const f = FORMATS.find((x) => x.id === p.format) || FORMATS[0]
  let width = p.width && p.height ? p.width : seq.width
  let height = p.width && p.height ? p.height : seq.height
  // the review copy: half the sequence, when no size was asked for
  if (!(p.width && p.height) && p.quality === 'small' && p.id === 'review') {
    width = seq.width / 2
    height = seq.height / 2
  }
  width = even(width)
  height = even(height)
  const q = QUALITIES.find((x) => x.id === (p.quality || 'high')) || QUALITIES[1]
  const sameShape = Math.abs(width / height - seq.width / seq.height) < 0.01
  return {
    format: f.id,
    ext: f.ext,
    video: f.video,
    width,
    height,
    fit: p.fit || 'fit',
    resize: width !== seq.width || height !== seq.height,
    reshape: !sameShape,
    fps: p.fps && p.fps > 0 ? p.fps : seq.fps,
    crf: q.crf,
    loudness: typeof p.loudness === 'number' ? p.loudness : null
  }
}
// A preset as the user (or the AI) wrote it, made safe.
export function cleanPreset(p: Partial<ExportPreset> & { name?: string }): ExportPreset {
  const format = FORMATS.some((f) => f.id === p.format) ? (p.format as ExportFormat) : 'mp4'
  const out: ExportPreset = { id: String(p.id || `my-${Date.now().toString(36)}`), name: String(p.name || 'My preset').slice(0, 60), format }
  if (p.what) out.what = String(p.what).slice(0, 160)
  const w = Number(p.width)
  const h = Number(p.height)
  if (w >= 16 && h >= 16 && w <= 8192 && h <= 8192) {
    out.width = even(w)
    out.height = even(h)
  }
  if (FIT_MODES.some((m) => m.id === p.fit)) out.fit = p.fit
  const fps = Number(p.fps)
  if (fps >= 1 && fps <= 120) out.fps = fps
  if (QUALITIES.some((q) => q.id === p.quality)) out.quality = p.quality
  if (typeof p.loudness === 'number' && isFinite(p.loudness)) out.loudness = Math.max(-40, Math.min(-5, p.loudness))
  if (p.group) out.group = String(p.group)
  return out
}
// "Reels", "reels", "Reels / TikTok / Shorts (9:16)" all find the same preset.
export function findExportPreset(all: ExportPreset[], ref: string): ExportPreset | undefined {
  const r = String(ref || '').trim().toLowerCase()
  if (!r) return undefined
  return all.find((p) => p.id.toLowerCase() === r) || all.find((p) => p.name.toLowerCase() === r) || all.find((p) => p.name.toLowerCase().includes(r))
}

// What a preset adds to a file name, so several exports of one video can sit in one folder
// ("My video - Reels.mp4"). The plain sequence export and the sound-only ones add nothing.
export function fileTag(p: ExportPreset): string {
  const tag = p.mine ? p.name : p.tag || ''
  return tag.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
}
