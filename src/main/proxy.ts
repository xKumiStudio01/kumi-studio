// Lighter copies ("proxies") of heavy video, for editing. A 4K file, or one in a format that is
// hard to decode (HEVC, 10-bit), makes the preview stutter and scrubbing lag. So the editor can
// make a small, easy copy of such a file (720 lines, H.264, a key picture every few frames) and
// show THAT in the preview. The export never uses it: it always reads the original files.
//
// A copy has the same pictures at the same moments as its original (no frames added or dropped),
// so everything stays frame-accurate. Copies are kept in the app's own cache folder, never next to
// the footage, and are made again by themselves on another computer.
import { ChildProcess, execFile, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { MediaWeight } from '../shared/proxy'
import { FFMPEG, FFPROBE } from './media'

const VERSION = 1
const SIDE = 720 // the short side of a copy, in pixels (a smaller original keeps its size)
const MAX_BYTES = 20 * 1024 ** 3 // the cache is kept under this: the copies used longest ago go first
const cacheDir = () => path.join(app.getPath('userData'), 'cache', 'proxies')
const stampOf = (file: string): string => {
  const st = fs.statSync(file)
  return `${file.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`
}

// ---- how heavy a file is ----
const weights = new Map<string, MediaWeight>()
const LIGHT: MediaWeight = { heavy: false, why: [], codec: '', width: 0, height: 0, fps: 0, bits: 8, mbps: 0, seconds: 0 }
const HARD: Record<string, string> = { hevc: 'HEVC (H.265)', av1: 'AV1', prores: 'ProRes', dnxhd: 'DNxHD', vp9: 'VP9' }
export function mediaWeight(file: string): Promise<MediaWeight> {
  let key: string
  try {
    key = stampOf(file)
  } catch {
    return Promise.resolve(LIGHT)
  }
  const have = weights.get(key)
  if (have) return Promise.resolve(have)
  return new Promise((resolve) => {
    // (everything about the first picture stream, as media.ts reads it: the size, the format, and whether it was filmed turned)
    execFile(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-show_format', '-print_format', 'json', file], { windowsHide: true, maxBuffer: 8 << 20 }, (err, out) => {
      let w = LIGHT
      try {
        const info = err ? {} : JSON.parse(String(out))
        const v = (info.streams || [])[0]
        if (v && v.width && v.height) {
          const rate = (r?: string) => {
            const [a, b] = String(r || '').split('/').map(Number)
            return a && b ? a / b : 0
          }
          const turned = Math.abs(Number(v.side_data_list?.find((d: { rotation?: number }) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180 === 90
          const width = turned ? v.height : v.width
          const height = turned ? v.width : v.height
          const fps = Math.round((rate(v.avg_frame_rate) || rate(v.r_frame_rate)) * 100) / 100
          const bits = Number(v.bits_per_raw_sample) || (/(10|12|14|16)(le|be)?$/.test(String(v.pix_fmt)) ? Number(/(10|12|14|16)/.exec(String(v.pix_fmt))![1]) : 8)
          const mbps = Math.round(((Number(v.bit_rate) || Number(info.format?.bit_rate) || 0) / 1e6) * 10) / 10
          const pixels = width * height
          const fullHd = 1920 * 1080
          const why: string[] = []
          const long = Math.max(width, height)
          if (long >= 3000) why.push(long >= 7000 ? '8K' : long >= 5000 ? '6K' : '4K')
          else if (pixels > fullHd * 1.15) why.push(`larger than Full HD (${width}×${height})`)
          const hard = HARD[String(v.codec_name)]
          if (hard && pixels >= fullHd * 0.9) why.push(hard)
          if (bits > 8) why.push(`${bits}-bit color`)
          if (fps >= 49 && pixels >= fullHd * 0.9) why.push(`${Math.round(fps)} frames a second`)
          if (mbps >= 60) why.push('a very high data rate')
          // (few key pictures: worked out below, from a second look at the file)
          // A WebM with see-through parts says so in a tag on its picture ("alpha_mode"). The browser
          // shows it see-through; ffmpeg only does when it reads the file with libvpx's decoder.
          const tags = Object.fromEntries(Object.entries((v.tags || {}) as Record<string, unknown>).map(([k, x]) => [k.toLowerCase(), String(x)]))
          const seeThrough = tags.alpha_mode === '1' ? ({ vp9: 'libvpx-vp9', vp8: 'libvpx' } as Record<string, string>)[String(v.codec_name)] : undefined
          // (it never counts as heavy: a lighter copy would lose the see-through parts)
          w = { heavy: why.length > 0 && !seeThrough, why: seeThrough ? [] : why, codec: String(v.codec_name || ''), width, height, fps, bits, mbps, seconds: Number(info.format?.duration) || 0, ...(seeThrough ? { seeThrough } : {}) }
          // FEW KEY PICTURES. A jump to a moment of a video is decoded from the last key picture before
          // it. Cameras write one about every second; AI video generators and some phones write ONE for a
          // whole clip of five or ten seconds, so every jump deep into the clip decodes seconds of video
          // first: dragging the playhead shows two or three pictures a second, at Full HD, on a fast PC
          // (playback-test). A lighter copy has a key picture every 12 frames. So such a file counts as
          // heavy too, and the banner offers the copies.
          if (!seeThrough && w.seconds >= 3 && pixels >= fullHd * 0.4) {
            const done = w
            keyGap(file, done.seconds).then((gap) => {
              const out = gap >= KEY_GAP ? { ...done, heavy: true, keyGap: gap, why: [...done.why, `a key picture only every ${Math.round(gap)} seconds`] } : done
              weights.set(key, out)
              resolve(out)
            })
            return
          }
        }
      } catch {
        /* not a file ffprobe can read: it counts as light */
      }
      weights.set(key, w)
      resolve(w)
    })
  })
}

// The longest stretch without a key picture in the first half minute of a video, in seconds (0 =
// could not tell). Only the packets' labels are read, nothing is decoded, so it is quick.
const KEY_GAP = 4 // from here on a file is slow to jump around in
function keyGap(file: string, seconds: number): Promise<number> {
  return new Promise((resolve) => {
    execFile(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+30', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', file], { windowsHide: true, maxBuffer: 32 << 20 }, (err, out) => {
      if (err) return resolve(0)
      const keys: number[] = []
      let last = 0
      for (const line of String(out).split(/\r?\n/)) {
        const [t, flags] = line.split(',')
        const at = Number(t)
        if (!Number.isFinite(at) || !flags) continue
        last = Math.max(last, at)
        if (flags.includes('K')) keys.push(at)
      }
      if (!keys.length) return resolve(0)
      keys.sort((x, y) => x - y)
      let gap = 0
      for (let i = 1; i < keys.length; i++) gap = Math.max(gap, keys[i] - keys[i - 1])
      // (and from the last key picture to the end of what was read)
      gap = Math.max(gap, Math.min(last, seconds || last) - keys[keys.length - 1])
      resolve(Math.round(gap * 10) / 10)
    })
  })
}

// ---- making a copy ----
let current: ChildProcess | null = null
function run(args: string[], onLine: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { windowsHide: true })
    current = proc
    let err = ''
    let rest = ''
    proc.stdout.on('data', (b: Buffer) => {
      const lines = (rest + b.toString()).split(/\r?\n/)
      rest = lines.pop() || ''
      lines.forEach(onLine)
    })
    proc.stderr.on('data', (b: Buffer) => {
      err = (err + b.toString()).slice(-4000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (current === proc) current = null
      if (code === 0) resolve()
      else reject(new Error(`The lighter copy could not be made (ffmpeg ${code}):\n${err.slice(-500)}`))
    })
  })
}

async function make(file: string, out: string, onProgress?: (fraction: number) => void): Promise<void> {
  await fs.promises.mkdir(cacheDir(), { recursive: true })
  const w = await mediaWeight(file)
  if (w.seeThrough) throw new Error(SEE_THROUGH)
  const part = out.replace(/\.mp4$/, '.part.mp4')
  // the short side becomes SIDE pixels (never bigger than the original), the other follows, both even
  const scale = `scale='if(gt(iw,ih),-2,trunc(min(${SIDE},iw)/2)*2)':'if(gt(iw,ih),trunc(min(${SIDE},ih)/2)*2,-2)':flags=bilinear,format=yuv420p`
  await run(
    // -fps_mode passthrough: every picture of the original, at its own moment, and none besides
    ['-y', '-hide_banner', '-nostats', '-v', 'error', '-progress', 'pipe:1', '-i', file, '-map', '0:v:0', '-map', '0:a:0?', '-vf', scale, '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-g', '12', '-bf', '0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', part],
    (line) => {
      const m = /^out_time_(?:us|ms)=(\d+)/.exec(line)
      if (m && w.seconds > 0) onProgress?.(Math.min(0.99, Number(m[1]) / 1e6 / w.seconds))
    }
  )
  await fs.promises.rename(part, out)
  onProgress?.(1)
  prune().catch(() => {})
}

const inUse = new Set<string>() // copies given out since the editor started: the preview may be showing them
async function prune(): Promise<void> {
  const names = (await fs.promises.readdir(cacheDir())).filter((n) => n.endsWith('.mp4') && !n.endsWith('.part.mp4'))
  const files = await Promise.all(names.map(async (n) => ({ file: path.join(cacheDir(), n), st: await fs.promises.stat(path.join(cacheDir(), n)) })))
  let total = files.reduce((s, f) => s + f.st.size, 0)
  for (const f of files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
    if (total <= MAX_BYTES) break
    if (inUse.has(f.file)) continue
    await fs.promises.unlink(f.file).catch(() => {})
    total -= f.st.size
  }
}

const jobs = new Map<string, Promise<string>>()
let line: Promise<unknown> = Promise.resolve() // one file at a time
let stopped = false

// A lighter copy is an ordinary, solid video: a file with see-through parts would show black where
// it should show what is under it. So there is none for such a file, also not one made earlier.
const SEE_THROUGH = 'This file has see-through parts. A lighter copy would lose them, so the preview keeps showing the file itself.'
// The lighter copy of a video file: made now if it is not there yet. Resolves with its path.
export function ensureProxy(file: string, onProgress?: (fraction: number) => void): Promise<string> {
  return mediaWeight(file).then((w) => (w.seeThrough ? Promise.reject(new Error(SEE_THROUGH)) : ensure(file, onProgress)))
}
function ensure(file: string, onProgress?: (fraction: number) => void): Promise<string> {
  let key: string
  try {
    key = crypto.createHash('sha1').update(`${VERSION}|${SIDE}|${stampOf(file)}`).digest('hex').slice(0, 24)
  } catch {
    return Promise.reject(new Error(`The file is offline: ${file}`))
  }
  const out = path.join(cacheDir(), `${key}.mp4`)
  inUse.add(out)
  if (fs.existsSync(out)) {
    const now = new Date()
    fs.promises.utimes(out, now, now).catch(() => {}) // (used just now: it stays in the cache longest)
    return Promise.resolve(out)
  }
  const running = jobs.get(key)
  if (running) return running
  const job = line.then(() => (stopped ? Promise.reject(new Error('The editor is closing.')) : make(file, out, onProgress))).then(() => out)
  line = job.catch(() => {})
  jobs.set(key, job)
  job.finally(() => jobs.delete(key)).catch(() => {})
  return job
}

// the editor is closing: a copy that is half made is given up (it is made again next time)
export function stopProxies(): void {
  stopped = true
  try {
    current?.kill()
  } catch {
    /* already gone */
  }
}
