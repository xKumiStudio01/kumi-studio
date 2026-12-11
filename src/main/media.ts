import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { protocol } from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import { MediaItem, MediaKind, newId } from '../shared/project'
import { toolsDir } from './paths'

// Bundled binaries so the app works on a PC without ffmpeg installed.
// (When packaged, the binaries live outside the asar archive.)
const unpacked = (p: string) => p.replace('app.asar', 'app.asar.unpacked')
export const FFMPEG = unpacked((ffmpegStatic as unknown as string) || 'ffmpeg')
// ffprobe is taken from the SAME build as that ffmpeg (tools/ffprobe, put there by
// packaging/get-ffprobe.mjs), so one named source covers both programs. Without it (a fresh
// copy of the source): whatever "ffprobe" this computer has.
const ownProbe = path.join(toolsDir(), 'ffprobe', 'ffprobe.exe')
export const FFPROBE = fs.existsSync(ownProbe) ? ownProbe : 'ffprobe'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'])
const AUDIO_EXT = new Set(['.mp3', '.wav', '.aac', '.m4a', '.flac', '.ogg', '.opus', '.aif', '.aiff'])

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

export function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message))
      else resolve(stdout)
    })
  })
}

const MEDIA_EXT = new Set([...Object.keys(MIME), '.mxf', '.avi', '.mts', '.aif', '.aiff', '.bmp', '.tif', '.tiff'])

// What was dropped on the Media panel: plain files stay as they are, and a dropped folder becomes
// a group named after it with the media files found inside (two levels deep at most).
export async function expandDropped(paths: string[]): Promise<{ files: string[]; folders: { name: string; files: string[] }[] }> {
  const files: string[] = []
  const folders: { name: string; files: string[] }[] = []
  const walk = async (dir: string, depth: number, into: string[]) => {
    let entries: fs.Dirent[] = []
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    for (const e of entries) {
      if (e.name.startsWith('.') || into.length >= 500) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < 2) await walk(full, depth + 1, into)
      } else if (MEDIA_EXT.has(path.extname(e.name).toLowerCase())) into.push(full)
    }
  }
  for (const p of paths) {
    let st: fs.Stats
    try {
      st = await fs.promises.stat(p)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      const found: string[] = []
      await walk(p, 0, found)
      if (found.length) folders.push({ name: path.basename(p), files: found })
    } else files.push(p)
  }
  return { files, folders }
}

function parseRate(r?: string): number | undefined {
  if (!r) return undefined
  const [a, b] = r.split('/').map(Number)
  if (!a || !b) return undefined
  return Math.round((a / b) * 1000) / 1000
}

export async function probe(filePath: string): Promise<MediaItem> {
  filePath = path.normalize(filePath)
  const ext = path.extname(filePath).toLowerCase()
  const stat = await fs.promises.stat(filePath)
  const out = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath])
  const info = JSON.parse(out)
  const streams: any[] = info.streams || []
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const a = streams.find((s) => s.codec_type === 'audio')
  let kind: MediaKind = 'video'
  if (IMAGE_EXT.has(ext)) kind = 'image'
  else if (!v || AUDIO_EXT.has(ext)) kind = 'audio'

  let width: number | undefined = v?.width
  let height: number | undefined = v?.height
  const rot = Number(v?.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0)
  if (Math.abs(rot) % 180 === 90 && width && height) [width, height] = [height, width]

  return {
    id: newId('m'),
    name: path.basename(filePath),
    path: filePath,
    kind,
    duration: kind === 'image' ? 0 : Number(info.format?.duration || v?.duration || a?.duration || 0),
    width,
    height,
    fps: kind === 'video' ? parseRate(v?.avg_frame_rate) || parseRate(v?.r_frame_rate) : undefined,
    hasVideo: kind !== 'audio',
    hasAudio: kind !== 'image' && !!a,
    size: stat.size
  }
}

// media://file/?p=<encoded absolute path>  — serves local files with byte ranges so
// <video> seeking works on large camera files.
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'media',
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true, corsEnabled: true }
    }
  ])
}

export function handleMediaProtocol(): void {
  protocol.handle('media', async (req) => {
    const url = new URL(req.url)
    const filePath = url.searchParams.get('p') || ''
    let stat: fs.Stats
    try {
      stat = await fs.promises.stat(filePath)
    } catch {
      return new Response('not found', { status: 404 })
    }
    const size = stat.size
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
    const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' }
    const range = req.headers.get('range')
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      let start = 0
      let end = size - 1
      if (m) {
        if (m[1] === '' && m[2] !== '') {
          start = Math.max(0, size - Number(m[2]))
        } else {
          start = Number(m[1] || 0)
          if (m[2] !== '') end = Math.min(Number(m[2]), size - 1)
        }
      }
      if (start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
      const stream = fs.createReadStream(filePath, { start, end })
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 206,
        headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) }
      })
    }
    const stream = fs.createReadStream(filePath)
    return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
      status: 200,
      headers: { ...base, 'Content-Length': String(size) }
    })
  })
}
