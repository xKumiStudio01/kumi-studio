// How much the picture of a video file changes from each frame to the next, over a stretch of it:
// what "Cut at scene changes" works from (shared/scenes.ts decides what a cut is).
//
// ffmpeg's `select` filter works a "scene" score out for every frame (0 = the same picture, 1 =
// another one altogether); `gte(scene,0)` lets every frame through, and `metadata=print` writes the
// score down beside the frame's time. The picture is made 320 wide first: the score barely changes
// and a large file is looked through several times as fast. Nothing is written anywhere; the
// answers of this session are remembered (a clip is often cut, undone, and cut again).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import type { FrameChange } from '../shared/scenes'
import { FFMPEG } from './media'

const known = new Map<string, FrameChange[]>()
const KEEP = 40

// `start` and `length` are seconds of the file. The times that come back are seconds of the FILE.
export function sceneChanges(file: string, start: number, length: number): Promise<FrameChange[]> {
  let stamp = ''
  try {
    const st = fs.statSync(file)
    stamp = `${file}|${st.size}:${st.mtimeMs}|${start.toFixed(4)}|${length.toFixed(4)}`
  } catch {
    return Promise.reject(new Error(`The file is not there any more: ${file}`))
  }
  const have = known.get(stamp)
  if (have) return Promise.resolve(have)
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-v', 'error', '-ss', Math.max(0, start).toFixed(4), '-t', Math.max(0.05, length).toFixed(4), '-i', file, '-an', '-sn', '-vf', "scale=320:-2,select='gte(scene,0)',metadata=print:file=-", '-f', 'null', '-']
    const child = spawn(FFMPEG, args, { windowsHide: true })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err = (err + d).slice(-2000)))
    child.on('error', (e) => reject(e))
    child.on('close', (code) => {
      const frames: FrameChange[] = []
      let at: number | null = null
      for (const line of out.split(/\r?\n/)) {
        const time = /pts_time:(-?[\d.]+)/.exec(line)
        if (time) {
          at = Number(time[1])
          continue
        }
        const score = /scene_score=([\d.]+)/.exec(line)
        if (score && at !== null) {
          frames.push([Math.max(0, start) + at, Number(score[1])])
          at = null
        }
      }
      if (!frames.length) return reject(new Error(code ? `The picture of this file could not be read. ${err.trim().split(/\r?\n/).pop() || ''}`.trim() : 'This file has no picture to look through.'))
      known.set(stamp, frames)
      while (known.size > KEEP) known.delete(known.keys().next().value as string)
      resolve(frames)
    })
  })
}
