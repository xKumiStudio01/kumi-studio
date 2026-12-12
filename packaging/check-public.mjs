// Is the editor's folder fit to be made public?  node packaging/check-public.mjs
//
// .gitignore is the one list of what is NOT public. Everything else is walked, and this refuses
// (exit 1, every find named) when a public file holds
//   - this PC's user name (as text, also inside pictures and other binary files),
//   - a path into somebody's user folder (C:\Users\<name>\...),
//   - one of the words in private/words.txt (names of people, companies, footage: that file is
//     itself private, so the public source never has to name what it must not contain),
//   - or when docs/ holds a picture the guide does not show.
// It cannot LOOK at a picture: a guide picture is looked at by a person before it goes in docs/.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/')

// ---- what is not public
if (!fs.existsSync(path.join(ROOT, '.gitignore'))) {
  console.error('There is no .gitignore: nothing says what is private. Nothing was checked.')
  process.exit(1)
}
const rules = fs
  .readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
const isPrivate = (r, isDir) =>
  rules.some((rule) => {
    if (rule.startsWith('*.')) return !isDir && r.toLowerCase().endsWith(rule.slice(1).toLowerCase())
    if (rule.startsWith('/')) {
      const p = rule.slice(1).replace(/\/$/, '')
      return r === p || r.startsWith(`${p}/`)
    }
    const name = rule.replace(/\/$/, '')
    return r.split('/').includes(name)
  })
const files = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name)
    const r = rel(f)
    if (e.name === '.git' || isPrivate(r, e.isDirectory())) continue
    if (e.isDirectory()) walk(f)
    else files.push(f)
  }
}
walk(ROOT)

// ---- what must not be in them
const user = os.userInfo().username.toLowerCase()
const wordsFile = path.join(ROOT, 'private', 'words.txt')
const words = fs.existsSync(wordsFile)
  ? fs.readFileSync(wordsFile, 'utf8').split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#'))
  : []
const NAMES_OK = new Set(['<name>', '<you>', 'me', 'you', 'public', '%username%'])
const TEXT = /\.(m?js|cjs|ts|tsx|json|md|txt|css|html|cmd|ps1|yml|yaml|svg|xml|cube|srt|vtt)$|^(license|\.gitignore|\.mcp\.json)$/i
const BIG = 50 * 1024 * 1024

const found = []
let bytes = 0
for (const f of files) {
  const r = rel(f)
  const size = fs.statSync(f).size
  bytes += size
  if (size > BIG) {
    found.push(`${r}: ${(size / 1048576).toFixed(0)} MB. GitHub refuses large files: fetch it per PC instead and add it to .gitignore.`)
    continue
  }
  const buf = fs.readFileSync(f)
  const plain = buf.toString('latin1').toLowerCase()
  const wide = `${buf.toString('utf16le')} ${buf.subarray(1).toString('utf16le')}`.toLowerCase()
  if (user.length >= 4 && (plain.includes(user) || wide.includes(user))) found.push(`${r}: holds this PC's user name`)
  if (r.toLowerCase().includes(user) && user.length >= 4) found.push(`${r}: its NAME holds this PC's user name`)
  for (const w of words) if (plain.includes(w) || r.toLowerCase().includes(w)) found.push(`${r}: holds a private word (line ${words.indexOf(w) + 1} of private/words.txt)`)
  if (TEXT.test(path.basename(f))) {
    for (const m of buf.toString('utf8').matchAll(/[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}([^\\/\s"'`)]+)/g)) {
      if (!NAMES_OK.has(m[1].toLowerCase())) found.push(`${r}: a path into a user folder (${m[0]})`)
    }
  }
}

// ---- docs/ is the guide's pictures and nothing else
const guide = fs.existsSync(path.join(ROOT, 'README.md')) ? fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') : ''
const shown = new Set([...guide.matchAll(/\bdocs\/([\w.-]+\.(?:png|jpe?g|gif|svg))/g)].map((m) => m[1]))
for (const f of files) {
  const r = rel(f)
  if (r.startsWith('docs/') && !shown.has(r.slice(5))) found.push(`${r}: the guide does not show it. Only the guide's pictures belong in docs/ (working pictures: private/).`)
}
for (const need of ['LICENSE', 'README.md', 'package.json']) if (!files.some((f) => rel(f) === need)) found.push(`${need} is missing from the public files`)

console.log(`${files.length} files, ${(bytes / 1048576).toFixed(1)} MB would be public${words.length ? '' : ' (no private/words.txt here: only the user name and paths were looked for)'}.`)
if (found.length) {
  console.error(`\nNOT fit to be made public, ${found.length} find(s):`)
  for (const l of [...new Set(found)]) console.error(`  - ${l}`)
  process.exit(1)
}
console.log('Nothing private found in them.')
