// Playing a clip backwards: the copies (shared/reverse.ts has the idea).
//
// ffmpeg can only turn footage round by holding every frame of it in memory at once, which a
// clip of any length would not survive. So the stretch is read in short PIECES, the LAST piece
// of the file first: its frames are decoded, turned round and handed on as plain pictures; then
// the piece before it, and so on. ONE encoder takes them all, one after the other, and writes
// the copy. The memory used is that of one piece, the copy holds every frame of the stretch
// exactly once at an even pace, and nothing has to be joined afterwards.
//
// Which frame is which: frame k of the file is the one that shows from k / rate. A piece is read
// from half a frame BEFORE its first frame, and each frame is filed under the frame slot its time
// falls in (ffmpeg's "fps" filter, rounding down). A time that is a hair early or late therefore
// cannot put a frame in the wrong slot, drop one or double one. A slot the file has no frame for
// (the sound runs on after the picture) gets the nearest frame, as a player would hold it.
//
// Three kinds of copy, all in the app's own cache folder, never next to the footage:
//   view   for the preview: no larger than Full HD on its short side, 8 bits, easy to play
//   full   for an export: the file's own size and colour depth, at a quality the eye cannot tell
//          from the original (made when an export first needs it)
//   sound  the sound of the stretch, backwards (48 kHz WAV, the recording's own channels); the
//          preview and the export use the same one. A clip with noise reduction is reversed
//          from its CLEANED sound, so the one copy is both.
// The first frame (or sample) of a copy is the moment `to` of the file; the copy runs back to `from`.
import { ChildProcess, execFile, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { DenoiseLevel } from '../shared/audio'
import { audibleTracks } from '../shared/mixer'
import { clipBlends } from '../shared/motion'
import { clipEnd, ExportRange, MediaItem, Project } from '../shared/project'
import { canReverse, ReverseKind, reverseRange } from '../shared/reverse'
import { FFMPEG, FFPROBE } from './media'

const VERSION = 1
const SIDE = 1080 // the short side of the preview's copy at most
const PIECE_BYTES = 400 * 1024 ** 2 // the plain pictures of one piece take about this much memory at most
const MAX_BYTES = 12 * 1024 ** 3 // the cache is kept under this: what was used longest ago goes first
const cacheDir = () => path.join(app.getPath('userData'), 'cache', 'reverse')

export interface Reversed {
  path: string
  seconds: number // how long the copy is
}

function keyFor(file: string, from: number, to: number, kind: ReverseKind, denoise: string): string {
  const st = fs.statSync(file)
  return crypto.createHash('sha1').update(`${VERSION}|${file.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}|${from}|${to}|${kind}|${denoise}`).digest('hex').slice(0, 24)
}

// ---- what the file's picture is like ----
interface Facts {
  width: number // as it is shown (a file filmed upright counts upright)
  height: number
  pix: string
  bits: number
  num: number // frames a second, as a fraction
  den: number
  range: string
  prim: string
  trc: string
  space: string
  seeThrough: boolean
}
const factCache = new Map<string, Promise<Facts>>()
function facts(file: string): Promise<Facts> {
  const st = fs.statSync(file)
  const key = `${file}|${st.size}|${st.mtimeMs}`
  let p = factCache.get(key)
  if (!p) {
    p = new Promise<Facts>((resolve, reject) => {
      execFile(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_streams', file], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(new Error(`The file could not be read: ${String(err.message).split('\n')[0]}`))
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const v = (JSON.parse(stdout).streams || []).find((s: any) => s.codec_type === 'video' && !s.disposition?.attached_pic)
          if (!v) return reject(new Error('This file has no picture.'))
          const rate = (r: unknown): [number, number] | null => {
            const m = /^(\d+)\/(\d+)$/.exec(String(r || ''))
            return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? [Number(m[1]), Number(m[2])] : null
          }
          const [num, den] = rate(v.avg_frame_rate) || rate(v.r_frame_rate) || [30, 1]
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const rot = Number(v.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)
          let width = Number(v.width) || 0
          let height = Number(v.height) || 0
          if (Math.abs(rot) % 180 === 90) [width, height] = [height, width]
          if (!(width > 0 && height > 0)) return reject(new Error('This file has no picture.'))
          const pix = String(v.pix_fmt || 'yuv420p')
          const deep = /p(\d\d)(le|be)$/.exec(pix) || /^p0?(1\d)/.exec(pix)
          resolve({
            width,
            height,
            pix,
            bits: Number(v.bits_per_raw_sample) > 8 ? Number(v.bits_per_raw_sample) : deep ? Number(deep[1]) : 8,
            num,
            den,
            range: String(v.color_range || ''),
            prim: String(v.color_primaries || ''),
            trc: String(v.color_transfer || ''),
            space: String(v.color_space || ''),
            seeThrough: v.tags?.alpha_mode === '1' || v.tags?.ALPHA_MODE === '1'
          })
        } catch (e) {
          reject(e as Error)
        }
      })
    })
    p.catch(() => factCache.delete(key))
    factCache.set(key, p)
  }
  return p
}

// How the copy's pictures are stored: size, kind of picture, bytes for one of them.
function plan(f: Facts, kind: 'view' | 'full'): { W: number; H: number; pix: string; bytes: number; wide: boolean; scaled: boolean } {
  let W = f.width
  let H = f.height
  if (kind === 'view' && Math.min(W, H) > SIDE) {
    const k = SIDE / Math.min(W, H)
    W *= k
    H *= k
  }
  const even = (x: number) => Math.max(2, Math.round(x / 2) * 2)
  W = even(W)
  H = even(H)
  // (a file whose blacks and whites use the whole range keeps doing so: nothing is squeezed and stretched again)
  const wide = f.range === 'pc' || /^yuvj/.test(f.pix)
  const chroma = kind === 'view' ? '420' : /422/.test(f.pix) ? '422' : /444|gbr|rgb|bgr/.test(f.pix) ? '444' : '420'
  const deep = kind === 'full' && f.bits > 8
  const pix = deep ? `yuv${chroma}p10le` : `${wide ? 'yuvj' : 'yuv'}${chroma}p`
  const bytes = W * H * (chroma === '420' ? 1.5 : chroma === '422' ? 2 : 3) * (deep ? 2 : 1)
  return { W, H, pix, bytes, wide, scaled: W !== f.width || H !== f.height }
}
// colour labels ffmpeg knows by these names: the copy carries the file's own, so it is shown the same
const PRIM = new Set(['bt709', 'bt470m', 'bt470bg', 'smpte170m', 'smpte240m', 'film', 'bt2020', 'smpte431', 'smpte432'])
const TRC = new Set(['bt709', 'bt470m', 'bt470bg', 'smpte170m', 'smpte240m', 'linear', 'iec61966-2-1', 'iec61966-2-4', 'bt2020-10', 'bt2020-12', 'smpte2084', 'arib-std-b67'])
const SPACE = new Set(['bt709', 'fcc', 'bt470bg', 'smpte170m', 'smpte240m', 'bt2020nc', 'bt2020c'])

// ---- the work ----
const running = new Set<ChildProcess>()
const start = (args: string[]): ChildProcess => {
  const proc = spawn(FFMPEG, args, { windowsHide: true })
  running.add(proc)
  proc.on('close', () => running.delete(proc))
  return proc
}

async function makePicture(file: string, from: number, to: number, kind: 'view' | 'full', out: string, onProgress?: (fraction: number) => void): Promise<number> {
  const f = await facts(file)
  if (f.seeThrough) throw new Error('A video with see-through parts cannot be played backwards yet.')
  const F = f.num / f.den
  const k0 = Math.max(0, Math.round(from * F))
  const k1 = Math.round(to * F) // (not included)
  const total = k1 - k0
  if (total < 1) throw new Error('There is no footage in that stretch.')
  const { W, H, pix, bytes, wide, scaled } = plan(f, kind)
  const per = Math.max(4, Math.min(240, Math.floor(PIECE_BYTES / bytes)))
  const part = out.replace(/\.mp4$/, '.part.mp4')
  const labels = [`range=${wide ? 'pc' : 'tv'}`, ...(PRIM.has(f.prim) ? [`color_primaries=${f.prim}`] : []), ...(TRC.has(f.trc) ? [`color_trc=${f.trc}`] : []), ...(SPACE.has(f.space) ? [`colorspace=${f.space}`] : [])]
  const enc = start([
    '-y', '-hide_banner', '-nostats', '-v', 'error',
    '-f', 'rawvideo', '-pix_fmt', pix, '-s', `${W}x${H}`, '-framerate', `${f.num}/${f.den}`, '-i', 'pipe:0',
    '-vf', `setparams=${labels.join(':')}`,
    '-color_range', wide ? 'pc' : 'tv', ...(PRIM.has(f.prim) ? ['-color_primaries', f.prim] : []), ...(TRC.has(f.trc) ? ['-color_trc', f.trc] : []), ...(SPACE.has(f.space) ? ['-colorspace', f.space] : []),
    // (a key picture every 12 frames and no pictures that lean on later ones: quick to find any frame while scrubbing)
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', kind === 'view' ? '20' : '12', '-g', '12', '-bf', '0', '-pix_fmt', pix,
    '-an', '-movflags', '+faststart', '-f', 'mp4', part
  ])
  let encErr = ''
  enc.stderr?.on('data', (b: Buffer) => {
    encErr = (encErr + b.toString()).slice(-4000)
  })
  let encFailed: Error | null = null
  const encDone = new Promise<void>((resolve, reject) => {
    enc.on('error', reject)
    enc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`The backwards copy could not be written (ffmpeg ${code}):\n${encErr.slice(-400)}`))))
  })
  encDone.catch((e) => {
    encFailed = e as Error
  })
  enc.stdin?.on('error', () => {}) // (a pipe that broke is told by the encoder's own ending)
  const write = (b: Buffer) =>
    new Promise<void>((resolve) => {
      if (encFailed || !enc.stdin || enc.stdin.destroyed) return resolve()
      if (enc.stdin.write(b)) resolve()
      else enc.stdin.once('drain', resolve)
    })
  let reading: ChildProcess | null = null // the piece that is being read now
  let written = 0 // frames handed to the encoder
  let owed = 0 // frame slots at the start of the copy that the file had no frame for: they get the first frame that comes
  // one piece: frames `first` .. `first + n - 1` of the file, turned round, into the encoder
  const piece = (first: number, n: number) =>
    new Promise<void>((resolve, reject) => {
      const seek = Math.max(0, (first - 0.5) / F)
      const lead = seek - (first - 0.5) / F // 0, or half a frame at the very start of the file
      const chain = [
        ...(lead > 1e-9 ? [`setpts=PTS+${lead.toFixed(6)}/TB`] : []),
        `fps=fps=${f.num}/${f.den}:start_time=0:round=down`,
        `tpad=stop_mode=clone:stop_duration=${(n / F + 1).toFixed(3)}`,
        `trim=end_frame=${n}`,
        ...(scaled ? [`scale=${W}:${H}:flags=bilinear`] : []),
        `format=${pix}`,
        'reverse'
      ]
      const proc = start(['-hide_banner', '-nostats', '-v', 'error', '-ss', seek.toFixed(6), '-t', (n / F - lead).toFixed(6), '-i', file, '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', chain.join(','), '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', pix, 'pipe:1'])
      reading = proc
      let err = ''
      let got = 0
      let head: Buffer[] | null = owed > 0 ? [] : null
      let work: Promise<void> = Promise.resolve()
      proc.stdout?.on('data', (b: Buffer) => {
        got += b.length
        proc.stdout?.pause() // (the encoder sets the pace: nothing piles up in between)
        work = work
          .then(async () => {
            if (head) {
              head.push(b)
              if (got < bytes) return
              const all = Buffer.concat(head)
              head = null
              const one = all.subarray(0, bytes)
              for (; owed > 0; owed--) {
                await write(one)
                written++
              }
              await write(all)
            } else await write(b)
          })
          .then(() => void proc.stdout?.resume(), reject)
      })
      proc.stderr?.on('data', (b: Buffer) => {
        err = (err + b.toString()).slice(-4000)
      })
      proc.on('error', reject)
      proc.on('close', (code) => {
        work.then(() => {
          if (code !== 0) return reject(new Error(`The footage could not be read backwards (ffmpeg ${code}):\n${err.slice(-400)}`))
          const frames = Math.floor(got / bytes)
          if (!frames || head) owed += n // (nothing there: the picture had ended before this piece)
          else written += frames
          resolve()
        }, reject)
      })
    })
  try {
    for (let end = k1; end > k0; end -= per) {
      const first = Math.max(k0, end - per)
      await piece(first, end - first)
      if (encFailed) throw encFailed
      onProgress?.(Math.min(0.99, (k1 - first) / total))
    }
    enc.stdin?.end()
    await encDone
    if (!written) throw new Error('There is no picture in that stretch of the file.')
  } catch (e) {
    try {
      ;(reading as ChildProcess | null)?.kill()
      enc.kill()
    } catch {
      /* already gone */
    }
    await encDone.catch(() => {})
    await fs.promises.unlink(part).catch(() => {})
    throw e
  }
  await fs.promises.rename(part, out)
  return (written * f.den) / f.num
}

function makeSound(source: string, from: number, to: number, out: string, onProgress?: (fraction: number) => void): Promise<number> {
  const samples = Math.max(1, Math.round((to - from) * 48000))
  const part = out.replace(/\.wav$/, '.part.wav')
  return new Promise<number>((resolve, reject) => {
    // (the stretch, made exactly as long as it should be: silence where the recording had already ended; then turned round)
    const proc = start(['-y', '-hide_banner', '-nostats', '-v', 'error', '-progress', 'pipe:1', '-vn', '-ss', from.toFixed(6), '-t', (to - from + 0.5).toFixed(6), '-i', source, '-map', '0:a:0', '-af', `aresample=48000:first_pts=0,apad=whole_len=${samples},atrim=end_sample=${samples},areverse`, '-c:a', 'pcm_s16le', part])
    let err = ''
    proc.stdout?.on('data', (b: Buffer) => {
      const m = /out_time_(?:us|ms)=(\d+)/.exec(b.toString())
      if (m) onProgress?.(Math.min(0.99, Number(m[1]) / 1e6 / (to - from)))
    })
    proc.stderr?.on('data', (b: Buffer) => {
      err = (err + b.toString()).slice(-4000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code !== 0) {
        fs.promises.unlink(part).catch(() => {})
        return reject(new Error(`The sound could not be turned round (ffmpeg ${code}):\n${err.slice(-400)}`))
      }
      fs.promises.rename(part, out).then(() => resolve(samples / 48000), reject)
    })
  })
}

const inUse = new Set<string>() // copies given out since the editor started: the preview or an export may be reading them
async function prune(): Promise<void> {
  const names = (await fs.promises.readdir(cacheDir())).filter((n) => !n.includes('.part.'))
  const files = await Promise.all(names.map(async (n) => ({ file: path.join(cacheDir(), n), st: await fs.promises.stat(path.join(cacheDir(), n)) })))
  let total = files.reduce((s, f) => s + f.st.size, 0)
  for (const f of files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
    if (total <= MAX_BYTES) break
    if (inUse.has(f.file)) continue
    await fs.promises.unlink(f.file).catch(() => {})
    total -= f.st.size
  }
}

const jobs = new Map<string, Promise<Reversed>>()
let line: Promise<unknown> = Promise.resolve() // one piece of work at a time
let stopped = false
let activeKey = '' // the copy that is being made right now
const wanted = new Set<string>() // the copies an export is waiting for
const gaveUp = new Set<string>() // ... and those it stopped waiting for before their turn came
// Stop was pressed on an export: the copy it is waiting for is given up (it is made again when it is next asked for).
// A copy the preview asked for is left alone.
export function giveUpForExport(): void {
  for (const k of wanted) if (k !== activeKey) gaveUp.add(k) // (still waiting for its turn: it is not started)
  if (!activeKey || !wanted.has(activeKey)) return
  for (const p of [...running]) {
    try {
      p.kill()
    } catch {
      /* already gone */
    }
  }
}

// The backwards copy of a stretch of a file (moments of the FILE: from .. to). Made now if it is
// not there yet. denoise: a sound copy made from the cleaned sound of the file.
export function ensureReversed(file: string, from: number, to: number, kind: ReverseKind, denoise: DenoiseLevel | '' = '', onProgress?: (fraction: number) => void): Promise<Reversed> {
  if (kind !== 'view' && kind !== 'full' && kind !== 'sound') return Promise.reject(new Error('Unknown kind of copy.'))
  if (!(to - from > 0.02)) return Promise.reject(new Error('That stretch is too short.'))
  let key: string
  try {
    key = keyFor(file, from, to, kind, denoise)
  } catch {
    return Promise.reject(new Error(`The file is offline: ${file}`))
  }
  const out = path.join(cacheDir(), `${key}.${kind === 'sound' ? 'wav' : 'mp4'}`)
  const note = path.join(cacheDir(), `${key}.json`)
  const active = jobs.get(key)
  if (active) return active
  const job = line.then(async (): Promise<Reversed> => {
    if (stopped) throw new Error('The editor is closing.')
    await fs.promises.mkdir(cacheDir(), { recursive: true })
    let seconds = 0
    try {
      seconds = fs.existsSync(out) ? Number(JSON.parse(fs.readFileSync(note, 'utf8')).seconds) || 0 : 0
    } catch {
      seconds = 0
    }
    if (!(seconds > 0)) {
      if (gaveUp.delete(key)) throw new Error('Stopped.')
      activeKey = key
      try {
      if (kind === 'sound') {
        const source = denoise ? await (await import('./clean')).ensureClean(file, denoise, (x) => onProgress?.(x * 0.5)) : file
        seconds = await makeSound(source, from, to, out, (x) => onProgress?.(denoise ? 0.5 + x * 0.5 : x))
      } else seconds = await makePicture(file, from, to, kind, out, onProgress)
      } finally {
        activeKey = ''
      }
      await fs.promises.writeFile(note, JSON.stringify({ seconds }), 'utf8')
      prune().catch(() => {})
    }
    onProgress?.(1)
    const now = new Date()
    for (const f of [out, note]) {
      inUse.add(f)
      fs.promises.utimes(f, now, now).catch(() => {}) // (used just now: it stays in the cache longest)
    }
    return { path: out, seconds }
  })
  line = job.catch(() => {})
  jobs.set(key, job)
  job.finally(() => jobs.delete(key)).catch(() => {})
  return job
}

// For an export (or measuring the mix): the project with every clip that plays backwards turned
// into an ORDINARY clip of its backwards copy. The copy becomes a media item of its own for the
// length of the render, and the clip's `in` counts from the copy's first frame. Everything after
// this (speed, ramps, color, masks, transitions, the sound mix) then needs to know nothing about
// Reverse. A copy that is not there yet is made first.
//   video: false   the picture is not wanted (a sound-only export, measuring the mix)
//   strict: false  a clip whose copy cannot be made is left out, instead of stopping the work
//   note           told in words what is being waited for (an export shows it in the window)
//   halt           asked between copies: true = Stop was pressed, give up
export async function reversedProject(project: Project, range?: ExportRange | null, opts: { video?: boolean; strict?: boolean; note?: (text: string) => void; halt?: () => boolean } = {}): Promise<Project> {
  if (!project.clips.some((c) => c.reverse)) return project
  const kinds = new Map(project.tracks.map((t) => [t.id, t.kind]))
  const heard = audibleTracks(project.tracks)
  const media = new Map(project.media.map((m) => [m.id, m]))
  const blends = clipBlends(project)
  const extra = new Map<string, MediaItem>() // the copy's path -> its media item
  const clips: Project['clips'] = []
  for (const c of project.clips) {
    const m = media.get(c.mediaId)
    const kind = kinds.get(c.trackId)
    if (!c.reverse || c.off) {
      clips.push(c)
      continue
    }
    const { reverse: _r, ...plain } = c
    if (!canReverse(c, m, kind)) {
      clips.push(plain) // (the mark means nothing on such a clip)
      continue
    }
    const b = blends.get(c.id)
    const outside = !!range && (c.start - (b?.lead || 0) >= range.end || clipEnd(c) + (b?.tail || 0) <= range.start)
    // (a clip that is not read at all stays as it is: outside the stretch that is exported, a silenced track, a picture nobody asked for)
    if (outside || (kind === 'audio' && !heard.has(c.trackId)) || (kind === 'video' && opts.video === false)) {
      clips.push(c)
      continue
    }
    const r = reverseRange(c, m!)
    if (!r || !fs.existsSync(m!.path)) {
      clips.push(c) // (an offline file: the export says so itself)
      continue
    }
    let copy: Reversed
    // (only the picture copy is given up when Stop is pressed: a sound copy is quick, and the preview shares it)
    let key = ''
    try {
      key = kind === 'audio' ? '' : keyFor(m!.path, r.from, r.to, 'full', '')
    } catch {
      key = ''
    }
    if (key) {
      gaveUp.delete(key)
      wanted.add(key)
    }
    try {
      let said = -1
      copy = await ensureReversed(m!.path, r.from, r.to, kind === 'audio' ? 'sound' : 'full', kind === 'audio' ? c.denoise || '' : '', (x) => {
        const pct = Math.round(x * 100)
        if (pct === said || x >= 1) return
        said = pct
        opts.note?.(`Turning "${c.name || m!.name}" round for the export… ${pct}%`)
      })
    } catch (e) {
      if (opts.halt?.()) throw new Error('Export canceled.')
      if (opts.strict === false) {
        clips.push({ ...c, off: true })
        continue
      }
      throw new Error(`"${c.name || m!.name}" could not be played backwards: ${String((e as Error).message || e).split('\n')[0]}`)
    } finally {
      if (key) wanted.delete(key)
    }
    if (opts.halt?.()) throw new Error('Export canceled.')
    let item = extra.get(copy.path)
    if (!item) {
      const { proxy: _p, markIn: _i, markOut: _o, ...own } = m!
      item = kind === 'audio' ? { ...own, id: `${m!.id}~back${extra.size}`, path: copy.path, duration: copy.seconds, kind: 'audio', hasVideo: false, hasAudio: true } : { ...own, id: `${m!.id}~back${extra.size}`, path: copy.path, duration: copy.seconds, hasAudio: false }
      extra.set(copy.path, item)
    }
    // (noise reduction is already in the sound copy; a steadied clip cannot be reversed, see setReverse)
    const { denoise: _d, stabilize: _s, ...rest } = plain
    clips.push({ ...rest, mediaId: item.id, in: Math.max(0, c.in - r.start) })
  }
  if (extra.size) opts.note?.('Exporting…')
  return { ...project, media: [...project.media, ...extra.values()], clips }
}

// the editor is closing: work that is half done is given up (it is done again next time)
export function stopReverse(): void {
  stopped = true
  for (const p of [...running]) {
    try {
      p.kill()
    } catch {
      /* already gone */
    }
  }
}
