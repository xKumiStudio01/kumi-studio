import { channelPan } from '../shared/audio'
import { audibleTracks, masterGain, trackFilters } from '../shared/mixer'
import { spawn, ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Clip, ClipColor, clipSpeed, ExportOptions, hasSpeedRamp, isDrawn, slidersNeutral, localAtOffset, localAtOffsetExpr, Project, projectDuration, sourceOffset, speedPieces } from '../shared/project'
import { clipBlends, clipWindow, isPlainPlacement, NEUTRAL_TRANSFORM, placement } from '../shared/motion'
import { exprFor, hasPictureKeys, valueAt } from '../shared/keys'
import { xfadeName } from '../shared/transitions'
import { fxFfmpeg, gradeFfmpeg, isNeutralFx } from '../shared/fx'
import { limitsEffects } from '../shared/mask'
import { blendOf, softLightLut } from '../shared/blend'
import { FFMPEG } from './media'
import { Card, cardArgs, cardPix, findCards } from './encoders'
import type { EncodedBy } from '../shared/export-presets'

const n = (x: number) => x.toFixed(4)

// Sound at another speed, keeping its pitch (one step can only go down to half speed, so they are chained).
function tempoChain(speed: number): string {
  let out = ''
  let r = Math.max(0.02, speed)
  while (r < 0.5) {
    out += ',atempo=0.5'
    r /= 0.5
  }
  while (r > 100) {
    out += ',atempo=100'
    r /= 100
  }
  return Math.abs(r - 1) < 1e-6 && !out ? '' : `${out},atempo=${r.toFixed(5)}`
}
// The stretches the sound of a speed-ramped clip is cut into, between clip times a and b: where
// the speed is even, one stretch; where it changes, a new one every fifth of a second.
function rampCuts(c: Clip, a: number, b: number): [number, number][] {
  const marks = new Set<number>([a, b])
  for (const q of speedPieces(c) || []) {
    for (const t of [q.t0, q.t1]) if (t > a + 1e-6 && t < b - 1e-6) marks.add(t)
    if (Math.abs(q.v1 - q.v0) > 1e-6) {
      const from = Math.max(a, q.t0)
      const to = Math.min(b, q.t1)
      for (let t = from + 0.2; t < to - 0.05; t += 0.2) marks.add(t)
    }
  }
  const at = [...marks].sort((x, y) => x - y)
  const out: [number, number][] = []
  for (let i = 0; i < at.length - 1; i++) if (at[i + 1] - at[i] > 0.002) out.push([at[i], at[i + 1]])
  return out.length ? out : [[a, b]]
}

// A mask: the picture `src` with its see-through channel multiplied by the mask's picture (ffmpeg
// input number `maskInput`, one PNG drawn by the editor), which is sized to the picture first.
// flips: the same mirroring the picture has already had. id: a number that makes the labels unique.
// moving: the mask has keyframes and comes as a run of pictures, one per frame it changes on; its
// first picture belongs to frame number `first` of the stream it is multiplied with.
// fps: the export's frames a second. THE MASK MUST COME IN ON THE PICTURE'S OWN CLOCK (fps=...):
// `blend` gives its result a clock fine enough for both of its inputs, and a single PNG read by
// itself counts 25 a second. With a picture counted in 24ths (or 30ths, 60ths) the result then
// counted in 600ths, and the step that moves a clip to its place in the export by a whole number
// of FRAMES (setpts=PTS+<f0 - k1>, in every way of placing a clip) moved it by that many 600ths
// instead: a masked clip that did not start where the export starts showed for a few frames, or
// not at all, and a masked video showed the wrong frames. Only in the export, and not at 25 fps.
// maskstart-test holds every frame of such exports.
function maskMul(src: string, maskInput: number, out: string, id: number, fps: number, flips = '', moving: { first: number } | null = null): string[] {
  return [
    moving
      ? `[${maskInput}:v]fps=${fps},setpts=N+${moving.first},format=rgba${flips}[mka${id}]`
      : // (the one mask picture is dated before the clip's first frame, so it is there for every frame)
        `[${maskInput}:v]fps=${fps},setpts=PTS-10/TB,format=rgba${flips}[mka${id}]`,
    `[mka${id}][${src}]scale2ref=flags=bilinear[mkb${id}][mkc${id}]`,
    `[mkc${id}]format=gbrap[mkd${id}]`,
    `[mkb${id}]format=gbrap[mke${id}]`,
    `[mkd${id}][mke${id}]blend=c3_mode=multiply,format=rgba[${out}]`
  ]
}

// The clip's color correction as ffmpeg filters on RGB, written to give the same result as the
// preview's canvas filter: brightness(b) contrast(c) saturate(s), in that order.
function colorFilters(color?: ClipColor, suffix = ''): string {
  if (!color || slidersNeutral(color)) return ''
  const f = (x: number) => x.toFixed(5)
  const { brightness: B, contrast: C, saturation: S } = color
  let out = ''
  if (B !== 1 || C !== 1) {
    const e = `'clip((clip(val*${f(B)},0,255)-127.5)*${f(C)}+127.5,0,255)'`
    out += `,lutrgb=r=${e}:g=${e}:b=${e}${suffix}`
  }
  if (S !== 1) {
    const r = 0.213
    const g = 0.715
    const b = 0.072
    out +=
      `,colorchannelmixer=rr=${f(r + (1 - r) * S)}:rg=${f(g - g * S)}:rb=${f(b - b * S)}` +
      `:gr=${f(r - r * S)}:gg=${f(g + (1 - g) * S)}:gb=${f(b - b * S)}` +
      `:br=${f(r - r * S)}:bg=${f(g - g * S)}:bb=${f(b + (1 - b) * S)}${suffix}`
  }
  return out
}

// The timeline's sound as ffmpeg inputs and filters: every audio clip (not on a muted track) cut,
// sped, faded and set to its volume, put at its place and mixed onto `base` (a silent input).
// Used by the export and by the loudness measurement, so both hear exactly the same mix.
// Returns the number of the next free input.
export function addAudioMix(
  project: Project,
  media: Map<string, { path: string; hasAudio: boolean }>,
  R0: number,
  R1: number,
  args: string[],
  graph: string[],
  input: number,
  base: string,
  out: string,
  clean?: Map<string, string> // clip id -> the cleaned copy of its sound (noise reduction; see clean.ts)
): number {
  // (muted tracks are left out; while a track is on Solo, so is every track that is not)
  const heard = audibleTracks(project.tracks)
  const audioTracks = project.tracks.filter((t) => heard.has(t.id))
  const blends = clipBlends(project)
  const mixIns = [base]
  let ai = 0
  for (const t of audioTracks) {
    // The mixer: a track that changes its sound (EQ, compressor, volume, pan) has its clips mixed
    // into one first and its filters put on that, in the same order as the preview's bus.
    const chain = trackFilters(t)
    const mine: string[] = []
    const clips = project.clips.filter((c) => c.trackId === t.id)
    for (const c of clips) {
      const m = media.get(c.mediaId)
      if (!m || !m.hasAudio || c.off) continue
      const b = blends.get(c.id)
      const lead = b?.lead || 0
      const from = c.start - lead
      const len = c.duration + lead + (b?.tail || 0)
      const ws = Math.max(from, R0)
      const we = Math.min(from + len, R1)
      if (we - ws <= 1e-6) continue
      const skip = ws - from
      const sp = clipSpeed(c) || 1
      const ramp = hasSpeedRamp(c)
      const local0 = skip - lead // the clip's own time where its sound starts in this export
      const s0 = sourceOffset(c, local0)
      // (a clip with noise reduction reads the cleaned copy of its sound: the same moments, the same file the preview plays)
      args.push('-ss', n(c.in + (ramp ? s0 : local0 * sp)), '-t', n(ramp ? sourceOffset(c, local0 + (we - ws)) - s0 : (we - ws) * sp), '-i', (c.denoise && clean?.get(c.id)) || m.path)
      const ms = Math.round((ws - R0) * 1000)
      // faster or slower sound, keeping its pitch
      const tempo = !ramp && sp !== 1 ? tempoChain(sp) : ''
      // (which side of the recording plays where, when the clip says so)
      const sides = channelPan(c.channels)
      let source = `[${input}:a]aformat=sample_rates=48000:channel_layouts=stereo${sides ? `,${sides}` : ''}`
      if (ramp) {
        // A speed that changes along the clip: the sound is cut into short stretches, each played at
        // its own even speed and made exactly as long as it has to be, then joined again. So it
        // stays in step with the picture all the way, and keeps its pitch.
        const cuts = rampCuts(c, local0, local0 + (we - ws))
        graph.push(`${source},asplit=${cuts.length}${cuts.map((_, i) => `[rs${ai}_${i}]`).join('')}`)
        cuts.forEach(([a, b], i) => {
          const from = sourceOffset(c, a) - s0
          const to = sourceOffset(c, b) - s0
          const len = b - a
          graph.push(`[rs${ai}_${i}]atrim=start=${from.toFixed(6)}:end=${to.toFixed(6)},asetpts=PTS-STARTPTS${tempoChain((to - from) / len)},apad=whole_dur=${len.toFixed(6)},atrim=end=${len.toFixed(6)},asetpts=PTS-STARTPTS[rt${ai}_${i}]`)
        })
        graph.push(`${cuts.map((_, i) => `[rt${ai}_${i}]`).join('')}concat=n=${cuts.length}:v=0:a=1[rc${ai}]`)
        source = `[rc${ai}]anull`
      }
      // fades and cross fades (straight-line, the same as the preview)
      let fades = ''
      if (b?.inLen) fades += `,afade=t=in:st=0:d=${n(b.inLen)}`
      else if (c.fadeIn && c.fadeIn > 0) fades += `,afade=t=in:st=0:d=${n(c.fadeIn)}`
      if (b?.outLen) fades += `,afade=t=out:st=${n(len - b.outLen)}:d=${n(b.outLen)}`
      else if (c.fadeOut && c.fadeOut > 0) fades += `,afade=t=out:st=${n(lead + c.duration - c.fadeOut)}:d=${n(c.fadeOut)}`
      // the fades are timed from where the clip starts sounding, then the piece is put at its place in the export
      // volume keyframes: the same curve as the preview, on the clip's own clock
      const volKeys = c.keys?.volume?.length ? `,volume=volume='max(0,${exprFor(c.keys.volume, 't')})':eval=frame` : ''
      const timed = fades || volKeys ? `,asetpts=PTS-STARTPTS+${n(skip)}/TB${volKeys}${fades},asetpts=PTS-STARTPTS` : ''
      graph.push(`${source},volume=${volKeys ? 1 : c.volume}${tempo}${timed},adelay=${ms}:all=1[a${ai}]`)
      ;(chain ? mine : mixIns).push(`a${ai}`)
      ai++
      input++
    }
    if (chain && mine.length) {
      const bus = `tr${mixIns.length}_${ai}`
      const together = mine.length > 1 ? `${mine.map((x) => `[${x}]`).join('')}amix=inputs=${mine.length}:normalize=0:duration=longest,` : `[${mine[0]}]`
      graph.push(`${together}${chain}[${bus}]`)
      mixIns.push(bus)
    }
  }
  // the master volume of this sequence comes last
  const master = masterGain(project.settings)
  graph.push(`${mixIns.map((x) => `[${x}]`).join('')}amix=inputs=${mixIns.length}:normalize=0:duration=first${master !== 1 ? `,volume=${Math.round(master * 1e6) / 1e6}` : ''}[${out}]`)
  return input
}

// Builds one ffmpeg run from the timeline. Video tracks stack bottom (V1) to top,
// each clip fit inside the frame with transparent borders (same as the preview).
// Audio clips are delayed to their timeline position and mixed.
export function buildExportArgs(
  project: Project,
  // textFiles: clip id -> PNG file of that text clip. captionList: a list file of caption pictures (see runExport).
  // textLists: clip id -> a list file of pictures, for an animated text clip.
  // gainDb / limit: one gain for the whole mix and a ceiling under full scale (see runExport, loudness).
  opts: ExportOptions & { textFiles?: Record<string, string>; textLists?: Record<string, string>; captionList?: string; captionTop?: number; gainDb?: number; limit?: boolean; clean?: Map<string, string> }
): { args: string[]; graphFile: string; duration: number } {
  const { width: W, height: H, fps } = project.settings
  let D = projectDuration(project)
  if (D <= 0) throw new Error('The timeline is empty.')
  // Export only the In/Out range: every clip is rendered just for the part of it inside the range,
  // but its fades and dissolves keep their place on the whole timeline (a range that starts in the
  // middle of a fade starts half faded, as it looks in the editor).
  let R0 = 0
  let R1 = D
  if (opts.range) {
    const { start, end } = opts.range
    if (!(end > start)) throw new Error('The Out point must be after the In point.')
    R0 = start
    R1 = end
    D = end - start
  }
  const media = new Map(project.media.map((m) => [m.id, m]))
  const missing = project.clips
    .filter((c) => !isDrawn(c) && c.start < R1 && c.start + c.duration > R0 && !fs.existsSync(media.get(c.mediaId)?.path || ''))
    .map((c) => media.get(c.mediaId)?.name)
  const textFiles = opts.textFiles || {}
  const textLists = opts.textLists || {}
  if (missing.length) throw new Error(`Media is offline: ${[...new Set(missing)].join(', ')}. Relink it first.`)

  const args: string[] = ['-y', '-hide_banner', '-nostats', '-progress', 'pipe:1']
  // A sequence that is used inside another is made with its see-through parts kept: it starts from
  // nothing instead of black, every layer is laid on with the picture's own see-through channel
  // kept up to date, and the file gets two pictures (see the end of the graph).
  const see = !!opts.output?.seeThrough
  args.push('-f', 'lavfi', '-i', see ? `color=c=black@0:s=${W}x${H}:r=${fps}:d=${n(D)},format=yuva420p` : `color=c=black:s=${W}x${H}:r=${fps}:d=${n(D)}`)
  args.push('-f', 'lavfi', '-t', n(D), '-i', 'anullsrc=r=48000:cl=stereo')
  let input = 2
  const graph: string[] = []

  const videoTracks = project.tracks.filter((t) => t.kind === 'video' && !t.hidden)

  // cross dissolves: a clip may play a little before its start (lead) and after its end (tail)
  const blends = clipBlends(project)

  let last = '0:v'
  let vi = 0
  // clips joined by transitions, waiting to be run together (see below)
  let chain: { id: string; label: string; f0: number; f1: number; when: string; ts: number; te: number; name: string }[] = []
  let groups = 0
  const flush = () => {
    const first = chain[0]
    let cur = first.label
    for (let i = 1; i < chain.length; i++) {
      const c = chain[i]
      const next = `xf${groups}_${i}`
      // times are counted from the first clip's first frame; a range that starts inside the transition gives a negative offset
      graph.push(`[${cur}][${c.label}]xfade=transition=${c.name}:duration=${n(Math.max(1, c.te - c.ts) / fps)}:offset=${n((c.ts - first.f0) / fps)}[${next}]`)
      cur = next
    }
    const end = chain[chain.length - 1].f1
    const out = `xg${groups}`
    graph.push(`[${cur}]setpts=PTS+${n(first.f0 / fps)}/TB[${cur}t]`)
    graph.push(`[${last}][${cur}t]overlay=eof_action=pass:enable='between(t,${((first.f0 - 0.5) / fps).toFixed(6)},${((end - 0.5) / fps).toFixed(6)})'[${out}]`)
    last = out
    groups++
    chain = []
  }
  // A clip's LUT as a filter (with a leading comma), or '' when it has none. The table is a file in
  // the render's folder (see luts.ts). The picture is made plain RGB first: 10 bits a colour when
  // the clip's file has more than 8, so flat footage keeps its fine steps through the LUT.
  // holes: the picture may have see-through parts, which are kept.
  const lutOf = (c: Clip, suffix = '', holes = false): string => {
    const l = opts.luts?.get(c.id)
    // (several LUTs: one after the other, in the clip's order)
    return l?.files.length ? `,format=${holes ? 'gbrap' : l.deep && !suffix && isNeutralFx(c.fx) ? 'gbrp10le' : 'gbrp'}` + l.files.map((f) => `,lut3d=file=${f}:interp=trilinear${suffix}`).join('') : ''
  }
  for (const t of videoTracks) {
    const clips = project.clips.filter((c) => c.trackId === t.id).sort((a, b) => a.start - b.start)
    for (const c of clips) {
      if (c.off) continue // turned off: not exported
      if (c.kind === 'adjust') {
        const aw = clipWindow(c, blends.get(c.id), R0, R1, fps)
        const amount = Math.max(0, Math.min(1, c.adjust?.amount ?? 1))
        if (!aw || amount <= 0) continue
        if (chain.length) flush()
        const during = `between(t,${((aw.f0 - 0.5) / fps).toFixed(6)},${((aw.f1 - 0.5) / fps).toFixed(6)})`
        const en = `:enable='${during}'`
        const look = gradeFfmpeg(c.color, en) + colorFilters(c.color, en)
        // (in a see-through picture the copy keeps its see-through parts through all of this, as in the preview)
        const soft = fxFfmpeg(c.fx, H, en, see)
        const alut = lutOf(c, en, see) // (its LUT, if it has one: after sharpen / blur, before the colour controls)
        if (!look && !soft && !alut) continue
        // how strongly it shows: its amount, and its fades (timed on the export's own clock)
        let strength = amount < 1 ? `,colorchannelmixer=aa=${amount.toFixed(4)}` : ''
        if (c.fadeIn && c.fadeIn > 0) strength += `,fade=t=in:st=${n(Math.max(0, c.start - R0))}:d=${n(c.fadeIn)}:alpha=1`
        if (c.fadeOut && c.fadeOut > 0) strength += `,fade=t=out:st=${n(Math.max(0, c.start + c.duration - c.fadeOut - R0))}:d=${n(c.fadeOut)}:alpha=1`
        graph.push(`[${last}]split[ab${vi}][ad${vi}]`)
        graph.push(`[ad${vi}]${soft ? `format=${see ? 'gbrap' : 'gbrp'}${soft},` : ''}${alut ? alut.slice(1) + ',' : ''}format=rgba${look}${strength}[av${vi}]`)
        let shown = `av${vi}`
        const amask = textFiles[`mask:${c.id}`]
        if (amask) {
          // only part of the frame is changed (a part that may move: then the mask is a run of pictures)
          const amoving = textLists[`mask:${c.id}`]
          if (amoving) args.push('-f', 'concat', '-safe', '0', '-i', amoving)
          else args.push('-i', amask)
          graph.push(...maskMul(shown, input, `aw${vi}`, vi, fps, '', amoving ? { first: aw.f0 } : null))
          shown = `aw${vi}`
          input++
        }
        graph.push(`[ab${vi}][${shown}]overlay=eof_action=pass:enable='${during}'[ao${vi}]`)
        last = `ao${vi}`
        vi++
        continue
      }
      // a title or shape comes in as a transparent picture the size of the frame, drawn by the editor
      if (isDrawn(c) && !textFiles[c.id]) continue
      const m = isDrawn(c) ? { kind: 'image' as const, path: textFiles[c.id], width: W, height: H } : media.get(c.mediaId)!
      const b = blends.get(c.id)
      const lead = b?.lead || 0
      const sp = clipSpeed(c) || 1
      // Everything is placed in whole frames, so a clip can never land a frame early or late and
      // no frame is left uncovered at a cut. f0 / f1: the export frames this piece covers.
      const win = clipWindow(c, b, R0, R1, fps)
      if (!win) continue
      const { ws, we, skip, f0, f1 } = win
      let seekAt = 0 // where in the file the reading starts (frames are timed from there)
      let steady = '' // a stabilized clip: what steadies its frames, before anything else is done to them
      // an animated title comes as a run of pictures; a still one (or a photo) as one picture held
      if (isDrawn(c) && textLists[c.id]) args.push('-f', 'concat', '-safe', '0', '-i', textLists[c.id])
      else if (m.kind === 'image') args.push('-loop', '1', '-framerate', String(fps), '-t', n(we - ws), '-i', m.path)
      else {
        // start on the source frame that is showing at that moment (the same one the preview shows),
        // not the next one: ask for a hair less than one frame earlier
        // (a faster or slower clip uses more or less footage per second; a freeze frame needs just its one picture)
        // (a speed that changes along the clip: where in the file the first frame is, and how much of the file is gone through)
        const ramp = hasSpeedRamp(c)
        const local0 = skip - lead
        const at = c.freeze ? c.in : ramp ? c.in + sourceOffset(c, local0) : c.in + (skip - lead) * sp
        const srcFps = ('fps' in m && m.fps) || fps
        const footage = c.freeze ? 3 / srcFps : ramp ? sourceOffset(c, local0 + (we - ws)) - sourceOffset(c, local0) + 1 / srcFps : (we - ws) * sp + 1 / srcFps
        seekAt = Math.max(0, at - 1 / srcFps + 0.0005)
        const st = c.freeze ? undefined : opts.stable?.get(c.id)
        // A file with see-through parts (a WebM title or caption overlay) is read with the decoder
        // that keeps them. ffmpeg's usual one reads such a file as a solid picture on black, which
        // then covered everything under the clip in the export while the preview showed it right.
        const dec = opts.alpha?.get(c.mediaId)
        const reader = dec ? ['-c:v', dec] : []
        if (st) {
          // A stabilized clip: the very stretch of the file its camera path was worked out on is read
          // (the same seek, so the same frames in the same order), steadied with that path, and then
          // cut down to the frames the clip needs, timed exactly as if only those had been read.
          const skipTo = seekAt - st.from
          // (reading stops where the clip's last frame is: the frames after it were only looked at for the path)
          args.push('-ss', st.ss, '-t', n(Math.min(Number(st.t), skipTo + footage + 0.5)), ...reader, '-i', m.path)
          steady = `${st.filter},trim=start=${skipTo.toFixed(6)}:end=${(skipTo + footage).toFixed(6)},setpts=PTS-${skipTo.toFixed(6)}/TB,`
        } else args.push('-ss', seekAt.toFixed(6), '-t', n(footage), ...reader, '-i', m.path)
      }
      // its mask, if it has one: the picture the editor drew, as one more input
      const mk = textFiles[`mask:${c.id}`]
      const mkList = textLists[`mask:${c.id}`] // a mask that moves: a run of pictures
      if (mkList) args.push('-f', 'concat', '-safe', '0', '-i', mkList)
      else if (mk) args.push('-i', mk)
      // how the source's frames become the export's frames
      let frames = `fps=${fps}`
      if (!isDrawn(c) && m.kind !== 'image') {
        // freeze: the first picture, held. Faster / slower: stretch the clip's clock, then take for each export
        // frame the source frame that is showing at that moment (the same choice the preview makes).
        if (c.freeze) frames = `fps=${fps},trim=end_frame=1,tpad=stop_mode=clone:stop_duration=${n(we - ws + 1)}`
        else if (hasSpeedRamp(c)) {
          // The speed changes along the clip: every frame of the file is given the moment it shows
          // at (the same curve the preview follows, written out for ffmpeg), then the export takes
          // for each of its frames the one showing, as at any other speed.
          // Each frame's own place in the file is its time since the reading started plus where that
          // was (not "the first frame is the cut point": the cut may fall in the middle of a frame).
          // A frame shows from the moment the clip reaches its start, the rule the preview follows
          // (which looks half a millisecond into the frame, so the same margin is used here).
          const local0 = skip - lead
          const when = localAtOffsetExpr(c, `(T+(${(seekAt - c.in - 0.0005).toFixed(6)}))`)!
          // (if the file runs out before the clip does, its last picture stays, as in the preview)
          const short = 'duration' in m && m.duration ? local0 + (we - ws) - localAtOffset(c, m.duration - c.in) : 0
          // (trim: a frame of the file that began just before the clip's first moment is given a time
          // below zero and would become a frame of its own, putting every later one a frame late)
          frames = `setpts='(${when}-(${local0.toFixed(6)})-0.0001)/TB',fps=${fps}:round=up,trim=start=0${short > 0 ? `,tpad=stop_mode=clone:stop_duration=${n(short + 2 / fps)}` : ''}`
        } else if (sp !== 1) frames = `setpts=(PTS-STARTPTS)/${sp.toFixed(6)}-0.002/TB,fps=${fps}:round=up`
      }
      const v = `v${vi}`
      // opacity and fades change how see-through the picture is (same maths as the preview)
      let alpha = ''
      const tr = isDrawn(c) ? undefined : c.transform
      const opacity = Math.max(0, Math.min(1, tr?.opacity ?? 1))
      // keyframes on a video / picture clip (an animated title arrives already drawn frame by frame)
      const animated = !isDrawn(c) && hasPictureKeys(c) && !!m.width && !!m.height && !!opts.workDir
      if (animated && c.keys!.opacity?.length) {
        // opacity that changes: a value for every frame, sent to the filter as the frames go by
        const lines: string[] = []
        for (let j = 0; j < f1 - f0; j++) {
          const local = (win.k1 + j) / fps
          const value = Math.max(0, Math.min(1, valueAt(c.keys!.opacity, local, opacity)))
          lines.push(`${Math.max(0, (win.k1 + j - 0.5) / fps).toFixed(6)} colorchannelmixer@k${vi} aa ${value.toFixed(4)};`)
        }
        const name = `opacity_${vi}.txt`
        fs.writeFileSync(path.join(opts.workDir!, name), lines.join('\n') + '\n', 'utf8')
        alpha += `,sendcmd=f=${name},colorchannelmixer@k${vi}=aa=1`
      } else if (opacity < 1) alpha += `,colorchannelmixer=aa=${opacity.toFixed(4)}`
      if (b?.inLen && !b.inKind) alpha += `,fade=t=in:st=0:d=${n(b.inLen)}:alpha=1`
      else if (b?.inLen) alpha += '' // joined to the clip before it further down (xfade)
      else if (c.fadeIn && c.fadeIn > 0) alpha += `,fade=t=in:st=0:d=${n(c.fadeIn)}:alpha=1`
      if (!b?.outLen && c.fadeOut && c.fadeOut > 0) alpha += `,fade=t=out:st=${n(lead + c.duration - c.fadeOut)}:d=${n(c.fadeOut)}:alpha=1`
      const o = `o${vi}`
      // shown on export frames f0 .. f1-1. Timed from half a frame before the first to half a frame
      // after the last, so rounding can never drop or add a frame at a cut. (ffmpeg's frame counter
      // "n" is not reliable inside overlay, so this uses the time.)
      const when = `enable='between(t,${((f0 - 0.5) / fps).toFixed(6)},${((f1 - 0.5) / fps).toFixed(6)})'`
      // clock 1: frames since the clip started showing (the fades are timed on it); clock 2: the export's own frames
      const k1 = win.k1
      // every path below: the picture in its own shape and colours (head), then put on the clip's
      // own frame clock with its opacity and fades (mid), then whatever places it (end)
      const midT = `setsar=1,${frames},setpts=N+${k1}` // (on the clip's frame clock)
      const mid = `${midT}${alpha}` // (... with its opacity and fades)
      let place = '' // where the piece goes on the frame: the options of the overlay that lays it there
      // sharpen and blur, on the clip's own picture before it is sized (planar RGB for those two filters)
      // (then its LUT, if it has one: before the colour controls, which are in "look")
      // packed: a sequence used inside this one. Its file has two pictures: the colours (already
      // weighted by how solid they are, which is what resizing wants) and how solid each point is.
      // holes: a picture that may have see-through parts of its own (such a sequence, a PNG): its
      // sharpen / blur and LUTs keep them.
      const packed = !isDrawn(c) && !!(m as { matte?: boolean }).matte
      const holes = packed || (!isDrawn(c) && (m.kind === 'image' || !!opts.alpha?.has(c.mediaId)))
      const pre = (!isDrawn(c) && !isNeutralFx(c.fx) ? `,format=${holes ? 'gbrap' : 'gbrp'}${fxFfmpeg(c.fx, ('height' in m && m.height) || H, '', holes)}` : '') + (isDrawn(c) ? '' : lutOf(c, '', holes))
      const look = `${gradeFfmpeg(c.color)}${colorFilters(c.color)}`
      // head: the picture in its own shape and colours. tail: everything that happens to it after that.
      // A mask goes between the two.
      // A mask is multiplied in between mid and end: there the picture still has its own shape, and
      // its frames are numbered on the clip's clock, which is what a moving mask is timed by.
      // (head is given the clip's own-picture effects and its colour, so it can be made with and without them)
      const fxMask = !!mk && !isDrawn(c) && limitsEffects(c.mask)
      const lay = (headIn: (pre: string, look: string) => string, end: string, out: string, flips = ''): void => {
        let from = `[${input}:v]`
        let headOf = headIn
        if (packed) {
          // the two pictures of the file are put together again. The colours stay weighted through the
          // cutting and sizing (so no dark line grows along the edges of the solid parts), and are made
          // plain again just before the colour controls. Sharpen / blur and LUTs want plain colours too.
          graph.push(`[${input}:v:1]format=gray[nm${vi}]`, `[${input}:v:0]format=gbrap[nc${vi}]`, `[nc${vi}][nm${vi}]alphamerge[nv${vi}]`)
          from = `[nv${vi}]`
          headOf = (p, l) => headIn(p ? `,format=gbrap,unpremultiply=inplace=1${p},premultiply=inplace=1` : '', `,format=gbrap,unpremultiply=inplace=1,format=rgba${l}`)
        }
        const head = `${from}${steady}${headOf(pre, look)}`
        // (no mask; or a mask that limits the effects and finds none to limit)
        if (!mk || (fxMask && !pre && !look)) return void graph.push(`${head},${mid},${end}[${out}]`)
        if (fxMask) {
          // The mask limits the EFFECTS: the whole picture shows, and its sharpen / blur, LUTs and
          // colour apply only inside the mask. The picture is made twice, untouched and changed;
          // the changed one is cut to the mask and laid over the untouched one; opacity and fades
          // come after, on the two together (as the preview does).
          graph.push(`${from}${steady}${midT},split[ea${vi}][eb${vi}]`)
          graph.push(`[ea${vi}]${headOf('', '')}[ec${vi}]`)
          graph.push(`[eb${vi}]${headOf(pre, look)}[ed${vi}]`)
          graph.push(...maskMul(`ed${vi}`, input + 1, `ee${vi}`, vi, fps, flips, mkList ? { first: k1 } : null))
          graph.push(`[ec${vi}][ee${vi}]overlay=format=rgb:shortest=1,format=rgba${alpha}[ef${vi}]`)
          graph.push(`[ef${vi}]${end}[${out}]`)
          return
        }
        graph.push(`${head},${mid}[mk0${vi}]`)
        graph.push(...maskMul(`mk0${vi}`, input + 1, `mk1${vi}`, vi, fps, flips, mkList ? { first: k1 } : null))
        graph.push(`[mk1${vi}]${end}[${out}]`)
      }
      // (a sequence used inside this one also goes this way when it moves or changes size over time:
      // see `weighted` below)
      const turned = !isDrawn(c) && !!m.width && !!m.height && (!!tr?.rotation || !!tr?.flipH || !!tr?.flipV || !!c.keys?.rotation?.length || (packed && animated))
      if (turned) {
        // Turned or mirrored (still or animated). The used part of the picture is cut out, mirrored,
        // sized, and laid on a see-through square big enough to turn in, with the picture's centre
        // in the middle of the square. The square is turned, then laid on the frame so that its
        // middle sits where the picture's centre belongs. The same maths as the preview.
        const base = { ...NEUTRAL_TRANSFORM, ...(tr || {}) }
        const one = placement(W, H, m.width!, m.height!, { ...base, x: 0.5, y: 0.5, scale: 1 })
        const cw = Math.max(2, Math.round(one.sw))
        const ch = Math.max(2, Math.round(one.sh))
        // where the piece's left / top edge sits from the centre at size 1 (mirrored when flipped)
        const ox = base.flipH ? -(one.dx - W / 2 + one.dw) : one.dx - W / 2
        const oy = base.flipV ? -(one.dy - H / 2 + one.dh) : one.dy - H / 2
        const keys = (animated && c.keys) || {}
        const num = (x: number) => (Math.round(x * 1e6) / 1e6).toString()
        const off = `(t-${num((f0 - k1) / fps)})`
        const size = (T: string) => (keys.scale?.length ? `max(0.01,${exprFor(keys.scale, T)})` : num(base.scale))
        const xAt = keys.x?.length ? exprFor(keys.x, off) : num(base.x)
        const yAt = keys.y?.length ? exprFor(keys.y, off) : num(base.y)
        const flips = `${base.flipH ? ',hflip' : ''}${base.flipV ? ',vflip' : ''}`
        const sized = keys.scale?.length
          ? `scale=w='max(1,round(${num(one.dw)}*${size('t')}))':h='max(1,round(${num(one.dh)}*${size('t')}))':eval=frame`
          : `scale=${Math.max(1, Math.round(one.dw * base.scale))}:${Math.max(1, Math.round(one.dh * base.scale))}`
        const head = (pre: string, look: string) => `crop=${cw}:${ch}:${Math.round(one.sx)}:${Math.round(one.sy)}${flips}${pre},format=rgba${look}`
        const tail = sized
        // A sequence used inside this one may have see-through parts with sharp edges. Sizing and
        // turning mix neighbouring points, and must do it on colours weighted by how solid they
        // are (as the browser does), or a dark line grows along those edges. So its colours are
        // weighted before it is sized, stay so on the square and through the turning, and are
        // made plain again after it (the square never changes size, which that step needs).
        const weighted = packed
        const rotates = !!base.rotation || !!keys.rotation?.length || weighted
        if (!rotates) {
          lay(head, `${tail},setpts=PTS+${f0 - k1}`, v, flips)
          place = `x='round((${xAt})*${W}+(${num(ox)})*${size(off)})':y='round((${yAt})*${H}+(${num(oy)})*${size(off)})':eval=frame:`
        } else {
          const biggest = keys.scale?.length ? Math.max(0.01, ...keys.scale.map((k) => k.v)) : base.scale
          const far = Math.max(Math.hypot(ox, oy), Math.hypot(ox + one.dw, oy), Math.hypot(ox, oy + one.dh), Math.hypot(ox + one.dw, oy + one.dh)) * biggest
          const S = Math.ceil(far + 2) * 2 // the square: its half reaches the farthest corner
          const angle = keys.rotation?.length ? exprFor(keys.rotation, 't') : num(base.rotation || 0)
          graph.push(`color=c=black@0:s=${S}x${S}:r=${fps}:d=${n((f1 - f0 + 2) / fps)},format=rgba,setpts=N+${k1}[cv${vi}]`)
          lay(head, weighted ? `format=gbrap,premultiply=inplace=1,${tail}` : tail, `pv${vi}`, flips)
          graph.push(
            `[cv${vi}][pv${vi}]overlay=x='round(${S / 2}+(${num(ox)})*${size('t')})':y='round(${S / 2}+(${num(oy)})*${size('t')})':eval=frame:${weighted ? 'alpha=premultiplied:' : ''}format=rgb:shortest=1,format=rgba,` +
              `rotate=a='(${angle})*PI/180':c=black@0${weighted ? ',format=gbrap,unpremultiply=inplace=1,format=rgba' : ''},setpts=PTS+${f0 - k1}[${v}]`
          )
          place = `x='round((${xAt})*${W}-${S / 2})':y='round((${yAt})*${H}-${S / 2})':eval=frame:`
        }
      } else if (animated) {
        // moved / resized over time: the same curves the preview follows, written out for ffmpeg.
        // "t" is the clip's own clock in the first part and the export's clock in the overlay.
        const base = { ...NEUTRAL_TRANSFORM, ...(tr || {}) }
        const one = placement(W, H, m.width!, m.height!, { ...base, x: 0.5, y: 0.5, scale: 1 }) // at size 1, centred
        const cw = Math.max(2, Math.round(one.sw))
        const ch = Math.max(2, Math.round(one.sh))
        const cx = one.dx - W / 2 // where its left / top edge sits from the centre, per unit of size
        const cy = one.dy - H / 2
        const keys = c.keys!
        const num = (x: number) => (Math.round(x * 1e6) / 1e6).toString()
        const off = `(t-${num((f0 - k1) / fps)})`
        const size = (T: string) => (keys.scale?.length ? `max(0.01,${exprFor(keys.scale, T)})` : num(base.scale))
        const xAt = keys.x?.length ? exprFor(keys.x, off) : num(base.x)
        const yAt = keys.y?.length ? exprFor(keys.y, off) : num(base.y)
        lay(
          (pre, look) => `crop=${cw}:${ch}:${Math.round(one.sx)}:${Math.round(one.sy)}${pre},format=rgba${look}`,
          // (the resize comes last: its picture changes size from frame to frame, which the filters before it
          // would not cope with, and the compositing after it does)
          `scale=w='max(1,round(${num(one.dw)}*${size('t')}))':h='max(1,round(${num(one.dh)}*${size('t')}))':eval=frame,setpts=PTS+${f0 - k1}`,
          v
        )
        place = `x='round((${xAt})*${W}+(${num(cx)})*${size(off)})':y='round((${yAt})*${H}+(${num(cy)})*${size(off)})':eval=frame:`
      } else if (isPlainPlacement(tr) || !m.width || !m.height) {
        lay(
          (pre, look) => `${pre ? pre.slice(1) + ',' : ''}scale=${W}:${H}:force_original_aspect_ratio=decrease,format=rgba${look}`,
          `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black@0,setpts=PTS+${f0 - k1}`,
          v
        )
        place = ``
      } else {
        // moved, resized or cropped: cut the used part out of the picture, size it, and lay it where it belongs
        const pl = placement(W, H, m.width, m.height, tr)
        const cw = Math.max(2, Math.round(pl.sw))
        const ch = Math.max(2, Math.round(pl.sh))
        const dw = Math.max(1, Math.round(pl.dw))
        const dh = Math.max(1, Math.round(pl.dh))
        lay((pre, look) => `crop=${cw}:${ch}:${Math.round(pl.sx)}:${Math.round(pl.sy)}${pre},scale=${dw}:${dh},format=rgba${look}`, `setpts=PTS+${f0 - k1}`, v)
        place = `x=${Math.round(pl.dx)}:y=${Math.round(pl.dy)}:`
      }
      // A clip in a transition other than a plain dissolve is not laid on the picture by itself: it
      // becomes a see-through sheet the size of the frame, and the sheets of the clips joined by
      // such transitions are run together (xfade), then laid on the picture as one.
      const joined = !!(b?.inKind && chain.length && chain[chain.length - 1].id === b.inWith)
      // (a clip joined to its neighbour by such a transition is laid normally, as in the preview)
      const mode = b?.inKind || b?.outWith ? null : blendOf(c)
      if (chain.length && !joined) flush()
      const nextOne = clips[clips.indexOf(c) + 1]
      const nb = nextOne && blends.get(nextOne.id)
      const joinsNext = !!(nb?.inKind && nb.inWith === c.id && !nextOne.off)
      if (joined || joinsNext) {
        graph.push(`color=c=black@0:s=${W}x${H}:r=${fps}:d=${n((f1 - f0) / fps)},format=rgba,setpts=N+${f0}[lc${vi}]`)
        graph.push(`[lc${vi}][${v}]overlay=${place}format=rgb:eof_action=pass,format=gbrap,setpts=PTS-STARTPTS,setsar=1[ly${vi}]`)
        chain.push({
          id: c.id,
          label: `ly${vi}`,
          f0,
          f1,
          when,
          // the transition that brings this clip in: its first and last export frame, and its name
          ts: joined ? Math.round((b!.inFrom! - R0) * fps) : 0,
          te: joined ? Math.round((b!.inFrom! + b!.inLen! - R0) * fps) : 0,
          name: joined ? xfadeName(b!.inKind!) : ''
        })
      } else if (mode) {
        // A blend mode. The clip becomes a sheet the size of the frame; the stretch of the picture it
        // covers is taken out, mixed with the sheet by the mode's formula, and laid back as far as
        // the clip is solid. ("Add" follows the browser: the clip's light is simply added.)
        const add = mode.id === 'add'
        const mix = mode.ffmpeg ? `blend=all_mode=${mode.ffmpeg}` : softLightLut()
        const cut = `trim=start_frame=${f0}:end_frame=${f1}`
        graph.push(`color=c=black${add && !see ? '' : '@0'}:s=${W}x${H}:r=${fps}:d=${n((f1 - f0 + 1) / fps)},format=rgba,setpts=N+${f0}[bs${vi}]`)
        graph.push(`[bs${vi}][${v}]overlay=${place}format=rgb:eof_action=pass,setsar=1[bt${vi}]`)
        if (!see) {
          graph.push(`[${last}]split[bk${vi}][bw${vi}]`)
          graph.push(`[bw${vi}]${cut},format=gbrp[bx${vi}]`)
          if (add) graph.push(`[bt${vi}]format=gbrp[bu${vi}]`, `[bx${vi}][bu${vi}]${mix}[bl${vi}]`)
          else
            graph.push(
              `[bt${vi}]split[bu${vi}][bv${vi}]`,
              `[bu${vi}]format=gbrp[bu2${vi}]`,
              `[bv${vi}]alphaextract[ba${vi}]`,
              `[bx${vi}][bu2${vi}]${mix},format=rgba[bm${vi}]`,
              `[bm${vi}][ba${vi}]alphamerge[bl${vi}]`
            )
          graph.push(`[bk${vi}][bl${vi}]overlay=eof_action=pass:${when}[${o}]`)
        } else if (add) {
          // In a see-through picture, "Add" follows the browser too: the light of the two is added,
          // each weighted by how solid it is, and so is how solid they are. The result takes the
          // place of what was there (which is made see-through for those frames first).
          graph.push(
            `[${last}]split=3[bk${vi}][bw${vi}][bz${vi}]`,
            `[bw${vi}]${cut},format=gbrap,premultiply=inplace=1,format=gbrp[bx${vi}]`,
            `[bz${vi}]${cut},alphaextract[by${vi}]`,
            `[bt${vi}]split[bu${vi}][bv${vi}]`,
            `[bu${vi}]format=gbrap,premultiply=inplace=1,format=gbrp[bu2${vi}]`,
            `[bv${vi}]alphaextract[ba${vi}]`,
            `[bx${vi}][bu2${vi}]${mix},format=gbrap[bq${vi}]`,
            `[by${vi}][ba${vi}]blend=all_mode=addition[bn${vi}]`,
            `[bq${vi}][bn${vi}]alphamerge,unpremultiply=inplace=1,format=rgba[bl${vi}]`,
            `[bk${vi}]lutyuv=a=0:${when}[bk2${vi}]`,
            `[bk2${vi}][bl${vi}]overlay=eof_action=pass:${when}[${o}]`
          )
        } else {
          // In a see-through picture the mode only works where there is something under the clip:
          // the mixed colours are used as far as what is under is solid, the clip's own colours
          // elsewhere (the browser's rule).
          graph.push(
            `[${last}]split=3[bk${vi}][bw${vi}][bz${vi}]`,
            `[bw${vi}]${cut},format=gbrp[bx${vi}]`,
            `[bz${vi}]${cut},alphaextract[by${vi}]`,
            `[bt${vi}]split=3[bu${vi}][bv${vi}][bn${vi}]`,
            `[bu${vi}]format=gbrp[bu2${vi}]`,
            `[bv${vi}]alphaextract[ba${vi}]`,
            `[bn${vi}]format=rgb24[bn2${vi}]`,
            `[bx${vi}][bu2${vi}]${mix},format=rgba[bq${vi}]`,
            `[bq${vi}][by${vi}]alphamerge[bq2${vi}]`,
            `[bn2${vi}][bq2${vi}]overlay=format=rgb:shortest=1,format=rgba[bm${vi}]`,
            `[bm${vi}][ba${vi}]alphamerge[bl${vi}]`,
            `[bk${vi}][bl${vi}]overlay=eof_action=pass:${when}[${o}]`
          )
        }
        last = o
      } else {
        graph.push(`[${last}][${v}]overlay=${place}eof_action=pass:${when}[${o}]`)
        last = o
      }
      vi++
      input += mk ? 2 : 1
    }
    if (chain.length) flush()
  }
  if (opts.captionList) {
    // captions: one stream of transparent strips, each held for its number of frames, laid over everything
    args.push('-f', 'concat', '-safe', '0', '-i', opts.captionList)
    graph.push(`[${input}:v]fps=${fps},format=rgba[cap]`)
    graph.push(`[${last}][cap]overlay=0:${Math.round(opts.captionTop || 0)}:eof_action=pass[capout]`)
    last = 'capout'
    input++
  }
  // the kind of file asked for: another size (scaled; and when the shape differs: bars, a crop, or
  // a blurred copy behind), another frame rate. Done last, on the finished picture.
  const out = opts.output
  const outFps = out?.fps && Math.abs(out.fps - fps) > 1e-3 ? out.fps : fps
  if (out && out.resize) {
    const w = out.width
    const h = out.height
    if (!out.reshape) graph.push(`[${last}]scale=${w}:${h}:flags=lanczos,setsar=1[sized]`)
    else if (out.fit === 'fill') graph.push(`[${last}]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1[sized]`)
    else if (out.fit === 'blur') {
      // the blurred copy is made small (a quarter of the size) and enlarged: far quicker, and it is a blur anyway
      const bw = Math.max(2, Math.round(w / 8) * 2)
      const bh = Math.max(2, Math.round(h / 8) * 2)
      graph.push(`[${last}]split[bg0][fg0]`)
      graph.push(`[bg0]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=${Math.max(3, Math.round(Math.min(bw, bh) / 14))},eq=brightness=-0.08,scale=${w}:${h}:flags=bilinear[bg1]`)
      graph.push(`[fg0]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos[fg1]`)
      graph.push(`[bg1][fg1]overlay=(W-w)/2:(H-h)/2,setsar=1[sized]`)
    } else graph.push(`[${last}]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[sized]`)
    last = 'sized'
  }
  if (outFps !== fps) {
    graph.push(`[${last}]fps=${outFps}[paced]`)
    last = 'paced'
  }
  if (see) {
    // The see-through picture becomes two ordinary ones, written side by side as two video streams
    // of the file: how solid each point is (white = solid), and the colours laid on black, which
    // weights them by how solid they are. The export that uses this file puts them together again.
    graph.push(`[${last}]split[sc][sa]`)
    graph.push(`[sa]alphaextract,format=yuv420p[mout]`)
    graph.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(D)}[sb]`)
    graph.push(`[sb][sc]overlay=shortest=1[flat]`)
    last = 'flat'
  }
  const pix = out?.format === 'prores' ? 'yuv422p10le' : 'yuv420p'
  graph.push(`[${last}]format=${pix}[vout]`)

  // the sound: every audio clip at its place, mixed (and, when asked, brought to a loudness)
  input = addAudioMix(project, media, R0, R1, args, graph, input, '1:a', opts.gainDb || opts.limit ? 'amixed' : 'aout', opts.clean)
  if (opts.gainDb || opts.limit) {
    // one even gain for the whole mix, and a ceiling just under full scale so nothing clips
    const gain = opts.gainDb ? `volume=${opts.gainDb.toFixed(2)}dB` : ''
    const limit = opts.limit ? 'alimiter=limit=0.891:level=false:attack=5:release=60,aresample=48000' : ''
    graph.push(`[amixed]${[gain, limit].filter(Boolean).join(',')}[aout]`)
  }

  const graphFile = path.join(os.tmpdir(), `vedit-graph-${Date.now()}.txt`)
  fs.writeFileSync(graphFile, graph.join(';\n'), 'utf8')
  // test copies keep the last command, for looking into export problems
  if (process.env.VEDIT_TEST) fs.writeFileSync(path.join(os.tmpdir(), 'vedit-last-export.txt'), args.join('\n') + '\n\n' + graph.join(';\n'), 'utf8')
  args.push('-filter_complex_script', graphFile, '-map', '[vout]', ...(see ? ['-map', '[mout]'] : []), '-map', '[aout]')
  const crf = out?.crf ?? opts.crf
  const sound = ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', n(D), opts.outputPath]
  if (opts.card && !see && out?.format !== 'prores') {
    // the graphics card makes the picture (main/encoders.ts found one that works here, and chose its settings)
    args.push(...opts.card.args, ...(out?.format === 'hevc' ? ['-tag:v', 'hvc1'] : []), '-pix_fmt', opts.card.pix, '-r', String(outFps))
    args.push(...sound)
  } else if (out?.format === 'prores') {
    // near-lossless, for archiving or handing on: ProRes 422 HQ with uncompressed sound
    args.push('-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0', '-pix_fmt', pix, '-r', String(outFps))
    args.push('-c:a', 'pcm_s16le', '-t', n(D), opts.outputPath)
  } else if (out?.format === 'hevc') {
    // H.265 looks the same as H.264 at a quality number about 5 higher, in about half the size
    args.push('-c:v', 'libx265', '-preset', 'medium', '-crf', String(crf + 5), '-tag:v', 'hvc1', '-pix_fmt', pix, '-r', String(outFps), '-x265-params', 'log-level=error')
    args.push(...sound)
  } else {
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', pix, '-r', String(outFps))
    args.push(...sound)
  }
  return { args, graphFile, duration: D }
}

// A sound-only export (WAV or MP3): the same mix as a video export, without any of the picture.
function buildSoundArgs(project: Project, opts: ExportOptions & { gainDb?: number; limit?: boolean; clean?: Map<string, string> }): { args: string[]; graphFile: string; duration: number } {
  let D = projectDuration(project)
  if (D <= 0) throw new Error('The timeline is empty.')
  let R0 = 0
  let R1 = D
  if (opts.range) {
    if (!(opts.range.end > opts.range.start)) throw new Error('The Out point must be after the In point.')
    R0 = opts.range.start
    R1 = opts.range.end
    D = R1 - R0
  }
  const media = new Map(project.media.map((m) => [m.id, m]))
  const audio = audibleTracks(project.tracks)
  const missing = project.clips.filter((c) => audio.has(c.trackId) && c.start < R1 && c.start + c.duration > R0 && !fs.existsSync(media.get(c.mediaId)?.path || '')).map((c) => media.get(c.mediaId)?.name)
  if (missing.length) throw new Error(`Media is offline: ${[...new Set(missing)].join(', ')}. Relink it first.`)
  const args: string[] = ['-y', '-hide_banner', '-nostats', '-progress', 'pipe:1', '-f', 'lavfi', '-t', n(D), '-i', 'anullsrc=r=48000:cl=stereo']
  const graph: string[] = []
  const shaped = opts.gainDb || opts.limit
  addAudioMix(project, media, R0, R1, args, graph, 1, '0:a', shaped ? 'amixed' : 'aout', opts.clean)
  if (shaped) {
    const gain = opts.gainDb ? `volume=${opts.gainDb.toFixed(2)}dB` : ''
    const limit = opts.limit ? 'alimiter=limit=0.891:level=false:attack=5:release=60,aresample=48000' : ''
    graph.push(`[amixed]${[gain, limit].filter(Boolean).join(',')}[aout]`)
  }
  const graphFile = path.join(os.tmpdir(), `vedit-graph-${Date.now()}.txt`)
  fs.writeFileSync(graphFile, graph.join(';\n'), 'utf8')
  args.push('-filter_complex_script', graphFile, '-map', '[aout]')
  if (opts.output?.format === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', '320k')
  else args.push('-c:a', 'pcm_s16le')
  args.push('-t', n(D), opts.outputPath)
  return { args, graphFile, duration: D }
}

let current: ChildProcess | null = null

export async function runExport(
  project: Project,
  opts: ExportOptions,
  onProgress: (fraction: number) => void,
  onNote?: (text: string) => void // (a line for the window while the export waits for something)
): Promise<{ outputPath: string; loudness?: { before: number | null; gain: number; limited: boolean }; encoder?: EncodedBy }> {
  // An export never lands on a file the project uses: that would destroy the original footage.
  const spot = path.resolve(opts.outputPath).toLowerCase()
  const own = project.media.find((m) => !m.sequenceId && m.path && path.resolve(m.path).toLowerCase() === spot)
  if (own) throw new Error(`"${own.name}" is one of this project's own files. Choose another name or folder for the export, so the original is not overwritten.`)
  // clips that play backwards: each becomes an ordinary clip of its backwards copy (made first, if it is not there yet)
  stopAsked = false
  project = await (await import('./reverse')).reversedProject(project, opts.range, { video: !(opts.output && !opts.output.video), note: onNote, halt: () => stopAsked })
  // the folder to export into may not exist yet (an "Exports" folder next to the project, say)
  fs.mkdirSync(path.dirname(opts.outputPath), { recursive: true })
  // write the text pictures the editor drew to temporary files for ffmpeg
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vedit-text-'))
  const textFiles: Record<string, string> = {}
  const textLists: Record<string, string> = {}
  for (const [id, picture] of Object.entries(opts.textImages || {})) {
    const safe = id.replace(/[^A-Za-z0-9_-]/g, '_')
    if (typeof picture === 'string') {
      const m = /^data:image\/png;base64,(.+)$/.exec(picture)
      if (!m) continue
      textFiles[id] = path.join(tmpDir, `${safe}.png`)
      fs.writeFileSync(textFiles[id], Buffer.from(m[1], 'base64'))
      continue
    }
    // an animated title: its pictures, and a list that says how many frames each one shows for
    const names = picture.images.map((dataUrl, i) => {
      const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl)
      const name = `${safe}_${i}.png`
      if (m) fs.writeFileSync(path.join(tmpDir, name), Buffer.from(m[1], 'base64'))
      return name
    })
    if (!names.length || !picture.items.length) continue
    const fps = project.settings.fps
    const lines = ['ffconcat version 1.0']
    // Each picture is read at the sequence's own frame rate. Without that line ffmpeg reads pictures
    // at 25 a second and rounds every start time to a 25th: on some frames (every sixth, at 30 a
    // second) the picture then came one frame early or late.
    const rate = `option framerate ${fps}`
    for (const item of picture.items) lines.push(`file '${names[item.image]}'`, rate, `duration ${(item.frames / fps).toFixed(6)}`)
    lines.push(`file '${names[picture.items[picture.items.length - 1].image]}'`, rate) // the list format needs the last picture named twice
    textLists[id] = path.join(tmpDir, `${safe}.txt`)
    fs.writeFileSync(textLists[id], lines.join('\n') + '\n', 'utf8')
    textFiles[id] = path.join(tmpDir, names[0])
  }
  let captionList: string | undefined
  const layer = opts.captionLayer
  if (layer && layer.items.length) {
    const fps = project.settings.fps
    const save = (name: string, dataUrl: string) => {
      const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl)
      if (m) fs.writeFileSync(path.join(tmpDir, name), Buffer.from(m[1], 'base64'))
      return name
    }
    save('cap_blank.png', layer.blank)
    const lines = ['ffconcat version 1.0']
    let lastName = 'cap_blank.png'
    layer.items.forEach((item, i) => {
      lastName = item.png ? save(`cap_${i}.png`, item.png) : 'cap_blank.png'
      lines.push(`file '${lastName}'`, `option framerate ${fps}`, `duration ${(item.frames / fps).toFixed(6)}`)
    })
    lines.push(`file '${lastName}'`, `option framerate ${fps}`) // the list format needs the last picture named twice
    captionList = path.join(tmpDir, 'captions.txt')
    fs.writeFileSync(captionList, lines.join('\n') + '\n', 'utf8')
  }
  const cleanup = () => fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  // A loudness to reach: measure the mix first (sound only, quick), then one even gain brings it
  // there, with a ceiling so a louder mix cannot clip. Nothing is squashed unless it has to be.
  let gainDb = 0
  let limit = false
  let loud: { before: number | null; gain: number; limited: boolean } | undefined
  if (typeof opts.loudness === 'number' && isFinite(opts.loudness)) {
    try {
      const { measureMix } = await import('./loudness')
      const m = await measureMix(project, opts.range)
      if (m.lufs !== null) {
        gainDb = Math.max(-30, Math.min(30, opts.loudness - m.lufs))
        if (Math.abs(gainDb) < 0.05) gainDb = 0
        limit = m.peak !== null && m.peak + gainDb > -1
      }
      loud = { before: m.lufs, gain: gainDb, limited: limit }
    } catch (e) {
      cleanup()
      throw e
    }
  }
  let built: ReturnType<typeof buildExportArgs>
  let card: Card | null = null // the graphics card that makes the video file, when one does
  let make!: (c: Card | null) => ReturnType<typeof buildExportArgs>
  const isVideo = !(opts.output && !opts.output.video)
  try {
    // clips with noise reduction: their cleaned sound is made first, if it is not there yet
    const { cleanFiles } = await import('./clean')
    const clean = await cleanFiles(project, opts.range)
    // clips with a LUT: each table is written into the render's folder (a LUT that is not on this computer stops the export)
    const video = !(opts.output && !opts.output.video)
    const luts = video ? await (await import('./luts')).lutFilesFor(project, tmpDir, opts.range) : undefined
    // stabilized clips: each one's camera path goes into the render's folder (worked out first, if it is not there yet)
    const stable = video ? await (await import('./stabilize')).stableFiles(project, tmpDir, opts.range) : undefined
    // video files with see-through parts: which decoder keeps them (see where a clip's file is read)
    const alpha = new Map<string, string>()
    if (video) {
      const { mediaWeight } = await import('./proxy')
      const used = new Set(project.clips.map((c) => c.mediaId))
      for (const m of project.media) {
        if (m.kind !== 'video' || m.sequenceId || !m.path || !used.has(m.id)) continue
        const w = await mediaWeight(m.path)
        if (w.seeThrough) alpha.set(m.id, w.seeThrough)
      }
    }
    // The graphics card, when the owner wants it and one works on this computer for this kind of
    // file. Never for ProRes, and never for a sequence rendered for use inside another (it has a
    // see-through channel, and its quality must not depend on the computer).
    const out = opts.output
    const codec = !video || out?.seeThrough || opts.encoder === 'cpu' ? null : out?.format === 'hevc' ? 'hevc' : !out || out.format === 'mp4' ? 'h264' : null
    if (codec) card = (await findCards())[codec]
    make = (c) => buildExportArgs(project, { ...opts, textFiles, textLists, captionList, captionTop: layer?.top, workDir: tmpDir, gainDb, limit, clean, luts, stable, alpha, card: c ? { args: cardArgs(c, out?.crf ?? opts.crf), pix: cardPix(c) } : undefined })
    built = !video ? buildSoundArgs(project, { ...opts, gainDb, limit, clean }) : make(card)
  } catch (e) {
    cleanup()
    throw e
  }
  const run = ({ args, graphFile, duration }: ReturnType<typeof buildExportArgs>) =>
    new Promise<void>((resolve, reject) => {
    // (Stop was pressed while the export was still getting ready: nothing is started)
    if (stopAsked) {
      fs.promises.unlink(graphFile).catch(() => {})
      reject(new Error('Export canceled.'))
      return
    }
    // run in the render's own folder: the small per-frame files it reads are named from there
    const proc = spawn(FFMPEG, args, { windowsHide: true, cwd: tmpDir })
    current = proc
    let errTail = ''
    proc.stdout.on('data', (buf: Buffer) => {
      const m = /out_time_(?:us|ms)=(\d+)/g
      let match: RegExpExecArray | null
      let last: number | null = null
      const s = buf.toString()
      while ((match = m.exec(s))) last = Number(match[1])
      if (last !== null) onProgress(Math.min(1, last / 1e6 / duration))
    })
    proc.stderr.on('data', (buf: Buffer) => {
      errTail = (errTail + buf.toString()).slice(-4000)
    })
    proc.on('close', (code) => {
      current = null
      fs.promises.unlink(graphFile).catch(() => {})
      if (code === 0) resolve()
      else reject(new Error(code === null || stopAsked ? 'Export canceled.' : `ffmpeg failed (${code}):\n${errTail}`))
    })
    })
  let by: EncodedBy | undefined = card ? { used: 'gpu', name: card.name } : isVideo ? { used: 'cpu' } : undefined
  try {
    if (card) onNote?.(`Exporting with the graphics card (${card.name})…`)
    try {
      await run(built)
    } catch (e) {
      const why = String((e as Error)?.message || e)
      if (!card || stopAsked || /Export canceled/.test(why)) throw e
      // The graphics card gave up (a driver that fails, a picture larger than the card takes,
      // another program using all of its encoders): the same export again on the processor.
      const said = why.split('\n').map((l) => l.trim()).filter((l) => l && !/^ffmpeg failed/.test(l))
      by = { used: 'cpu', name: card.name, fellBack: (said.find((l) => /\b(nvenc|amf|qsv|encoder|Error|error)\b/.test(l)) || said[said.length - 1] || 'no reason given').slice(0, 300) }
      onNote?.(`The graphics card (${card.name}) could not finish this export. Making it again with the processor…`)
      onProgress(0)
      await run(make(null))
    }
  } finally {
    cleanup()
  }
  return { outputPath: opts.outputPath, ...(loud ? { loudness: loud } : {}), ...(by ? { encoder: by } : {}) }
}

let stopAsked = false // Stop was pressed during this export
export function cancelExport(): void {
  stopAsked = true
  current?.kill()
  // (an export that is still waiting for a backwards copy: that work is given up too)
  import('./reverse').then((r) => r.giveUpForExport()).catch(() => {})
}
