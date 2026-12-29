// The timeline as a file other editors can open: "Final Cut Pro 7 XML" (xmeml). Premiere Pro
// (File > Import) and DaVinci Resolve (File > Import > Timeline) both read it; it is the usual
// way a cut travels between editing programs. It carries the CUT, not the look: which piece of
// which file sits where, on which track, how fast, how loud, where in the frame. The footage is
// not copied: the file points at the same media files this project uses.
//
// What goes along and what does not is decided HERE and reported in words (`report.left`), so
// the owner is told before they find out in the other program. Nothing is silently dropped.
//
// The layout follows what Premiere itself writes (the most-read flavour of this format; it was
// checked against real Premiere exports, see AGENTS.md):
//   - a clip's <start>/<end> and its <in>/<out>/<duration> are all frames at the SEQUENCE's rate,
//     also for a file of another rate. <in>/<out> count from the start of the file.
//   - a clip with another speed has a "Time Remap" filter, and its <in>/<out>/<duration> count
//     the clip AS IT PLAYS (file time divided by the speed). The filter's four keyframes say
//     which moment of the file each of those is; Premiere reads the speed from them.
//   - next to a transition a clip's edge is -1 ("set by the transition") and its in / out reach
//     over the footage the transition uses
//   - a keyframe's <when> is on the same axis as <in>/<out>
//   - a file with two sound channels takes two tracks (one a channel), marked as one stereo
//     track; a link's <clipindex> counts transitions too
//   - a picture's place is written as a part of ITS OWN size, from the middle of the frame
//     (Premiere's reading), and its size as a percent of its own pixels
import { propAt } from './keys'
import { clipBlends, sizeFacts } from './motion'
import { clipSpeed, hasSpeedRamp, isOn, projectDuration, sourceOffset, type Clip, type KeyProp, type MediaItem, type Project, type Track } from './project'
import { fileIn } from './reverse'

export interface TimelineXmlOptions {
  // media id -> how many sound channels the file has (missing = 2). One channel takes one track.
  channels?: Record<string, number>
}
export interface TimelineXmlReport {
  name: string
  clips: number // clips of the timeline that are in the file
  videoTracks: number
  audioTracks: number
  markers: number
  files: number // media files it points at
  dissolves: number
  kept: string[] // what goes along, in words
  left: string[] // what does not, in words, with how many
}

const TICKS = 254016000000 // Premiere's own clock: this many "ticks" a second
const STILL_TOTAL = 1080000 // a still has no length of its own: Premiere writes this many frames, and starts in the middle
const STILL_IN = 90000
const MAX_LEVEL = 3.98109 // +12 dB, the most this format's volume goes to

const esc = (s: string): string =>
  String(s)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// 29.97 is written as "30, NTSC"; 23.976 as "24, NTSC"; a whole rate as itself.
export function xmlRate(fps: number): { timebase: number; ntsc: boolean } {
  const timebase = Math.max(1, Math.round(fps))
  const ntsc = Math.abs(fps - timebase) > 0.005 && Math.abs(fps - timebase / 1.001) < 0.01
  return { timebase, ntsc }
}
const rateXml = (fps: number): string => {
  const r = xmlRate(fps)
  return `<rate><timebase>${r.timebase}</timebase><ntsc>${r.ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`
}

// C:\Users\me\My clip.mp4 -> file://localhost/C%3a/Users/me/My%20clip.mp4 (as Premiere writes it);
// \\server\share\clip.mp4 -> file://server/share/clip.mp4
// AN "&" STAYS AN "&" (in the file it then reads &amp;, like any "&" in XML). Premiere Pro 2026
// writes it so itself ("talk%2030%20&amp;%20more.mp4" in its own export), and a file whose "&"
// was written as %26 it did NOT find: the other four files of a test timeline came in, that one
// had to be pointed at by hand (tried 2026-12-11).
export function pathUrl(file: string): string {
  const p = String(file).replace(/\\/g, '/')
  const part = (s: string) =>
    encodeURIComponent(s)
      .replace(/%26/g, '&')
      .replace(/[!'()*]/g, (ch) => '%' + ch.charCodeAt(0).toString(16))
  if (p.startsWith('//')) {
    const [host, ...rest] = p.slice(2).split('/')
    return `file://${host}/${rest.map(part).join('/')}`
  }
  const drive = /^([A-Za-z]):\/(.*)$/.exec(p)
  if (drive) return `file://localhost/${drive[1]}%3a/${drive[2].split('/').map(part).join('/')}`
  return `file://localhost/${p.replace(/^\/+/, '').split('/').map(part).join('/')}`
}

const num = (v: number, places = 4): string => String(Number(v.toFixed(places)))
const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`

interface Item {
  id: string // clipitem-N
  clip: Clip
  media: MediaItem
  kind: 'video' | 'audio'
  track: number // 1-based among the tracks of its kind IN THE FILE
  index: number // 1-based place in that track, transitions counted
  channel: number // sound: which channel of the file (1 or 2); picture: 0
  start: number
  end: number
  startCut?: number // a dissolve brings it in: frames of it shown before its start
  endCut?: number // a dissolve takes it out: frames after its end
}
interface XTrack {
  kind: 'video' | 'audio'
  track: Track
  attrs: string
  row: number
  items: Item[]
  transitions: { start: number; end: number; align: string; cut: number }[]
}

export function timelineXml(p: Project, o: TimelineXmlOptions = {}): { xml: string; report: TimelineXmlReport } {
  const fps = p.settings.fps
  const W = p.settings.width
  const H = p.settings.height
  const F = (t: number) => Math.round(t * fps)
  const media = new Map(p.media.map((m) => [m.id, m]))
  // A clip that plays backwards goes along playing FORWARDS over the same stretch of its file (the report says so):
  // here its `in` counts in the file's mirror, the other program wants the moment of the file itself.
  const backwards = p.clips.filter((c) => c.reverse && isOn(c) && media.has(c.mediaId)).length
  if (backwards)
    p = {
      ...p,
      clips: p.clips.map((c) => {
        const m = media.get(c.mediaId)
        if (!c.reverse || !m) return c
        const { reverse: _r, ...rest } = c
        return { ...rest, in: fileIn(c, m) }
      })
    }
  const name = p.sequence?.name && (p.sequences?.length || 0) > 0 ? `${p.name} - ${p.sequence.name}` : p.name
  const channelsOf = (m: MediaItem) => Math.max(1, Math.min(2, Math.round(o.channels?.[m.id] ?? 2)))
  const fileFps = (m: MediaItem) => (m.kind === 'video' && m.fps && m.fps > 0 ? m.fps : fps)
  const blends = clipBlends(p)

  // ---- which clips go along ----
  const left = { titles: 0, shapes: 0, scenes: 0, adjust: 0, nested: 0, freezes: 0, missing: 0 }
  const drop = (k: keyof typeof left): null => {
    left[k]++
    return null
  }
  const usable = (c: Clip): MediaItem | null => {
    if (c.kind === 'text') return drop('titles')
    if (c.kind === 'shape') return drop('shapes')
    if (c.kind === 'scene') return drop('scenes')
    if (c.kind === 'adjust') return drop('adjust')
    const m = media.get(c.mediaId)
    if (!m) return drop('missing')
    if (m.sequenceId) return drop('nested')
    if (c.freeze) return drop('freezes')
    return m
  }

  // one even speed for the clip: its own, or for a clip whose speed changes, the one that uses
  // the same piece of the file in the same time
  const speedOf = (c: Clip) => (hasSpeedRamp(c) ? sourceOffset(c, c.duration) / c.duration : clipSpeed(c)) || 1
  // Where a clip sits and which piece of its file it is, in frames of the sequence, counted in
  // the clip as it plays. lead / tail: frames more at each end (what a dissolve uses).
  const span = (c: Clip, m: MediaItem, lead = 0, tail = 0) => {
    const s = speedOf(c)
    const start = F(c.start) - lead
    const end = F(c.start + c.duration) + tail
    if (m.kind === 'image') return { start, end, in: STILL_IN - lead, out: STILL_IN - lead + (end - start), total: STILL_TOTAL }
    const total = m.duration > 0 ? Math.round((m.duration * fps) / s) : 0
    let a = Math.max(0, Math.round((c.in * fps) / s) - lead)
    let b = a + (end - start)
    if (total && b > total) {
      a = Math.max(0, a - (b - total))
      b = total
    }
    return { start, end, in: a, out: b, total: total || b }
  }

  // ---- tracks ----
  const tracks: XTrack[] = []
  const itemsOf = new Map<string, Item[]>() // clip id -> its items (one, or two for stereo sound)
  let nextId = 1
  let clipCount = 0
  let dissolves = 0
  let videoN = 0
  let audioN = 0
  for (const t of p.tracks) {
    const list = p.clips.filter((c) => c.trackId === t.id).sort((a, b) => a.start - b.start)
    const got = list.map((c) => ({ c, m: usable(c) })).filter((x): x is { c: Clip; m: MediaItem } => !!x.m)
    clipCount += got.length
    const rows = t.kind === 'audio' && got.some((x) => channelsOf(x.m) === 2) ? 2 : 1
    for (let row = 0; row < rows; row++) {
      const n = t.kind === 'video' ? ++videoN : ++audioN
      const xt: XTrack = {
        kind: t.kind,
        track: t,
        row,
        attrs: t.kind === 'audio' ? ` PannerIsInverted="true" PannerName="Balance" currentExplodedTrackIndex="${row}" totalExplodedTrackCount="${rows}" premiereTrackType="Stereo"` : '',
        items: [],
        transitions: []
      }
      for (const { c, m } of got) {
        if (t.kind === 'audio' && row === 1 && channelsOf(m) < 2) continue // a one-channel file sits on the first of the two rows only
        const b = blends.get(c.id)
        const item: Item = { id: `clipitem-${nextId++}`, clip: c, media: m, kind: t.kind, track: n, index: 0, channel: t.kind === 'audio' ? row + 1 : 0, start: F(c.start), end: F(c.start + c.duration) }
        // a dissolve is written only when the clip it comes from is in this row of the file too
        const from = xt.items[xt.items.length - 1]
        if (b?.inLen && from && from.end === item.start && blends.get(from.clip.id)?.outLen) {
          const t0 = F(b.inFrom!)
          const t1 = F(b.inFrom! + b.inLen)
          if (t1 - t0 >= 2) {
            xt.transitions.push({ start: t0, end: t1, cut: item.start, align: t0 === item.start ? 'start' : t1 === item.start ? 'end' : 'center' })
            item.startCut = item.start - t0
            from.endCut = t1 - item.start // the clip it takes out plays on past its end by what the dissolve covers after the cut
            if (row === 0) dissolves++
          }
        }
        item.index = xt.items.length + xt.transitions.length + 1
        xt.items.push(item)
        if (!itemsOf.has(c.id)) itemsOf.set(c.id, [])
        itemsOf.get(c.id)!.push(item)
      }
      tracks.push(xt)
    }
  }

  // ---- files ----
  const fileIds = new Map<string, string>()
  const written = new Set<string>()
  const idOf = (m: MediaItem) => {
    if (!fileIds.has(m.id)) fileIds.set(m.id, `file-${fileIds.size + 1}`)
    return fileIds.get(m.id)!
  }
  const fileXml = (m: MediaItem, pad: string): string => {
    const id = idOf(m)
    if (written.has(m.id)) return `${pad}<file id="${id}"/>\n`
    written.add(m.id)
    const r = fileFps(m)
    const lines = [`<file id="${id}">`, `\t<name>${esc(m.name)}</name>`, `\t<pathurl>${esc(pathUrl(m.path))}</pathurl>`, `\t${rateXml(r)}`]
    if (m.kind !== 'image' && m.duration > 0) lines.push(`\t<duration>${Math.round(m.duration * r)}</duration>`)
    lines.push(`\t<timecode>${rateXml(r)}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>`)
    lines.push('\t<media>')
    if (m.kind !== 'audio')
      lines.push(
        `\t\t<video><samplecharacteristics>${rateXml(r)}<width>${m.width || W}</width><height>${m.height || H}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></video>`
      )
    if (m.kind === 'audio' || (m.kind === 'video' && m.hasAudio)) lines.push(`\t\t<audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>${channelsOf(m)}</channelcount></audio>`)
    lines.push('\t</media>', '</file>')
    return lines.map((l) => pad + l + '\n').join('')
  }

  // ---- what changes over a clip's length: the moments to pin, as frames from the clip's start ----
  // For the given properties: every keyframe, three steps in between where a move is eased (the
  // other program draws straight lines between keyframes), the frame before a "hold" lets go,
  // and the corners of a fade. Empty = nothing changes, a plain value will do.
  const moments = (c: Clip, props: KeyProp[], fadeIn: number, fadeOut: number): number[] => {
    const len = F(c.start + c.duration) - F(c.start)
    const at = new Set<number>()
    for (const prop of props) {
      const keys = (c.keys?.[prop] || []).slice().sort((a, b) => a.t - b.t)
      const eased = keys.some((k) => k.ease && k.ease !== 'linear')
      keys.forEach((k, i) => {
        const f = Math.round(k.t * fps)
        at.add(f)
        const next = keys[i + 1]
        if (!next || !eased) return
        const g = Math.round(next.t * fps)
        if (k.ease === 'hold' || next.ease === 'hold') at.add(g - 1)
        if (g - f >= 4) for (const u of [0.25, 0.5, 0.75]) at.add(Math.round(f + (g - f) * u))
      })
    }
    if (fadeIn > 0) at.add(0).add(Math.round(fadeIn * fps))
    if (fadeOut > 0) at.add(len).add(len - Math.round(fadeOut * fps))
    if (!at.size) return []
    at.add(0).add(len)
    return [...at].filter((f) => f >= 0 && f <= len).sort((a, b) => a - b)
  }

  // ---- what a clip carries besides its place ----
  const counts = { ramps: 0, cropped: 0, mirrored: 0, color: 0, fx: 0, masks: 0, blends: 0, stabilized: 0, denoised: 0, sides: 0, kinds: 0 }
  const seen = new Set<string>()
  const filtersOf = (it: Item, sp: ReturnType<typeof span>, pad: string): string => {
    const c = it.clip
    const first = !seen.has(c.id)
    seen.add(c.id)
    const out: string[] = []
    const open = (label: string, id: string, category: string, kind: string) =>
      out.push('<filter>', '\t<effect>', `\t\t<name>${label}</name><effectid>${id}</effectid><effectcategory>${category}</effectcategory><effecttype>${category}</effecttype><mediatype>${kind}</mediatype>`)
    const close = () => out.push('\t</effect>', '</filter>')
    // a setting: one value, or a run of keyframes. `when` = frames from the clip's start; in the file they sit on the axis of <in>/<out>
    const whenOf = (f: number) => sp.in + (it.start - sp.start) + f
    const param = (id: string, label: string, min: number | null, max: number | null, at: number[], value: (f: number) => string) => {
      const range = min === null ? '' : `<valuemin>${min}</valuemin><valuemax>${max}</valuemax>`
      if (!at.length) return void out.push(`\t\t<parameter authoringApp="PremierePro"><parameterid>${id}</parameterid><name>${label}</name>${range}<value>${value(0)}</value></parameter>`)
      out.push(`\t\t<parameter authoringApp="PremierePro"><parameterid>${id}</parameterid><name>${label}</name>${range}<value>${value(at[0])}</value>`)
      for (const f of at) out.push(`\t\t\t<keyframe><when>${whenOf(f)}</when><value>${value(f)}</value></keyframe>`)
      out.push('\t\t</parameter>')
    }
    const T = (f: number) => c.start + f / fps // the timeline time of a frame of the clip
    const len = it.end - it.start
    // the clip's own fades (a dissolve written as a transition takes a fade's place on that side)
    const fadeIn = !it.startCut && c.fadeIn && c.fadeIn > 0 ? Math.min(c.fadeIn, c.duration) : 0
    const fadeOut = !it.endCut && c.fadeOut && c.fadeOut > 0 ? Math.min(c.fadeOut, c.duration) : 0
    const fade = (f: number) => (fadeIn ? Math.min(1, f / (fadeIn * fps)) : 1) * (fadeOut ? Math.min(1, (len - f) / (fadeOut * fps)) : 1)

    const s = speedOf(c)
    if (Math.abs(s - 1) > 0.0005) {
      // the four keyframes: the start of the file, the clip's in, its out, the end of the file (as it plays -> in the file)
      const all = Math.max(sp.total, sp.out)
      const kf = (when: number, mark: string) => `\t\t\t<keyframe><when>${when}</when><value>${num(when * s)}</value><speedvirtualkf>TRUE</speedvirtualkf><${mark}>TRUE</${mark}></keyframe>`
      open('Time Remap', 'timeremap', 'motion', it.kind)
      out.push(
        '\t\t<parameter authoringApp="PremierePro"><parameterid>variablespeed</parameterid><name>variablespeed</name><valuemin>0</valuemin><valuemax>1</valuemax><value>0</value></parameter>',
        `\t\t<parameter authoringApp="PremierePro"><parameterid>speed</parameterid><name>speed</name><valuemin>-100000</valuemin><valuemax>100000</valuemax><value>${num(s * 100)}</value></parameter>`,
        '\t\t<parameter authoringApp="PremierePro"><parameterid>reverse</parameterid><name>reverse</name><value>FALSE</value></parameter>',
        '\t\t<parameter authoringApp="PremierePro"><parameterid>frameblending</parameterid><name>frameblending</name><value>FALSE</value></parameter>',
        `\t\t<parameter authoringApp="PremierePro"><parameterid>graphdict</parameterid><name>graphdict</name><valuemin>0</valuemin><valuemax>${num(all * s)}</valuemax><value>0</value>`,
        kf(0, 'speedkfstart'),
        kf(sp.in, 'speedkfin'),
        kf(sp.out, 'speedkfout'),
        kf(all, 'speedkfend'),
        '\t\t\t<interpolation><name>FCPCurve</name></interpolation>',
        '\t\t</parameter>'
      )
      close()
    }
    if (it.kind === 'video') {
      const sw = it.media.width || W
      const sh = it.media.height || H
      const fit = sizeFacts(W, H, sw, sh, 1).fit
      const scale = (f: number) => fit * propAt(c, 'scale', T(f)) * 100
      const cx = (f: number) => ((propAt(c, 'x', T(f)) - 0.5) * W) / sw
      const cy = (f: number) => ((propAt(c, 'y', T(f)) - 0.5) * H) / sh
      const turn = (f: number) => propAt(c, 'rotation', T(f))
      const sized = moments(c, ['scale'], 0, 0)
      const placed = moments(c, ['x', 'y'], 0, 0)
      const turned = moments(c, ['rotation'], 0, 0)
      const any = (at: number[], fn: (f: number) => number, rest: number, eps: number) => (at.length ? at : [0]).some((f) => Math.abs(fn(f) - rest) > eps)
      const hasScale = any(sized, scale, 100, 0.05)
      const hasPlace = any(placed, cx, 0, 0.0002) || any(placed, cy, 0, 0.0002)
      const hasTurn = any(turned, turn, 0, 0.01)
      if (hasScale || hasPlace || hasTurn) {
        open('Basic Motion', 'basic', 'motion', 'video')
        param('scale', 'Scale', 0, 1000, sized, (f) => num(scale(f), 3))
        param('rotation', 'Rotation', -8640, 8640, turned, (f) => num(turn(f), 3))
        param('center', 'Center', null, null, placed, (f) => `<horiz>${num(cx(f), 6)}</horiz><vert>${num(cy(f), 6)}</vert>`)
        close()
      }
      const seeThrough = moments(c, ['opacity'], fadeIn, fadeOut)
      const opacity = (f: number) => Math.max(0, Math.min(1, propAt(c, 'opacity', T(f)) * fade(f))) * 100
      if (any(seeThrough, opacity, 100, 0.05)) {
        open('Opacity', 'opacity', 'motion', 'video')
        param('opacity', 'opacity', 0, 100, seeThrough, (f) => num(opacity(f), 2))
        close()
      }
    } else {
      const loud = moments(c, ['volume'], fadeIn, fadeOut)
      const level = (f: number) => Math.max(0, Math.min(MAX_LEVEL, propAt(c, 'volume', T(f)) * fade(f)))
      if ((loud.length ? loud : [0]).some((f) => Math.abs(level(f) - 1) > 0.0005)) {
        open('Audio Levels', 'audiolevels', 'audiolevels', 'audio')
        param('level', 'Level', 0, MAX_LEVEL, loud, (f) => num(level(f), 5))
        close()
      }
    }
    if (first) {
      const tf = c.transform
      if (hasSpeedRamp(c)) counts.ramps++
      if (tf && (tf.cropL || tf.cropT || tf.cropR || tf.cropB)) counts.cropped++
      if (tf && (tf.flipH || tf.flipV)) counts.mirrored++
      if (c.color) counts.color++
      if (c.fx && (c.fx.blur || c.fx.sharpen)) counts.fx++
      if (c.mask) counts.masks++
      if (c.blend) counts.blends++
      if (c.stabilize) counts.stabilized++
      if (c.denoise) counts.denoised++
      if (c.channels) counts.sides++
      if (it.startCut && c.transition && it.kind === 'video') counts.kinds++
    }
    return out.map((l) => pad + l + '\n').join('')
  }

  // every clip that belongs with this one: the picture, and each channel of its sound
  const linksOf = (it: Item, pad: string): string => {
    const c = it.clip
    const group: Item[] = []
    for (const other of p.clips) if (other.id === c.id || (c.linkId && other.linkId === c.linkId)) group.push(...(itemsOf.get(other.id) || []))
    if (group.length < 2) return ''
    group.sort((a, b) => (a.kind === b.kind ? a.track - b.track : a.kind === 'video' ? -1 : 1))
    return group
      .map(
        (g) =>
          `${pad}<link><linkclipref>${g.id}</linkclipref><mediatype>${g.kind}</mediatype><trackindex>${g.track}</trackindex><clipindex>${g.index}</clipindex>${g.kind === 'audio' ? '<groupindex>1</groupindex>' : ''}</link>\n`
      )
      .join('')
  }

  const itemXml = (it: Item, pad: string): string => {
    const c = it.clip
    const m = it.media
    const s = span(c, m, it.startCut || 0, it.endCut || 0)
    let x = `${pad}<clipitem id="${it.id}"${it.kind === 'audio' ? ` premiereChannelType="${channelsOf(m) === 2 ? 'stereo' : 'mono'}"` : ''}>\n`
    x += `${pad}\t<masterclipid>${idOf(m).replace('file-', 'masterclip-')}</masterclipid>\n`
    x += `${pad}\t<name>${esc(c.name || m.name)}</name>\n`
    x += `${pad}\t<enabled>${isOn(c) ? 'TRUE' : 'FALSE'}</enabled>\n`
    x += `${pad}\t<duration>${s.total}</duration>\n`
    x += `${pad}\t${rateXml(fps)}\n`
    x += `${pad}\t<start>${it.startCut ? -1 : it.start}</start>\n`
    x += `${pad}\t<end>${it.endCut ? -1 : it.end}</end>\n`
    x += `${pad}\t<in>${s.in}</in>\n`
    x += `${pad}\t<out>${s.out}</out>\n`
    if (m.kind === 'image') x += `${pad}\t<alphatype>straight</alphatype>\n`
    x += fileXml(m, pad + '\t')
    if (it.kind === 'audio') x += `${pad}\t<sourcetrack><mediatype>audio</mediatype><trackindex>${it.channel}</trackindex></sourcetrack>\n`
    x += filtersOf(it, s, pad + '\t')
    x += linksOf(it, pad + '\t')
    x += `${pad}</clipitem>\n`
    return x
  }

  const transitionXml = (tr: XTrack['transitions'][number], kind: 'video' | 'audio', pad: string): string => {
    const effect =
      kind === 'video'
        ? '<effect><name>Cross Dissolve</name><effectid>Cross Dissolve</effectid><effectcategory>Dissolve</effectcategory><effecttype>transition</effecttype><mediatype>video</mediatype><wipecode>0</wipecode><wipeaccuracy>100</wipeaccuracy><startratio>0</startratio><endratio>1</endratio><reverse>FALSE</reverse></effect>'
        : '<effect><name>Cross Fade (+3dB)</name><effectid>KGAudioTransCrossFade3dB</effectid><effecttype>transition</effecttype><mediatype>audio</mediatype><wipecode>0</wipecode><wipeaccuracy>100</wipeaccuracy><startratio>0</startratio><endratio>1</endratio><reverse>FALSE</reverse></effect>'
    const cut = Math.round(((tr.cut - tr.start) / fps) * TICKS)
    return `${pad}<transitionitem>\n${pad}\t<start>${tr.start}</start>\n${pad}\t<end>${tr.end}</end>\n${pad}\t<alignment>${tr.align}</alignment>\n${pad}\t<cutPointTicks>${cut}</cutPointTicks>\n${pad}\t${rateXml(fps)}\n${pad}\t${effect}\n${pad}</transitionitem>\n`
  }

  const trackXml = (xt: XTrack, pad: string): string => {
    let x = `${pad}<track${xt.attrs}>\n`
    for (const it of xt.items) {
      const tr = it.startCut !== undefined ? xt.transitions.find((t) => t.cut === it.start) : undefined
      if (tr) x += transitionXml(tr, xt.kind, pad + '\t')
      x += itemXml(it, pad + '\t')
    }
    x += `${pad}\t<enabled>${xt.kind === 'video' ? (xt.track.hidden ? 'FALSE' : 'TRUE') : xt.track.muted ? 'FALSE' : 'TRUE'}</enabled>\n`
    x += `${pad}\t<locked>${xt.track.locked ? 'TRUE' : 'FALSE'}</locked>\n`
    if (xt.kind === 'audio') x += `${pad}\t<outputchannelindex>${xt.row + 1}</outputchannelindex>\n`
    x += `${pad}</track>\n`
    return x
  }

  // ---- the file ----
  const total = Math.max(1, F(projectDuration(p)))
  const markers = (p.markers || []).slice().sort((a, b) => a.time - b.time)
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4">\n'
  xml += '\t<sequence id="sequence-1">\n'
  xml += `\t\t<name>${esc(name)}</name>\n`
  xml += `\t\t<duration>${total}</duration>\n`
  xml += `\t\t${rateXml(fps)}\n`
  xml += `\t\t<in>${p.inPoint != null ? F(p.inPoint) : -1}</in>\n`
  xml += `\t\t<out>${p.outPoint != null ? F(p.outPoint) : -1}</out>\n`
  xml += '\t\t<media>\n'
  xml += '\t\t\t<video>\n'
  xml += `\t\t\t\t<format><samplecharacteristics>${rateXml(fps)}<width>${W}</width><height>${H}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>\n`
  for (const xt of tracks) if (xt.kind === 'video') xml += trackXml(xt, '\t\t\t\t')
  xml += '\t\t\t</video>\n'
  xml += '\t\t\t<audio>\n'
  xml += '\t\t\t\t<numOutputChannels>2</numOutputChannels>\n'
  xml += '\t\t\t\t<format><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics></format>\n'
  xml += '\t\t\t\t<outputs><group><index>1</index><numchannels>1</numchannels><downmix>0</downmix><channel><index>1</index></channel></group><group><index>2</index><numchannels>1</numchannels><downmix>0</downmix><channel><index>2</index></channel></group></outputs>\n'
  for (const xt of tracks) if (xt.kind === 'audio') xml += trackXml(xt, '\t\t\t\t')
  xml += '\t\t\t</audio>\n'
  xml += '\t\t</media>\n'
  xml += `\t\t<timecode>${rateXml(fps)}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>\n`
  for (const mk of markers)
    xml += `\t\t<marker><comment>${esc(mk.note || '')}</comment><name>${esc(mk.name || '')}</name><in>${F(mk.time)}</in><out>${mk.end != null && mk.end > mk.time ? F(mk.end) : -1}</out></marker>\n`
  xml += '\t</sequence>\n</xmeml>\n'

  // ---- the report, in words ----
  const kept = [
    'every cut: which piece of which file sits where, on which track',
    'clips that belong together stay linked',
    'speed (one even speed per clip)',
    'how loud each clip is, with its fades and its changes over time',
    'where a picture sits: its place, size, turn and how see-through it is, with their changes over time'
  ]
  if (dissolves) kept.push('cross dissolves')
  if (markers.length) kept.push('markers, with their names and notes')
  const out: string[] = []
  // each line is a whole sentence, for one and for several ("#" = how many)
  const say = (n: number, one: string, many: string) => n && out.push(n === 1 ? one : many.replace('#', String(n)))
  say(left.titles, '1 title is not in the file. Make it again there.', '# titles are not in the file. Make them again there.')
  say(left.shapes, '1 shape is not in the file.', '# shapes are not in the file.')
  say(left.scenes, '1 3D shot is not in the file. Export it as a video first and use that.', '# 3D shots are not in the file. Export them as videos first and use those.')
  say(left.adjust, '1 adjustment layer is not in the file.', '# adjustment layers are not in the file.')
  say(
    left.nested,
    '1 sequence inside this one is left out (an empty stretch). Open that sequence and save its timeline too, or export it as a video and put that in.',
    '# sequences inside this one are left out (empty stretches). Open each and save its timeline too, or export them as videos and put those in.'
  )
  say(left.freezes, '1 freeze frame is left out (an empty stretch). Freeze the frame again there.', '# freeze frames are left out (empty stretches). Freeze the frames again there.')
  say(left.missing, '1 clip whose file is not in the project is left out.', '# clips whose files are not in the project are left out.')
  say(backwards, '1 clip plays backwards here. In the file it plays forwards, over the same stretch: reverse it again there.', '# clips play backwards here. In the file they play forwards, over the same stretches: reverse them again there.')
  say(
    counts.ramps,
    '1 clip whose speed changes over its length gets one even speed (the same piece of the file in the same time).',
    '# clips whose speed changes over their length get one even speed each (the same piece of the file in the same time).'
  )
  say(counts.cropped, '1 cropped picture comes in uncropped.', '# cropped pictures come in uncropped.')
  say(counts.mirrored, '1 mirrored picture comes in unmirrored.', '# mirrored pictures come in unmirrored.')
  say(counts.kinds, '1 wipe / push / zoom transition becomes a plain cross dissolve.', '# wipe / push / zoom transitions become plain cross dissolves.')
  say(counts.color, '1 clip with colour changes or a LUT comes in as shot.', '# clips with colour changes or LUTs come in as shot.')
  say(counts.fx, '1 clip comes in without its blur or sharpen.', '# clips come in without their blur or sharpen.')
  say(counts.masks, '1 clip with a mask comes in whole.', '# clips with masks come in whole.')
  say(counts.blends, '1 clip with a blend mode comes in normal.', '# clips with blend modes come in normal.')
  say(counts.stabilized, '1 stabilized clip comes in as shot.', '# stabilized clips come in as shot.')
  say(counts.denoised, '1 clip with noise reduction comes in as recorded.', '# clips with noise reduction come in as recorded.')
  say(counts.sides, '1 clip set to play one side from both speakers comes in as recorded.', '# clips set to play one side from both speakers come in as recorded.')
  const mixed = p.tracks.some((t) => t.kind === 'audio' && ((t.volume ?? 1) !== 1 || t.pan || t.eq || t.comp || t.solo)) || (p.settings.master ?? 1) !== 1
  if (mixed) out.push('The mixer (track volume, pan, EQ, compressor, master) does not go along.')
  if (Object.keys(p.transcripts || {}).length) out.push('Captions are not in this file. Save them as an .srt file (Captions tab) and import that there.')

  return {
    xml,
    report: {
      name,
      clips: clipCount,
      videoTracks: p.tracks.filter((t) => t.kind === 'video').length,
      audioTracks: p.tracks.filter((t) => t.kind === 'audio').length,
      markers: markers.length,
      files: fileIds.size,
      dissolves,
      kept,
      left: out
    }
  }
}

// one line a caller can say
export const timelineSummary = (r: TimelineXmlReport): string =>
  `${plural(r.clips, 'clip')} on ${plural(r.videoTracks + r.audioTracks, 'track')}${r.markers ? `, ${plural(r.markers, 'marker')}` : ''}${r.left.length ? `. ${plural(r.left.length, 'thing')} did not go along` : '. Everything on the timeline went along'}`
