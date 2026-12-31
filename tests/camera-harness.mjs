import { ROOT, FFMPEG } from './paths.mjs'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCR = (process.env.VEDIT_TEST_OUT || path.join(os.tmpdir(), 'vedit-tests')).split(path.sep).join('/')
const OUT = `${SCR}/camera`
fs.mkdirSync(OUT, { recursive: true })
const info = () => JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', 'bridge-3276.json'), 'utf8'))
const base = 'http://127.0.0.1:3276'
const hdr = () => ({ Authorization: `Bearer ${info().token}`, 'Content-Type': 'application/json' })
const get = async (r) => (await fetch(base + r, { headers: hdr() })).json()
const post = async (r, body) => {
  const res = await fetch(base + r, { method: 'POST', headers: hdr(), body: JSON.stringify(body) })
  const j = await res.json()
  if (!res.ok) throw new Error(`${r}: ${j.error}`)
  return j
}
const act = (name, args) => post('/action', { name, args }).then((r) => r.result)
const evaluate = (code) => post('/eval', { code }).then((r) => r.result)
const input = (events) => post('/input', { events })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
}
const refused = async (name, args) => {
  try {
    await act(name, args)
    return ''
  } catch (e) {
    return String(e.message || e).replace(/error/gi, 'refusal')
  }
}
const state = async () => (await get('/state')).project
const W=640
const psnr = (a, b) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : NaN
}
const shotOf = async (name) => {
  const f = await get(`/screenshot?max=1600&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.png`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
}
const previewFile = async (T, name) => {
  const f = await get(`/frame?time=${T}&max=${W}&dir=${encodeURIComponent(OUT)}`)
  const file = `${OUT}/${name}.jpg`
  fs.rmSync(file, { force: true })
  fs.renameSync(f.path, file)
  return file
}
const exportFile = (video, n, name) => {
  const to = `${OUT}/${name}.png`
  execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', video, '-vf', `select='eq(n,${n})'`, '-frames:v', '1', to])
  return to
}
const drag = async (from, to, mods = []) => {
  const mid = { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) }
  const move = (q) => ({ type: 'mouseMove', x: q.x, y: q.y, button: 'left', modifiers: [...mods, 'leftButtonDown'] })
  // (the last move is sent twice: if the real mouse crosses the test window in between, the last word is still this spot)
  await input([{ type: 'mouseMove', x: from.x, y: from.y }, { type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 60 }, move(mid), { wait: 60 }, move(to), { wait: 80 }, move(to), { wait: 60 }, { type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1, modifiers: mods }, { wait: 220 }])
}

export {act,get,evaluate,state,input,check,refused,psnr,previewFile,exportFile,shotOf,drag,sleep,fails,OUT}
