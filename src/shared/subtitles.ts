// The captions as a file of their own: .srt (YouTube, Facebook, LinkedIn, most players), .vtt
// (the web) or plain text. Such a file is uploaded WITH the video, and the viewer can switch the
// captions on and off there, instead of (or as well as) having them drawn into the picture.
//
// The words and their times come from the same place as the captions in the picture
// (captions.ts), so they follow the cuts in the same way.
import { captionCues } from './captions'
import type { Project } from './project'

export type SubtitleFormat = 'srt' | 'vtt' | 'txt'
export const SUBTITLE_FORMATS: { id: SubtitleFormat; name: string; what: string }[] = [
  { id: 'srt', name: 'SRT', what: 'The usual captions file: YouTube, Facebook, LinkedIn, Vimeo and most players take it.' },
  { id: 'vtt', name: 'WebVTT', what: 'The captions file of web pages (the video player of a website).' },
  { id: 'txt', name: 'Plain text', what: 'Only the words, one caption a line, without times: for a description or a post.' }
]
// How the words are divided over the captions:
//   shown    as in the video (the caption style's own length, with every break set by hand)
//   reading  longer captions of up to two lines, as a viewer expects from switch-on captions
export type SubtitleLines = 'shown' | 'reading'
export const SUBTITLE_LINES: { id: SubtitleLines; name: string; what: string }[] = [
  { id: 'shown', name: 'As in the video', what: 'The same captions as the ones drawn in the picture, with the same timing.' },
  { id: 'reading', name: 'Longer, for reading', what: 'Whole phrases of up to two lines. Better when the captions in the video are one or two words at a time.' }
]
export const LINE_CHARS = 42 // the usual most letters on one line of a caption
// The division that suits a project: short pop-up captions read badly as a captions file.
export const suggestedLines = (p: Project): SubtitleLines => ((p.captions?.style.maxChars ?? 30) < 20 ? 'reading' : 'shown')

export interface SubtitleCue {
  start: number
  end: number
  text: string // lines divided by \n
}

// One long line as two of about the same length (broken at the space nearest the middle).
export function twoLines(text: string, most = LINE_CHARS): string {
  if (text.length <= most) return text
  const words = text.split(' ')
  let best = -1
  let bestGap = Infinity
  let left = 0
  for (let i = 0; i < words.length - 1; i++) {
    left += words[i].length + (i ? 1 : 0)
    const gap = Math.abs(left - (text.length - left - 1))
    if (gap < bestGap) {
      bestGap = gap
      best = i
    }
  }
  if (best < 0) return text
  return `${words.slice(0, best + 1).join(' ')}\n${words.slice(best + 1).join(' ')}`
}

// The captions of the open sequence as plain cues. With a range, only what falls inside it,
// counted from the start of the range (so the file fits a video exported from that range).
export function subtitleCues(p: Project, o: { lines?: SubtitleLines; range?: { start: number; end: number } | null } = {}): SubtitleCue[] {
  const lines = o.lines || 'shown'
  const style = p.captions?.style
  const source = lines === 'reading' && style ? { ...p, captions: { ...p.captions!, style: { ...style, maxChars: LINE_CHARS * 2 } } } : p
  const from = o.range ? o.range.start : 0
  const to = o.range ? o.range.end : Infinity
  const out: SubtitleCue[] = []
  for (const c of captionCues(source)) {
    const start = Math.max(c.start, from)
    const end = Math.min(c.end, to)
    if (end - start < 0.05) continue
    const text = c.words.map((w) => w.w).join(' ').replace(/\s+/g, ' ').trim()
    if (!text) continue
    out.push({ start: start - from, end: end - from, text: lines === 'reading' ? twoLines(text) : text })
  }
  return out
}

// 3725.5 -> "01:02:05,500" (SRT) or "01:02:05.500" (WebVTT)
export function stamp(seconds: number, comma: boolean): string {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${comma ? ',' : '.'}${String(ms % 1000).padStart(3, '0')}`
}

export function subtitleFile(cues: SubtitleCue[], format: SubtitleFormat): string {
  if (format === 'txt') return cues.map((c) => c.text.replace(/\n/g, ' ')).join('\n') + '\n'
  if (format === 'vtt') return 'WEBVTT\n\n' + cues.map((c) => `${stamp(c.start, false)} --> ${stamp(c.end, false)}\n${c.text}\n`).join('\n')
  // SRT: numbered from 1, a comma before the thousandths, lines ending the Windows way
  return cues.map((c, i) => `${i + 1}\r\n${stamp(c.start, true)} --> ${stamp(c.end, true)}\r\n${c.text.replace(/\n/g, '\r\n')}\r\n`).join('\r\n')
}

export const subtitleExt = (file: string, format: SubtitleFormat) => (new RegExp(`\\.${format}$`, 'i').test(file) ? file : file.replace(/\.(srt|vtt|txt|mp4|mov|wav|mp3)$/i, '') + '.' + format)
