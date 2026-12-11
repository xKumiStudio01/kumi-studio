// Pictures of the media for the timeline: a strip of small thumbnails for video and stills, and
// the loudness of the sound (for waveforms). Made once per file by ffmpeg in one pass, in the
// background, and kept in the app's own cache folder (never next to the footage).
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { FFMPEG } from './media'

export interface VisualsRequest {
  path: string
  kind: 'video' | 'audio' | 'image'
  duration: number
  width?: number
  height?: number
  hasVideo: boolean
  hasAudio: boolean
}
export interface Visuals {
  sprite?: string // data URL: one row of thumbnails, each tw x th pixels
  tw?: number
  th?: number
  count?: number // thumbnails in the row
  step?: number // seconds of the file between two thumbnails
  peaks?: Uint8Array // loudest moment of every 1/rate second, 0..255
  rate?: number
}

const TH = 54
const MAX_THUMBS = 150
const RATE = 50 // loudness values per second
const PCM_RATE = 8000
const VERSION = 1

const cacheDir = () => path.join(app.getPath('userData'), 'cache', 'visuals')

async function keyFor(file: string): Promise<string> {
  const st = await fs.promises.stat(file)
  return crypto.createHash('sha1').update(`${VERSION}|${file.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`).digest('hex').slice(0, 24)
}

async function readCache(key: string): Promise<Visuals | null> {
  try {
    const meta = JSON.parse(await fs.promises.readFile(path.join(cacheDir(), key + '.json'), 'utf8'))
    const out: Visuals = { ...meta }
    if (meta.count) out.sprite = 'data:image/jpeg;base64,' + (await fs.promises.readFile(path.join(cacheDir(), key + '.jpg'))).toString('base64')
    if (meta.rate) out.peaks = new Uint8Array(await fs.promises.readFile(path.join(cacheDir(), key + '.pk')))
    return out
  } catch {
    return null
  }
}

function make(req: VisualsRequest, key: string): Promise<Visuals> {
  return new Promise((resolve, reject) => {
    const spriteFile = path.join(cacheDir(), key + '.jpg')
    const out: Visuals = {}
    const args = ['-y', '-v', 'error']
    const wantPicture = req.hasVideo && !!req.width && !!req.height
    const wantSound = req.hasAudio && req.kind !== 'image'
    if (!wantPicture && !wantSound) return resolve(out)
    // only the key frames are decoded: fast even for big camera files
    if (wantPicture && req.kind === 'video') args.push('-skip_frame:v', 'nokey')
    args.push('-i', req.path)
    if (wantPicture) {
      const tw = Math.max(8, Math.round((TH * req.width!) / req.height! / 2) * 2)
      const still = req.kind === 'image' || !(req.duration > 0)
      const count = still ? 1 : Math.max(1, Math.min(MAX_THUMBS, Math.ceil(req.duration / 0.5)))
      const step = still ? 0 : req.duration / count
      const vf = still
        ? `scale=${tw}:${TH}`
        : `fps=${(1 / step).toFixed(6)},scale=${tw}:${TH},tpad=stop_mode=clone:stop_duration=${Math.ceil(step * 3 + 2)},tile=${count}x1`
      args.push('-map', '0:v:0', '-an', '-vf', vf, '-frames:v', '1', '-q:v', '6', '-f', 'image2', '-update', '1', spriteFile)
      Object.assign(out, { tw, th: TH, count, step })
    }
    if (wantSound) args.push('-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(PCM_RATE), '-f', 's16le', 'pipe:1')
    const proc = spawn(FFMPEG, args, { windowsHide: true })
    const win = PCM_RATE / RATE
    const peaks: number[] = []
    let peak = 0
    let n = 0
    let odd: number | null = null // a sample split across two chunks
    proc.stdout.on('data', (d: Buffer) => {
      let i = 0
      const sample = (v: number) => {
        const a = v < 0 ? -v : v
        if (a > peak) peak = a
        if (++n === win) {
          peaks.push(Math.min(255, Math.round((peak / 32768) * 255)))
          peak = 0
          n = 0
        }
      }
      if (odd !== null && d.length) {
        sample(Buffer.from([odd, d[0]]).readInt16LE(0))
        odd = null
        i = 1
      }
      for (; i + 1 < d.length; i += 2) sample(d.readInt16LE(i))
      if (i < d.length) odd = d[i]
    })
    let err = ''
    proc.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-800)))
    proc.on('error', reject)
    proc.on('close', async (code) => {
      try {
        if (wantSound && peaks.length) {
          out.peaks = Uint8Array.from(peaks)
          out.rate = RATE
          await fs.promises.writeFile(path.join(cacheDir(), key + '.pk'), out.peaks)
        }
        const haveSprite = wantPicture && fs.existsSync(spriteFile)
        if (!haveSprite) {
          delete out.tw
          delete out.th
          delete out.count
          delete out.step
        }
        if (!haveSprite && !out.peaks) return reject(new Error(`ffmpeg (${code}): ${err.trim().split(/\r?\n/).pop() || 'nothing came out'}`))
        const { peaks: _peaks, sprite: _sprite, ...meta } = out
        await fs.promises.writeFile(path.join(cacheDir(), key + '.json'), JSON.stringify(meta))
        if (haveSprite) out.sprite = 'data:image/jpeg;base64,' + (await fs.promises.readFile(spriteFile)).toString('base64')
        resolve(out)
      } catch (e) {
        reject(e as Error)
      }
    })
  })
}

// one file at a time, so this never fights the preview for the disk
let chain: Promise<unknown> = Promise.resolve()
const inFlight = new Map<string, Promise<Visuals | null>>()

export function mediaVisuals(req: VisualsRequest): Promise<Visuals | null> {
  const running = inFlight.get(req.path)
  if (running) return running
  const job = (async () => {
    let key: string
    try {
      key = await keyFor(req.path)
    } catch {
      return null // offline
    }
    const cached = await readCache(key)
    if (cached) return cached
    await fs.promises.mkdir(cacheDir(), { recursive: true })
    const turn = chain.then(() => make(req, key))
    chain = turn.catch(() => {})
    try {
      return await turn
    } catch (e) {
      console.error('visuals failed', req.path, e)
      return null
    }
  })()
  inFlight.set(req.path, job)
  job.finally(() => inFlight.delete(req.path))
  return job
}

// A single small picture of a file for the Media list. Jumps straight to one frame, so it is
// quick even for a big file on a network drive.
let posterChain: Promise<unknown> = Promise.resolve()
export function mediaPoster(req: VisualsRequest): Promise<string | null> {
  const job = posterChain.then(async () => {
    if (!req.hasVideo) return null
    let key: string
    try {
      key = await keyFor(req.path)
    } catch {
      return null
    }
    const file = path.join(cacheDir(), key + '.poster.jpg')
    if (!fs.existsSync(file)) {
      await fs.promises.mkdir(cacheDir(), { recursive: true })
      const args = ['-y', '-v', 'error']
      if (req.kind === 'video' && req.duration > 1) args.push('-ss', (req.duration * 0.25).toFixed(2))
      args.push('-i', req.path, '-frames:v', '1', '-vf', 'scale=-2:72', '-q:v', '5', '-f', 'image2', '-update', '1', file)
      await new Promise<void>((resolve) => {
        const proc = spawn(FFMPEG, args, { windowsHide: true })
        proc.on('error', () => resolve())
        proc.on('close', () => resolve())
      })
    }
    try {
      return 'data:image/jpeg;base64,' + (await fs.promises.readFile(file)).toString('base64')
    } catch {
      return null
    }
  })
  posterChain = job.catch(() => {})
  return job
}
