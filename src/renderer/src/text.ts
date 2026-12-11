// Draws a text clip. The preview and the export both use this one function (the export
// renders each text clip to a transparent picture with it), so they always match.
import { CaptionStyle, TextProps } from '../../shared/project'
import type { Cue } from '../../shared/captions'

export interface TextLayout {
  lines: string[]
  widths: number[]
  size: number // font size in pixels
  lineH: number
  blockW: number
  blockH: number
  // the text block's box in frame pixels (without outline / background padding)
  x: number
  y: number
}

let measureCtx: CanvasRenderingContext2D | null = null
const fontOf = (t: TextProps, size: number) => `${t.italic ? 'italic ' : ''}${t.bold ? '700' : '400'} ${size}px "${t.font}", "Segoe UI", Arial, sans-serif`

export function layoutText(W: number, H: number, t: TextProps, ctx?: CanvasRenderingContext2D): TextLayout {
  const c = ctx || (measureCtx ||= document.createElement('canvas').getContext('2d')!)
  const size = Math.max(4, (t.size / 100) * H)
  c.font = fontOf(t, size)
  const maxW = Math.max(size, (t.maxWidth ?? 0.9) * W)
  const lines: string[] = []
  for (const para of (t.text || ' ').split('\n')) {
    // wrap words that do not fit on one line
    let line = ''
    for (const word of para.split(' ')) {
      const tryLine = line ? `${line} ${word}` : word
      if (line && c.measureText(tryLine).width > maxW) {
        lines.push(line)
        line = word
      } else line = tryLine
    }
    lines.push(line)
  }
  const widths = lines.map((l) => c.measureText(l).width)
  const lineH = size * 1.18
  const blockW = Math.max(1, ...widths)
  const blockH = lines.length * lineH
  return { lines, widths, size, lineH, blockW, blockH, x: t.x * W - blockW / 2, y: t.y * H - blockH / 2 }
}

// The box to show around a selected text (and to click on), as fractions of the frame.
export function textBounds(W: number, H: number, t: TextProps): { x: number; y: number; w: number; h: number } {
  const l = layoutText(W, H, t)
  const pad = l.size * (t.box ? 0.3 : 0.12)
  return { x: (l.x - pad) / W, y: (l.y - pad) / H, w: (l.blockW + pad * 2) / W, h: (l.blockH + pad * 2) / H }
}

export function drawTextClip(ctx: CanvasRenderingContext2D, W: number, H: number, t: TextProps): void {
  const l = layoutText(W, H, t, ctx)
  ctx.save()
  if (t.rotation) {
    // turned around the middle of the text block
    const cx = l.x + l.blockW / 2
    const cy = l.y + l.blockH / 2
    ctx.translate(cx, cy)
    ctx.rotate((t.rotation * Math.PI) / 180)
    ctx.translate(-cx, -cy)
  }
  ctx.globalAlpha *= Math.max(0, Math.min(1, t.opacity ?? 1)) // on top of a fade set by the caller
  ctx.font = fontOf(t, l.size)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'

  if (t.box) {
    const padX = l.size * 0.35
    const padY = l.size * 0.2
    ctx.save()
    ctx.globalAlpha *= Math.max(0, Math.min(1, t.boxOpacity ?? 0.7))
    ctx.fillStyle = t.boxColor || '#000000'
    ctx.beginPath()
    ctx.roundRect(l.x - padX, l.y - padY, l.blockW + padX * 2, l.blockH + padY * 2, l.size * 0.12)
    ctx.fill()
    ctx.restore()
  }

  const lineX = (i: number) => (t.align === 'left' ? l.x : t.align === 'right' ? l.x + l.blockW - l.widths[i] : l.x + (l.blockW - l.widths[i]) / 2)
  const lineY = (i: number) => l.y + l.lineH * (i + 0.5)
  const each = (fn: (line: string, x: number, y: number) => void) => l.lines.forEach((line, i) => fn(line, lineX(i), lineY(i)))

  if (t.shadow) {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.75)'
    ctx.shadowBlur = l.size * 0.18
    ctx.shadowOffsetX = l.size * 0.04
    ctx.shadowOffsetY = l.size * 0.06
    ctx.fillStyle = t.color
    if (t.outline > 0) {
      ctx.strokeStyle = t.outlineColor
      ctx.lineWidth = (t.outline / 100) * l.size * 2
      each((line, x, y) => ctx.strokeText(line, x, y))
    } else each((line, x, y) => ctx.fillText(line, x, y))
    ctx.restore()
  }
  if (t.outline > 0) {
    ctx.strokeStyle = t.outlineColor
    ctx.lineWidth = (t.outline / 100) * l.size * 2 // half of the stroke sits under the fill
    each((line, x, y) => ctx.strokeText(line, x, y))
  }
  ctx.fillStyle = t.color
  each((line, x, y) => ctx.fillText(line, x, y))
  ctx.restore()
}

// A transparent PNG of the text at the sequence size, for the export.
export function renderTextPng(W: number, H: number, t: TextProps): string {
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  drawTextClip(cv.getContext('2d')!, W, H, t)
  return cv.toDataURL('image/png')
}

// ---------------- captions ----------------

interface CaptionLayout {
  lines: { text: string; index: number; x: number; w: number }[][] // words per line
  size: number
  lineH: number
  blockW: number
  blockH: number
  x: number
  y: number
}
const captionFont = (s: CaptionStyle, size: number) => `${s.italic ? 'italic ' : ''}${s.bold ? '700' : '400'} ${size}px "${s.font}", "Segoe UI", Arial, sans-serif`

function layoutCaption(W: number, H: number, s: CaptionStyle, cue: Cue, ctx?: CanvasRenderingContext2D): CaptionLayout {
  const c = ctx || (measureCtx ||= document.createElement('canvas').getContext('2d')!)
  const size = Math.max(4, (s.size / 100) * H)
  c.font = captionFont(s, size)
  const maxW = 0.88 * W
  const space = c.measureText(' ').width
  const lines: CaptionLayout['lines'] = [[]]
  let lineW = 0
  cue.words.forEach((word, index) => {
    const text = s.uppercase ? word.w.toUpperCase() : word.w
    const w = c.measureText(text).width
    let line = lines[lines.length - 1]
    if (line.length && lineW + space + w > maxW) {
      line = []
      lines.push(line)
      lineW = 0
    }
    const x = line.length ? lineW + space : 0
    line.push({ text, index, x, w })
    lineW = x + w
  })
  const widths = lines.map((l) => (l.length ? l[l.length - 1].x + l[l.length - 1].w : 0))
  const lineH = size * 1.2
  const blockW = Math.max(1, ...widths)
  const blockH = lines.length * lineH
  // centre every line
  lines.forEach((l, i) => l.forEach((word) => (word.x += (blockW - widths[i]) / 2)))
  return { lines, size, lineH, blockW, blockH, x: W / 2 - blockW / 2, y: s.y * H - blockH / 2 }
}

// Draws one caption. `active` is the word being spoken (it gets the highlight color when the style uses one).
export function drawCaption(ctx: CanvasRenderingContext2D, W: number, H: number, s: CaptionStyle, cue: Cue, active: number): void {
  const l = layoutCaption(W, H, s, cue, ctx)
  ctx.save()
  ctx.font = captionFont(s, l.size)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'
  if (s.box) {
    const padX = l.size * 0.4
    const padY = l.size * 0.22
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, s.boxOpacity))
    ctx.fillStyle = s.boxColor
    ctx.beginPath()
    ctx.roundRect(l.x - padX, l.y - padY, l.blockW + padX * 2, l.blockH + padY * 2, l.size * 0.14)
    ctx.fill()
    ctx.restore()
  }
  const each = (fn: (text: string, x: number, y: number, index: number) => void) =>
    l.lines.forEach((line, i) => line.forEach((word) => fn(word.text, l.x + word.x, l.y + l.lineH * (i + 0.5), word.index)))
  if (s.shadow) {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.75)'
    ctx.shadowBlur = l.size * 0.18
    ctx.shadowOffsetY = l.size * 0.06
    ctx.fillStyle = s.color
    each((text, x, y) => ctx.fillText(text, x, y))
    ctx.restore()
  }
  if (s.outline > 0) {
    ctx.strokeStyle = s.outlineColor
    ctx.lineWidth = (s.outline / 100) * l.size * 2
    each((text, x, y) => ctx.strokeText(text, x, y))
  }
  each((text, x, y, index) => {
    ctx.fillStyle = s.highlight && index === active ? s.highlightColor : s.color
    ctx.fillText(text, x, y)
  })
  ctx.restore()
}

// The horizontal strip of the frame that captions can occupy (for the export, which only
// needs to carry that strip instead of whole frames).
export function captionBand(W: number, H: number, s: CaptionStyle, cues: Cue[]): { top: number; height: number } {
  let tallest = 0
  for (const cue of cues) tallest = Math.max(tallest, layoutCaption(W, H, s, cue).blockH)
  const pad = (s.size / 100) * H * 0.9
  const top = Math.max(0, Math.floor(s.y * H - tallest / 2 - pad))
  const bottom = Math.min(H, Math.ceil(s.y * H + tallest / 2 + pad))
  return { top, height: Math.max(2, (bottom - top) & ~1) }
}

export function renderCaptionStrip(W: number, H: number, band: { top: number; height: number }, s: CaptionStyle, cue: Cue | null, active: number): string {
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = band.height
  const ctx = cv.getContext('2d')!
  if (cue) {
    ctx.translate(0, -band.top)
    drawCaption(ctx, W, H, s, cue, active)
  }
  return cv.toDataURL('image/png')
}
