// Where the editor's own folder and its two helper programs are, worked out from where THIS file
// is. No suite names a place on one particular computer.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/')
export const FFMPEG = `${ROOT}/node_modules/ffmpeg-static/ffmpeg.exe`
// The editor's name, and the test copy's own data folder (the editor names its data folder
// after itself, so no suite writes that name down).
export const PRODUCT = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).productName
export const TEST_DATA = path.join(process.env.APPDATA || '', PRODUCT, 'test-3276')
export const FFPROBE = `${ROOT}/tools/ffprobe/ffprobe.exe` // (put there by packaging/get-ffprobe.mjs)
