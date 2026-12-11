// Puts the editor's own icon and name into the program file (Electron's electron.exe under the
// editor's name). Windows shows both wherever the program appears: the file in Explorer, the
// taskbar, Task Manager, "Open with". Without this the copy calls itself "Electron" there and
// wears Electron's icon.
//
// No tool is downloaded for it: a Windows program keeps its icons and its name in a part of the
// file called the resources (the section ".rsrc"), in a format that is written down by
// Microsoft ("PE Format", the ".rsrc Section"). This file reads that part, swaps the icons and
// the words, and writes it back. Everything else in the program stays byte for byte as it was:
//   - only ".rsrc" is rewritten; the sections before it are not touched at all;
//   - when the new resources need more room, the one section after it (".reloc", which the
//     file itself points to in one place) moves along; with any other layout this REFUSES
//     in words rather than guess;
//   - every other resource (the cursors, the manifest) is carried over unchanged, and the
//     result is read back and compared before the file takes the old one's place.
// A program that is signed is refused: changing it would break the signature, and that is a
// decision for a person. (Electron's own electron.exe is not signed.)
import crypto from 'node:crypto'
import fs from 'node:fs'

const RT_ICON = 3
const RT_GROUP_ICON = 14
const RT_VERSION = 16
const up = (n, a) => Math.ceil(n / a) * a

// ---- the file's own layout
function layoutOf(b) {
  if (b.length < 0x40 || b.readUInt16LE(0) !== 0x5a4d) throw new Error('this is not a Windows program file')
  const pe = b.readUInt32LE(0x3c)
  if (pe + 264 > b.length || b.readUInt32LE(pe) !== 0x4550) throw new Error('this is not a Windows program file')
  const opt = pe + 24
  if (b.readUInt16LE(opt) !== 0x20b) throw new Error('only 64-bit Windows programs can be given a name and an icon here')
  const count = b.readUInt16LE(pe + 6)
  const table = opt + b.readUInt16LE(pe + 20)
  const dirs = opt + 112
  if (b.readUInt32LE(opt + 108) < 7) throw new Error('the program file has no resources')
  const sections = []
  for (let i = 0; i < count; i++) {
    const at = table + i * 40
    sections.push({ at, name: b.toString('latin1', at, at + 8).replace(/\0+$/, ''), vsize: b.readUInt32LE(at + 8), rva: b.readUInt32LE(at + 12), rawSize: b.readUInt32LE(at + 16), raw: b.readUInt32LE(at + 20) })
  }
  const res = { rva: b.readUInt32LE(dirs + 16), size: b.readUInt32LE(dirs + 20) }
  const index = sections.findIndex((s) => s.rva === res.rva)
  if (!res.rva || index < 0) throw new Error('the program file keeps its resources in a way this does not know')
  return { pe, opt, dirs, sections, index, res, fileAlign: b.readUInt32LE(opt + 36), sectAlign: b.readUInt32LE(opt + 32), cert: { off: b.readUInt32LE(dirs + 32), size: b.readUInt32LE(dirs + 36) } }
}

// ---- the resources: a tree three deep (kind, name, language), with the bytes at the leaves
function readTree(b, L) {
  const s = L.sections[L.index]
  const base = s.raw
  const fileOf = (rva) => {
    const sec = L.sections.find((x) => rva >= x.rva && rva < x.rva + Math.max(x.vsize, x.rawSize))
    if (!sec) throw new Error('a resource points outside the program file')
    return sec.raw + (rva - sec.rva)
  }
  const nameAt = (o) => {
    const p = base + o
    return b.toString('utf16le', p + 2, p + 2 + b.readUInt16LE(p) * 2)
  }
  let step = 8
  const dir = (off, depth) => {
    if (depth > 3) throw new Error('the resources are nested deeper than Windows allows')
    const at = base + off
    const out = { head: Buffer.from(b.subarray(at, at + 12)), entries: [] }
    const n = b.readUInt16LE(at + 12) + b.readUInt16LE(at + 14)
    for (let i = 0; i < n; i++) {
      const e = at + 16 + i * 8
      const name = b.readUInt32LE(e)
      const to = b.readUInt32LE(e + 4)
      const key = name >= 0x80000000 ? nameAt(name - 0x80000000) : name
      if (to >= 0x80000000) out.entries.push({ key, dir: dir(to - 0x80000000, depth + 1) })
      else {
        const d = base + to
        const rva = b.readUInt32LE(d)
        const size = b.readUInt32LE(d + 4)
        if (rva % 8) step = 4
        const f = fileOf(rva)
        out.entries.push({ key, data: Buffer.from(b.subarray(f, f + size)), codePage: b.readUInt32LE(d + 8) })
      }
    }
    return out
  }
  const root = dir(0, 0)
  return { root, step }
}

function writeTree(root, rva, step) {
  const dirs = []
  const names = []
  const leaves = []
  const queue = [root]
  while (queue.length) {
    const d = queue.shift()
    dirs.push(d)
    for (const e of d.entries) {
      if (typeof e.key === 'string') names.push(e)
      if (e.dir) queue.push(e.dir)
      else leaves.push(e)
    }
  }
  let at = 0
  for (const d of dirs) {
    d.at = at
    at += 16 + d.entries.length * 8
  }
  for (const e of names) {
    e.nameAt = at
    at += 2 + e.key.length * 2
  }
  at = up(at, 4)
  for (const e of leaves) {
    e.entryAt = at
    at += 16
  }
  for (const e of leaves) {
    at = up(at, step)
    e.dataAt = at
    at += e.data.length
  }
  const out = Buffer.alloc(at)
  for (const d of dirs) {
    d.head.copy(out, d.at)
    out.writeUInt16LE(d.entries.filter((e) => typeof e.key === 'string').length, d.at + 12)
    out.writeUInt16LE(d.entries.filter((e) => typeof e.key !== 'string').length, d.at + 14)
    d.entries.forEach((e, i) => {
      const p = d.at + 16 + i * 8
      out.writeUInt32LE(typeof e.key === 'string' ? 0x80000000 + e.nameAt : e.key, p)
      out.writeUInt32LE(e.dir ? 0x80000000 + e.dir.at : e.entryAt, p + 4)
    })
  }
  for (const e of names) {
    out.writeUInt16LE(e.key.length, e.nameAt)
    out.write(e.key, e.nameAt + 2, 'utf16le')
  }
  for (const e of leaves) {
    out.writeUInt32LE(rva + e.dataAt, e.entryAt)
    out.writeUInt32LE(e.data.length, e.entryAt + 4)
    out.writeUInt32LE(e.codePage || 0, e.entryAt + 8)
    e.data.copy(out, e.dataAt)
  }
  return out
}

// every resource as one flat list: [{ path: [kind, name, language], data }]
function flat(root) {
  const out = []
  const walk = (d, path) => {
    for (const e of d.entries) e.dir ? walk(e.dir, path.concat(e.key)) : out.push({ path: path.concat(e.key), data: e.data })
  }
  walk(root, [])
  return out
}
const kindOf = (root, kind) => root.entries.find((e) => e.key === kind)

// ---- the block of words Windows shows about a program (its "version information")
function readWords(buf) {
  const node = (o) => {
    const len = buf.readUInt16LE(o)
    const vlen = buf.readUInt16LE(o + 2)
    const type = buf.readUInt16LE(o + 4)
    const end = o + len
    if (len < 6 || end > buf.length) throw new Error('the program file describes itself in a way this cannot read')
    let p = o + 6
    let key = ''
    while (p + 1 < end && buf.readUInt16LE(p)) {
      key += String.fromCharCode(buf.readUInt16LE(p))
      p += 2
    }
    p = up(p + 2, 4)
    let value = null
    if (vlen) {
      const bytes = Math.min(type === 1 ? vlen * 2 : vlen, end - p)
      value = type === 1 ? buf.toString('utf16le', p, p + bytes).replace(/\0+$/, '') : Buffer.from(buf.subarray(p, p + bytes))
      p = up(p + bytes, 4)
    }
    const children = []
    while (p + 6 <= end) {
      const c = node(p)
      children.push(c)
      p = up(p + c.len, 4)
    }
    return { key, type, value, children, len }
  }
  return node(0)
}

function writeWords(n) {
  const key = Buffer.from(n.key + '\0', 'utf16le')
  let value = Buffer.alloc(0)
  let vlen = 0
  if (typeof n.value === 'string') {
    value = Buffer.from(n.value + '\0', 'utf16le')
    vlen = n.value.length + 1
  } else if (n.value) {
    value = n.value
    vlen = value.length
  }
  const parts = [Buffer.alloc(6), key]
  let at = 6 + key.length
  const pad = () => {
    const to = up(at, 4)
    if (to > at) parts.push(Buffer.alloc(to - at))
    at = to
  }
  pad()
  if (value.length) {
    parts.push(value)
    at += value.length
  }
  for (const c of n.children) {
    pad()
    const child = writeWords(c)
    parts.push(child)
    at += child.length
  }
  const out = Buffer.concat(parts)
  out.writeUInt16LE(out.length, 0)
  out.writeUInt16LE(vlen, 2)
  out.writeUInt16LE(n.type, 4)
  return out
}

const stringsOf = (words) => {
  const table = words.children.find((c) => c.key === 'StringFileInfo')?.children[0]
  return table ? Object.fromEntries(table.children.map((c) => [c.key, c.value ?? ''])) : {}
}
const fourOf = (version) => {
  const n = String(version || '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0)
  return [n[0] || 0, n[1] || 0, n[2] || 0, n[3] || 0].map((x) => Math.min(x, 65535))
}

function newWords(old, strings, version) {
  const words = readWords(old)
  const table = words.children.find((c) => c.key === 'StringFileInfo')?.children[0]
  if (!table || !Buffer.isBuffer(words.value) || words.value.length < 24) throw new Error('the program file describes itself in a way this cannot change')
  for (const [key, value] of Object.entries(strings)) {
    const have = table.children.find((c) => c.key === key)
    if (have) have.value = String(value)
    else {
      table.children.push({ key, type: 1, value: String(value), children: [] })
      table.children.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    }
  }
  if (version) {
    const [a, b, c, d] = fourOf(version)
    for (const at of [8, 16]) {
      words.value.writeUInt32LE(a * 65536 + b, at) // (the number twice: the file's, then the product's)
      words.value.writeUInt32LE(c * 65536 + d, at + 4)
    }
  }
  return writeWords(words)
}

// ---- an .ico file's pictures
function picturesOf(ico) {
  if (ico.length < 6 || ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1) throw new Error('the icon is not an .ico file')
  const n = ico.readUInt16LE(4)
  const out = []
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16
    const size = ico.readUInt32LE(e + 8)
    const at = ico.readUInt32LE(e + 12)
    if (at + size > ico.length) throw new Error('the icon file is cut short')
    out.push({ head: Buffer.from(ico.subarray(e, e + 12)), data: Buffer.from(ico.subarray(at, at + size)) })
  }
  if (!out.length) throw new Error('the icon file holds no picture')
  return out
}

function describe(b) {
  const L = layoutOf(b)
  const { root } = readTree(b, L)
  const all = flat(root)
  const group = all.find((r) => r.path[0] === RT_GROUP_ICON)
  const icons = []
  if (group) {
    for (let i = 0; i < group.data.readUInt16LE(4); i++) {
      const e = 6 + i * 14
      const id = group.data.readUInt16LE(e + 12)
      const pic = all.find((r) => r.path[0] === RT_ICON && r.path[1] === id)
      icons.push({ size: group.data[e] || 256, bytes: group.data.readUInt32LE(e + 8), there: !!pic && pic.data.length === group.data.readUInt32LE(e + 8), png: !!pic && pic.data.readUInt32BE(0) === 0x89504e47, print: pic ? crypto.createHash('sha1').update(pic.data).digest('hex') : '' })
    }
  }
  const version = all.find((r) => r.path[0] === RT_VERSION)
  const words = version ? readWords(version.data) : null
  const fixed = words && Buffer.isBuffer(words.value) && words.value.length >= 16 ? words.value : null
  return {
    icons,
    strings: words ? stringsOf(words) : {},
    number: fixed ? [fixed.readUInt32LE(8) >>> 16, fixed.readUInt32LE(8) & 65535, fixed.readUInt32LE(12) >>> 16, fixed.readUInt32LE(12) & 65535].join('.') : '',
    signed: L.cert.size > 0,
    others: all.filter((r) => ![RT_ICON, RT_GROUP_ICON, RT_VERSION].includes(r.path[0])),
    layout: L
  }
}

/**
 * What a program file says about itself: its icon's sizes, its name and the other words, plus
 * (for checking) every OTHER resource by kind / name / language with a fingerprint of its bytes,
 * and where in the file the resources are.
 */
export function exeLook(file) {
  const d = describe(fs.readFileSync(file))
  const s = d.layout.sections[d.layout.index]
  return {
    icons: d.icons,
    strings: d.strings,
    number: d.number,
    signed: d.signed,
    others: d.others.map((r) => `${r.path.join('/')} ${r.data.length} ${crypto.createHash('sha1').update(r.data).digest('hex')}`),
    at: { program: d.layout.sections[0].raw, resources: s.raw, room: s.rawSize }
  }
}

/**
 * Gives a program file an icon and words of its own.
 *   ico      the bytes of an .ico file
 *   strings  the words to set, by their Windows names (FileDescription, ProductName, ...)
 *   version  "1.2.3": the number Windows shows as the file's and the product's version
 * Returns what was written. Throws, in words, when the file is not one it can change safely;
 * the file is then exactly as it was.
 */
export function setExeLook(file, { ico, strings = {}, version = '' }) {
  const b = fs.readFileSync(file)
  const L = layoutOf(b)
  if (L.cert.size) throw new Error('the program file is signed. Giving it another icon would break the signature, so this stops here')
  const s = L.sections[L.index]
  const { root, step } = readTree(b, L)
  const before = flat(root)

  // the icons: the first group of icons is the one Windows shows for the file
  const groupKind = kindOf(root, RT_GROUP_ICON)
  const iconKind = kindOf(root, RT_ICON)
  const wordsKind = kindOf(root, RT_VERSION)
  const groupLeaf = groupKind?.dir.entries[0]?.dir?.entries[0]
  const wordsLeaf = wordsKind?.dir.entries[0]?.dir?.entries[0]
  if (!groupLeaf || !iconKind || !wordsLeaf) throw new Error('the program file has no icon or no name of its own to replace')
  if (groupKind.dir.entries.length !== 1) throw new Error('the program file has more than one set of icons: this only knows how to replace one')
  const language = groupKind.dir.entries[0].dir.entries[0].key
  const pictures = picturesOf(ico)
  const group = Buffer.alloc(6 + 14 * pictures.length)
  group.writeUInt16LE(1, 2)
  group.writeUInt16LE(pictures.length, 4)
  const head = iconKind.dir.entries[0]?.dir.head ?? Buffer.alloc(12)
  iconKind.dir.entries = pictures.map((p, i) => {
    p.head.copy(group, 6 + i * 14) // (width, height, colours, planes, bits, size: the same twelve bytes as in an .ico)
    group.writeUInt16LE(i + 1, 6 + i * 14 + 12)
    return { key: i + 1, dir: { head: Buffer.from(head), entries: [{ key: language, data: p.data, codePage: groupLeaf.codePage }] } }
  })
  groupLeaf.data = group
  wordsLeaf.data = newWords(wordsLeaf.data, strings, version)

  // the new resources, and where they go
  const bytes = writeTree(root, s.rva, step)
  const rawSize = Math.max(s.rawSize, up(bytes.length, L.fileAlign))
  const grow = rawSize - s.rawSize
  const after = L.sections.slice(L.index + 1)
  const next = after[0]
  const move = next ? Math.max(0, up(s.rva + bytes.length, L.sectAlign) - next.rva) : 0
  if (grow || move) {
    // the rest of the file moves: only allowed when all that follows is the one part the file
    // itself keeps track of
    if (after.length !== 1 || next.name !== '.reloc') throw new Error(`the new icon needs ${bytes.length - s.rawSize} bytes more than the program file has room for, and its layout is not one this can make room in`)
    if (b.readUInt32LE(L.pe + 12) || next.raw !== s.raw + s.rawSize) throw new Error('the program file is laid out in a way this cannot make room in')
    const dbg = { rva: b.readUInt32LE(L.dirs + 48), size: b.readUInt32LE(L.dirs + 52) }
    if (dbg.rva && dbg.rva >= s.rva) throw new Error('the program file is laid out in a way this cannot make room in')
  }
  const out = Buffer.concat([b.subarray(0, s.raw), bytes, Buffer.alloc(rawSize - bytes.length), b.subarray(s.raw + s.rawSize)])
  out.writeUInt32LE(bytes.length, s.at + 8)
  out.writeUInt32LE(rawSize, s.at + 16)
  out.writeUInt32LE(bytes.length, L.dirs + 20)
  out.writeUInt32LE(0, L.opt + 64) // (the checksum: Windows does not ask for one in a program, and Electron's is 0 too)
  if (grow || move) {
    out.writeUInt32LE(next.rva + move, next.at + 12)
    out.writeUInt32LE(next.raw + grow, next.at + 20)
    const reloc = b.readUInt32LE(L.dirs + 40)
    if (reloc >= next.rva && reloc < next.rva + next.vsize) out.writeUInt32LE(reloc + move, L.dirs + 40)
    out.writeUInt32LE(up(next.rva + move + next.vsize, L.sectAlign), L.opt + 56) // the size of the whole program in memory
    out.writeUInt32LE(b.readUInt32LE(L.opt + 8) + grow, L.opt + 8)
  }

  // read it back before it takes the old file's place
  const now = describe(out)
  const same = (a, c) => a.length === c.length && a.every((r, i) => String(r.path) === String(c[i].path) && r.data.equals(c[i].data))
  const kept = (list) => list.filter((r) => ![RT_ICON, RT_GROUP_ICON, RT_VERSION].includes(r.path[0]))
  if (!same(kept(before), now.others)) throw new Error('the other resources did not come through unchanged: nothing was written')
  if (now.icons.length !== pictures.length || now.icons.some((i) => !i.there)) throw new Error('the icon did not come through: nothing was written')
  for (const [key, value] of Object.entries(strings)) if (now.strings[key] !== String(value)) throw new Error(`"${key}" did not come through: nothing was written`)
  if (!out.subarray(0x40, s.raw).subarray(L.sections[0].raw - 0x40).equals(b.subarray(L.sections[0].raw, s.raw))) throw new Error('the program itself changed: nothing was written')
  if (!out.subarray(s.raw + rawSize).equals(b.subarray(s.raw + s.rawSize))) throw new Error('the end of the program changed: nothing was written')

  const tmp = file + '.new'
  fs.writeFileSync(tmp, out)
  fs.renameSync(tmp, file)
  return { icons: now.icons.map((i) => i.size), strings: now.strings, number: now.number, bytes: bytes.length, grew: grow, moved: move }
}
