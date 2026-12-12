// Fetches NSIS, the tool packaging/make-setup.mjs builds the setup program with, into dist/nsis/.
//
//   node packaging/get-nsis.mjs
//
// One download: nsis-3.10.zip, 2.4 MB, from the NSIS project's own files on SourceForge
// (nsis.sourceforge.io). On a network that inspects traffic, run it as:
//   node --use-system-ca packaging/get-nsis.mjs
// The file is only kept when it is the expected one: the sha256 below was taken from a download
// whose sha1 (22cf776b463c6c845444328341219167abf399dc) is the one SourceForge lists for it.
//
// NSIS is only needed to MAKE a setup program. The editor and the zip do not need it, and
// nothing of it is in the zip. What of it ends up in a setup program, and under which licence,
// is in packaging/THIRD-PARTY.txt.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const NSIS = {
  version: '3.10',
  file: 'nsis-3.10.zip',
  url: 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.10/nsis-3.10.zip',
  sha256: 'fcdce3229717a2a148e7cda0ab5bdb667f39d8fb33ede1da8dabc336bd5ad110'
}
export const NSIS_DIR = path.join(ROOT, 'dist', 'nsis')
export const MAKENSIS = path.join(NSIS_DIR, `nsis-${NSIS.version}`, 'makensis.exe')
const ZIP = path.join(NSIS_DIR, NSIS.file)

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/** '' when NSIS is here, unpacked from the expected file; else what is wrong, in words. */
export function nsisProblem() {
  if (!fs.existsSync(ZIP)) return `NSIS is not here (${path.relative(ROOT, ZIP)}).`
  const got = sha(ZIP)
  if (got !== NSIS.sha256) return `${path.relative(ROOT, ZIP)} is not the expected file (sha256 ${got}).`
  if (!fs.existsSync(MAKENSIS)) return `NSIS is here but not unpacked (${path.relative(ROOT, MAKENSIS)} is missing).`
  return ''
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fail = (m) => {
    console.error(`\nNot done: ${m}`)
    process.exit(1)
  }
  if (!nsisProblem()) {
    console.log(`Already here, and it is the expected file: ${MAKENSIS}`)
    process.exit(0)
  }
  if (!fs.existsSync(ZIP) || sha(ZIP) !== NSIS.sha256) {
    console.log(`Downloading ${NSIS.file} (2.4 MB) from the NSIS project on SourceForge ...`)
    const res = await fetch(NSIS.url)
    if (!res.ok) fail(`the download answered ${res.status} ${res.statusText}.`)
    const bytes = Buffer.from(await res.arrayBuffer())
    const got = crypto.createHash('sha256').update(bytes).digest('hex')
    if (got !== NSIS.sha256) fail(`what came is not the expected file.\n  expected: ${NSIS.sha256}\n  came:     ${got}`)
    fs.mkdirSync(NSIS_DIR, { recursive: true })
    fs.writeFileSync(ZIP, bytes)
    console.log(`  ${(bytes.length / 1e6).toFixed(1)} MB, sha256 ${got}`)
  }
  // unpacked with Windows' own tar, into the folder the zip itself names (nsis-<version>)
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  const r = spawnSync(tar, ['-xf', ZIP, '-C', NSIS_DIR], { stdio: ['ignore', 'ignore', 'inherit'] })
  if (r.status !== 0 || nsisProblem()) fail(`could not unpack it (${nsisProblem() || 'tar ended with ' + r.status}).`)
  console.log(`\nDone: ${MAKENSIS}`)
}
