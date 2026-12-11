// A clip's whole colour change worked out as ONE table (a LUT), so the look can be saved as a
// .cube file and used on any clip, in any project, or in another program.
//
// What goes in, in the order the preview and the export apply it:
//   1. the clip's LUT files that are switched on, each at its strength (shared/lut.ts)
//   2. temperature / tint / exposure, then blacks and midtones, with the color wheels worked in
//      (gradeOf in shared/fx.ts)
//   3. brightness, contrast, saturation (the browser's filter maths; main/export.ts colorFilters)
// What cannot go in: anything that looks at more than one pixel (blur, sharpen) or at where a
// pixel is (a mask). A LUT only knows "this colour becomes that colour".
//
// The table is exact at its own entries. Between two entries a LUT is a straight mix, so a sharp
// bend in the look (a colour pushed all the way to white, say) is rounded off a little there:
// with 33 entries a side that is a step or two of 255 at the worst places, and nothing elsewhere.
import { gradeOf } from './fx'
import { PRODUCT } from './product'
import { cubeText, Lut, lutAt } from './lut'
import type { ClipColor } from './project'

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

// What one colour (r, g, b in 0..1) becomes. tables: the clip's LUTs that are on, in order.
export function lookAt(color: ClipColor | null | undefined, tables: { lut: Lut; amount: number }[], r: number, g: number, b: number): [number, number, number] {
  let c: [number, number, number] = [clamp01(r), clamp01(g), clamp01(b)]
  // 1. the LUT files
  for (const t of tables) {
    const a = clamp01(t.amount)
    if (!(a > 0)) continue
    const o = lutAt(t.lut, c[0], c[1], c[2])
    c = [clamp01(c[0] + (o[0] - c[0]) * a), clamp01(c[1] + (o[1] - c[1]) * a), clamp01(c[2] + (o[2] - c[2]) * a)]
  }
  if (!color) return c
  // 2. temperature, tint, exposure; blacks and midtones; the color wheels
  const gr = gradeOf(color)
  if (!gr.plain) c = c.map((v, i) => clamp01(gr.lift[i] + (1 - gr.lift[i]) * Math.pow(Math.min(1, gr.gain[i] * v), gr.exponent[i]))) as [number, number, number]
  // 3. brightness, contrast, saturation
  const B = Number.isFinite(color.brightness) ? color.brightness : 1
  const C = Number.isFinite(color.contrast) ? color.contrast : 1
  const S = Number.isFinite(color.saturation) ? color.saturation : 1
  if (B !== 1 || C !== 1) c = c.map((v) => clamp01((clamp01(v * B) - 0.5) * C + 0.5)) as [number, number, number]
  if (S !== 1) {
    const [lr, lg, lb] = [0.213, 0.715, 0.072]
    const [x, y, z] = c
    c = [
      clamp01((lr + (1 - lr) * S) * x + (lg - lg * S) * y + (lb - lb * S) * z),
      clamp01((lr - lr * S) * x + (lg + (1 - lg) * S) * y + (lb - lb * S) * z),
      clamp01((lr - lr * S) * x + (lg - lg * S) * y + (lb + (1 - lb) * S) * z)
    ]
  }
  return c
}

// The look as a table of `size` entries a side (33 is what most LUT files have).
export function bakeLut(color: ClipColor | null | undefined, tables: { lut: Lut; amount: number }[], size = 33): Lut {
  const N = Math.max(2, Math.round(size))
  const data = new Float32Array(N * N * N * 3)
  let k = 0
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const o = lookAt(color, tables, r / (N - 1), g / (N - 1), b / (N - 1))
        data[k++] = o[0]
        data[k++] = o[1]
        data[k++] = o[2]
      }
  return { size: N, data }
}

// The .cube file of a look: its name as the title, a line that says where it came from, the table.
export function lookFileText(name: string, lut: Lut, madeFrom = ''): string {
  const plain = (s: string) => s.replace(/[\r\n"]+/g, ' ').trim()
  return `TITLE "${plain(name)}"\n# Made with ${PRODUCT}${madeFrom ? ` from ${plain(madeFrom)}` : ''}\n${cubeText(lut, 1)}`
}
