// LUT files: a ready-made colour look in a small text file (.cube). A LUT is a table that says,
// for a grid of colours, what each one becomes; the colours in between are worked out from their
// eight neighbours in the table. Camera makers hand them out (to turn flat "log" footage into
// normal colour) and so do colourists (a film look, teal and orange ...).
//
// One LUT per clip (or adjustment layer), with a strength: clip.color.lut is its name in the
// library, clip.color.lutAmount how strongly it shows (1 = fully). It is applied to the clip's
// own picture after sharpen / blur and BEFORE the colour sliders, so the sliders work on the
// converted picture.
//
// The same maths in the preview (a WebGL pass, renderer/lut.ts) and in the export (ffmpeg's
// lut3d with interp=trilinear, fed a tidy copy of the table written by cubeText): the value
// between table entries is the straight mix of the eight around it, and the result is cut down
// to a whole step of 255 (not rounded), which is what ffmpeg does.
export interface Lut {
  size: number // entries along each of red, green and blue
  data: Float32Array // size^3 colours of three numbers; red runs fastest, then green, then blue
  title?: string
}
export const LUT_MAX_SIZE = 65
export const LUT_AMOUNT_DEFAULT = 1

// The name a LUT goes by: its file name without the ending, with nothing a file name cannot have.
export const cleanLutName = (name: string): string =>
  String(name || '')
    .replace(/\.cube$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)

// How strongly a LUT shows: 0..1 (missing = fully).
export const lutAmountOf = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : LUT_AMOUNT_DEFAULT)

// Read a .cube file. Throws an Error that says in plain words what is wrong with it.
export function parseCube(text: string): Lut {
  let size = 0
  let title = ''
  let min = [0, 0, 0]
  let max = [1, 1, 1]
  const lines = String(text || '').replace(/^﻿/, '').split(/\r\n|\r|\n/)
  let data: Float32Array | null = null
  let n = 0
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line[0] === '#') continue
    const c = line.charCodeAt(0)
    if ((c >= 48 && c <= 57) || c === 45 || c === 46 || c === 43) {
      // three numbers: one colour of the table
      if (!size) throw new Error('This file has colours before it says how big its table is (the line LUT_3D_SIZE is missing).')
      if (!data) data = new Float32Array(size * size * size * 3)
      const parts = line.split(/\s+/)
      if (parts.length < 3) throw new Error(`A line of this file does not hold three numbers: "${line.slice(0, 40)}"`)
      if (n >= data.length) throw new Error(`This file says its table is ${size} × ${size} × ${size} but holds more colours than that.`)
      for (let i = 0; i < 3; i++) {
        const v = Number(parts[i])
        if (!isFinite(v)) throw new Error(`A line of this file does not hold three numbers: "${line.slice(0, 40)}"`)
        data[n++] = v
      }
      continue
    }
    const key = line.split(/\s+/)[0].toUpperCase()
    const rest = line.slice(key.length).trim()
    if (key === 'TITLE') title = rest.replace(/^"|"$/g, '').trim()
    else if (key === 'LUT_3D_SIZE') {
      size = Math.round(Number(rest))
      if (!(size >= 2)) throw new Error('This file does not say how big its table is (LUT_3D_SIZE).')
      if (size > LUT_MAX_SIZE) throw new Error(`This LUT is bigger than the editor takes (${size} entries a side; the most is ${LUT_MAX_SIZE}). Most programs can save it smaller, as 33.`)
    } else if (key === 'LUT_1D_SIZE') throw new Error('This file is a 1D LUT (one curve for each colour). The editor takes 3D LUTs, the usual kind of .cube file.')
    else if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      const v = rest.split(/\s+/).map(Number)
      if (v.length >= 3 && v.every((x) => isFinite(x))) {
        if (key === 'DOMAIN_MIN') min = v.slice(0, 3)
        else max = v.slice(0, 3)
      }
    } else if (key === 'LUT_3D_INPUT_RANGE') {
      const v = rest.split(/\s+/).map(Number)
      if (v.length >= 2 && v.every((x) => isFinite(x))) {
        min = [v[0], v[0], v[0]]
        max = [v[1], v[1], v[1]]
      }
    }
    // (any other line that starts with a word is a setting this editor does not need)
  }
  if (!size) throw new Error('This does not look like a LUT file: it has no table size (LUT_3D_SIZE).')
  if (!data || n !== size * size * size * 3) throw new Error(`This file says its table is ${size} × ${size} × ${size} (${size * size * size} colours) but holds ${Math.floor(n / 3)}.`)
  let lut: Lut = { size, data, ...(title ? { title } : {}) }
  // a table made for another range of input than 0..1 is worked out again for 0..1
  if (min.some((v) => v !== 0) || max.some((v) => v !== 1)) {
    if (max.some((v, i) => !(v > min[i]))) throw new Error('This LUT has an input range that makes no sense (DOMAIN_MIN is not below DOMAIN_MAX).')
    const out = new Float32Array(data.length)
    let k = 0
    for (let b = 0; b < size; b++)
      for (let g = 0; g < size; g++)
        for (let r = 0; r < size; r++) {
          const at = (v: number, i: number) => (v / (size - 1) - min[i]) / (max[i] - min[i])
          const [x, y, z] = lutAt(lut, at(r, 0), at(g, 1), at(b, 2))
          out[k++] = x
          out[k++] = y
          out[k++] = z
        }
    lut = { ...lut, data: out }
  }
  return lut
}

// What the table makes of one colour (r, g, b in 0..1): the mix of the eight entries around it.
export function lutAt(lut: Lut, r: number, g: number, b: number): [number, number, number] {
  const N = lut.size
  const d = lut.data
  const pos = (v: number) => Math.max(0, Math.min(N - 1, v * (N - 1)))
  const x = pos(r)
  const y = pos(g)
  const z = pos(b)
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const z0 = Math.floor(z)
  const x1 = Math.min(N - 1, x0 + 1)
  const y1 = Math.min(N - 1, y0 + 1)
  const z1 = Math.min(N - 1, z0 + 1)
  const fx = x - x0
  const fy = y - y0
  const fz = z - z0
  const out: [number, number, number] = [0, 0, 0]
  for (let ch = 0; ch < 3; ch++) {
    const v = (i: number, j: number, k: number) => d[(i + j * N + k * N * N) * 3 + ch]
    const c00 = v(x0, y0, z0) + (v(x1, y0, z0) - v(x0, y0, z0)) * fx
    const c10 = v(x0, y1, z0) + (v(x1, y1, z0) - v(x0, y1, z0)) * fx
    const c01 = v(x0, y0, z1) + (v(x1, y0, z1) - v(x0, y0, z1)) * fx
    const c11 = v(x0, y1, z1) + (v(x1, y1, z1) - v(x0, y1, z1)) * fx
    const c0 = c00 + (c10 - c00) * fy
    const c1 = c01 + (c11 - c01) * fy
    out[ch] = c0 + (c1 - c0) * fz
  }
  return out
}

// What a pixel (whole numbers 0..255) becomes with this LUT at this strength: the preview's and
// the export's answer, to the step.
export function lutPixel(lut: Lut, r: number, g: number, b: number, amount = 1): [number, number, number] {
  const c = [r / 255, g / 255, b / 255]
  const t = lutAt(lut, c[0], c[1], c[2])
  return [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.floor((c[i] + (t[i] - c[i]) * amount) * 255 + 1e-4)))) as [number, number, number]
}

// The table as a tidy .cube file, with the strength worked in: every entry is moved that far
// from "no change" towards the look. (The value between entries is a straight mix, so this gives
// exactly the picture mixed with its LUT version at that strength.)
export function cubeText(lut: Lut, amount = 1): string {
  const N = lut.size
  const a = Math.max(0, Math.min(1, amount))
  const lines: string[] = [`LUT_3D_SIZE ${N}`]
  let k = 0
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const id = [r / (N - 1), g / (N - 1), b / (N - 1)]
        const v = [0, 1, 2].map((i) => id[i] + (lut.data[k + i] - id[i]) * a)
        lines.push(`${v[0].toFixed(8)} ${v[1].toFixed(8)} ${v[2].toFixed(8)}`)
        k += 3
      }
  return lines.join('\n') + '\n'
}
