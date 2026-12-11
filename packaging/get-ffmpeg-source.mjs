// Fetches the SOURCE CODE of the FFmpeg the editor ships, into dist/ffmpeg-source/.
//
//   node packaging/get-ffmpeg-source.mjs
//
// Why: ffmpeg.exe and ffprobe.exe in a copy are FFmpeg 6.1.1 under the GNU GPL version 3. Whoever
// passes those programs on must offer their source code from the same place. Pointing at
// ffmpeg.org is allowed, but then we answer for that page staying up; so the release archive is
// kept here and goes on the download page next to every zip of the editor. make-app refuses to
// write a zip while this file is missing or is not the expected one.
//
// One download: ffmpeg-6.1.1.tar.xz, about 10 MB, from ffmpeg.org.
// On a network that inspects traffic, run it as: node --use-system-ca packaging/get-ffmpeg-source.mjs
//
// This is FFmpeg's own source. The build also holds other people's libraries (x264, x265 and
// more): packaging/THIRD-PARTY.txt says where their versions are listed. Their sources are not
// in this archive.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The FFmpeg release the bundled programs were built from. If ffmpeg-static is ever updated,
 *  this changes with it (and get-ffprobe.mjs, and THIRD-PARTY.txt). */
export const FFMPEG_SOURCE = {
  version: '6.1.1',
  file: 'ffmpeg-6.1.1.tar.xz',
  url: 'https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz',
  // the release tag n6.1.1, which is the commit the build's own README names (e38092ef93)
  commit: 'e38092ef9395d7049f871ef4d5411eb410e283e0',
  sha256: '8684f4b00f94b85461884c3719382f1261f0d9eb3d59640a1f4ac0873616f968'
}
export const SOURCE_DIR = path.join(ROOT, 'dist', 'ffmpeg-source')
export const SOURCE_FILE = path.join(SOURCE_DIR, FFMPEG_SOURCE.file)

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/** '' when the archive is here and is the expected one, else what is wrong, in words. */
export function sourceProblem() {
  if (!fs.existsSync(SOURCE_FILE)) return `FFmpeg's source archive is not here (${path.relative(ROOT, SOURCE_FILE)}).`
  const got = sha(SOURCE_FILE)
  if (got !== FFMPEG_SOURCE.sha256) return `${path.relative(ROOT, SOURCE_FILE)} is not the expected file (sha256 ${got}).`
  return ''
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fail = (m) => {
    console.error(`\nNot done: ${m}`)
    process.exit(1)
  }
  if (!sourceProblem()) {
    console.log(`Already here, and it is the expected file: ${SOURCE_FILE}`)
    process.exit(0)
  }
  console.log(`Downloading ${FFMPEG_SOURCE.file} (about 10 MB) from ffmpeg.org ...`)
  const res = await fetch(FFMPEG_SOURCE.url)
  if (!res.ok) fail(`the download answered ${res.status} ${res.statusText}.`)
  const bytes = Buffer.from(await res.arrayBuffer())
  const got = crypto.createHash('sha256').update(bytes).digest('hex')
  if (got !== FFMPEG_SOURCE.sha256) fail(`what came is not the expected file.\n  expected: ${FFMPEG_SOURCE.sha256}\n  came:     ${got}`)
  // a folder of its own: nothing in the archive is unpacked or run here
  fs.mkdirSync(SOURCE_DIR, { recursive: true })
  fs.writeFileSync(SOURCE_FILE, bytes)
  console.log(`  ${(bytes.length / 1e6).toFixed(1)} MB, sha256 ${got}`)
  console.log(`\nDone: ${SOURCE_FILE}\nIt goes on the download page next to every zip of the editor.`)
}
