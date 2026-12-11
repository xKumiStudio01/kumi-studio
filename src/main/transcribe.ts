import { ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { toolsDir } from './paths'
import { Transcript, Word } from '../shared/project'
import { FFMPEG } from './media'

// Speech to text, on this computer (whisper.cpp in tools/whisper). Nothing is uploaded.
// Gives every spoken word with its start and end time in the media file.
export const whisperDir = () => path.join(toolsDir(), 'whisper')
const PREFERRED = ['ggml-large-v3-turbo-q5_0.bin', 'ggml-small.en.bin', 'ggml-small.en-q5_1.bin', 'ggml-base.en.bin']

export function speechEngine(): { exe: string; model: string; modelName: string } | null {
  const exe = path.join(whisperDir(), 'bin', process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli')
  if (!fs.existsSync(exe)) return null
  let models: string[] = []
  try {
    models = fs.readdirSync(path.join(whisperDir(), 'models')).filter((f) => /^ggml-.*\.bin$/.test(f))
  } catch {
    /* no models folder */
  }
  const pick = PREFERRED.find((m) => models.includes(m)) || models[0]
  if (!pick) return null
  return { exe, model: path.join(whisperDir(), 'models', pick), modelName: pick.replace(/^ggml-|\.bin$/g, '') }
}

let current: ChildProcess | null = null
let canceled = false
export function cancelTranscribe(): void {
  canceled = true
  current?.kill()
}

function run(exe: string, args: string[], onStderr?: (text: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(exe, args, { windowsHide: true })
    current = proc
    let tail = ''
    proc.stderr.on('data', (d: Buffer) => {
      const text = d.toString()
      tail = (tail + text).slice(-1500)
      onStderr?.(text)
    })
    proc.stdout.on('data', () => {})
    proc.on('error', reject)
    proc.on('close', (code) => {
      current = null
      if (canceled) reject(new Error('Transcription canceled.'))
      else if (code === 0) resolve()
      else reject(new Error(`${path.basename(exe)} failed (${code}): ${tail.trim().split(/\r?\n/).slice(-2).join(' ')}`))
    })
  })
}

// How loud the audio is every 10 ms, in dB (from the 16 kHz mono WAV the speech engine reads).
function loudness(wavFile: string): Float32Array {
  const buf = fs.readFileSync(wavFile)
  const at = buf.indexOf('data')
  const pcm = at < 0 ? Buffer.alloc(0) : buf.subarray(at + 8)
  const HOP = 160
  const n = Math.floor(pcm.length / 2 / HOP)
  const db = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let k = 0; k < HOP; k++) {
      const v = pcm.readInt16LE((i * HOP + k) * 2)
      sum += v * v
    }
    db[i] = 20 * Math.log10(Math.max(Math.sqrt(sum / HOP), 1) / 32768)
  }
  return db
}

// The speech engine's word times are approximate, and a word's end usually runs on through the
// silence after it. This uses the actual sound: it finds the silent stretches, pulls word edges
// back to where the voice stops and starts, and nudges the other edges to the quietest moment
// nearby, so a cut between two words lands in the cleanest spot.
export function refineWords(words: Word[], db: Float32Array): { words: Word[]; quiet: [number, number][] } {
  const n = db.length
  if (!n || !words.length) return { words, quiet: [] }
  const sorted = Float32Array.from(db).sort()
  const floor = sorted[Math.floor(n * 0.08)]
  const top = sorted[Math.floor(n * 0.95)]
  const thr = floor + Math.max(5, (top - floor) * 0.3)
  // silent runs of at least 0.18 s
  const runs: [number, number][] = []
  let from = -1
  for (let i = 0; i <= n; i++) {
    const silent = i < n && db[i] < thr
    if (silent && from < 0) from = i
    else if (!silent && from >= 0) {
      if (i - from >= 18) runs.push([from / 100, i / 100])
      from = -1
    }
  }
  const w = words.map((x) => ({ ...x }))
  const N = w.length
  // edge j sits between word j-1 and word j (0 = before the first word, N = after the last)
  const lo = (j: number) => (j === 0 ? w[0].s : w[j - 1].e)
  const hi = (j: number) => (j === N ? w[N - 1].e : w[j].s)
  const PAD = 0.02
  const MIN = 0.06
  const moved = new Set<number>()
  for (const [a, b] of runs) {
    let inside = 0
    let best = -1
    let bestDist = Infinity
    for (let j = 0; j <= N; j++) {
      const l = Math.min(lo(j), hi(j))
      const h = Math.max(lo(j), hi(j))
      if (l > a + 0.05 && h < b - 0.05) inside++
      const dist = Math.max(0, a - h, l - b)
      if (dist < bestDist) {
        bestDist = dist
        best = j
      }
    }
    // several words "inside" a silent run means quiet talking, not a pause: leave it alone
    if (inside > 1 || best < 0 || bestDist > 0.25) continue
    const endOk = best === 0 || a + PAD >= w[best - 1].s + MIN
    const startOk = best === N || b - PAD <= w[best].e - MIN
    if (!endOk || !startOk) continue
    if (best > 0) w[best - 1].e = moved.has(best) ? Math.min(w[best - 1].e, a + PAD) : a + PAD
    if (best < N) w[best].s = moved.has(best) ? Math.max(w[best].s, b - PAD) : b - PAD
    moved.add(best)
  }
  // edges inside running speech: slide to the quietest 10 ms within reach
  for (let j = 1; j < N; j++) {
    if (moved.has(j) || Math.abs(w[j].s - w[j - 1].e) > 0.03) continue
    const B = w[j].s
    const from = Math.max(Math.round((B - 0.05) * 100), Math.ceil((w[j - 1].s + MIN) * 100), 0)
    const to = Math.min(Math.round((B + 0.05) * 100), Math.floor((w[j].e - MIN) * 100), n - 1)
    const here = Math.min(n - 1, Math.max(0, Math.round(B * 100)))
    let at = here
    for (let i = from; i <= to; i++) if (db[i] < db[at]) at = i
    if (db[at] < db[here] - 3) {
      w[j - 1].e = at / 100 + 0.005
      w[j].s = at / 100 + 0.005
    }
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return { words: w.map((x) => ({ s: r3(x.s), e: r3(Math.max(x.e, x.s + 0.02)), w: x.w })), quiet: runs.filter(([a, b]) => b - a >= 0.25).map(([a, b]) => [r3(a), r3(b)]) }
}

export async function transcribe(mediaPath: string, vocab: string, onProgress: (fraction: number) => void): Promise<Transcript> {
  const engine = speechEngine()
  if (!engine) throw new Error('The speech engine is not installed (tools/whisper is missing).')
  if (!fs.existsSync(mediaPath)) throw new Error('The media file is offline.')
  canceled = false
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vedit-speech-'))
  try {
    const wav = path.join(tmp, 'audio.wav')
    onProgress(0)
    await run(FFMPEG, ['-y', '-v', 'error', '-i', mediaPath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav])
    onProgress(0.05)
    const out = path.join(tmp, 'out')
    const threads = String(Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))))
    // -ml 1 -sow: one word per segment, so every word gets its own start and end time
    const args = ['-m', engine.model, '-f', wav, '-oj', '-of', out, '-ml', '1', '-sow', '-t', threads, '-pp']
    if (vocab.trim()) args.push('--prompt', vocab.trim().slice(0, 600))
    await run(engine.exe, args, (text) => {
      const m = /progress\s*=\s*(\d+)%/.exec(text)
      if (m) onProgress(0.05 + 0.95 * (Number(m[1]) / 100))
    })
    const json = JSON.parse(fs.readFileSync(out + '.json', 'utf8'))
    const words: Word[] = []
    for (const seg of json.transcription || []) {
      const raw = String(seg.text || '')
      const text = raw.trim()
      if (!text || /^[\[(].*[\])]$/.test(text)) continue // "[BLANK_AUDIO]", "(music)" and the like
      const s = seg.offsets.from / 1000
      const e = seg.offsets.to / 1000
      const prev = words[words.length - 1]
      // a piece that does not start a new word (punctuation, the rest of a split word) joins the word before it
      if (prev && !raw.startsWith(' ') && !/^[A-Za-z0-9$]/.test(text)) {
        prev.w += text
        prev.e = Math.max(prev.e, e)
      } else words.push({ s, e: Math.max(e, s + 0.02), w: text })
    }
    let refined: { words: Word[]; quiet: [number, number][] } = { words, quiet: [] }
    try {
      refined = refineWords(words, loudness(wav))
    } catch {
      /* keep the engine's own times */
    }
    onProgress(1)
    return { words: refined.words, quiet: refined.quiet, model: engine.modelName, created: new Date().toISOString() }
  } finally {
    fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
}
