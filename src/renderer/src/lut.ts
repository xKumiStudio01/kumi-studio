// LUT files in the preview (see shared/lut.ts for what a LUT is). The table comes from the main
// process, which keeps the library (main/luts.ts); here it is put on the graphics card and the
// clip's picture is run through it by a small WebGL program that does exactly what the export's
// ffmpeg filter does: the straight mix of the eight table entries around each colour, mixed with
// the untouched picture by the strength, and cut down to a whole step of 255.
import type { Lut } from '../../shared/lut'
import { setState } from './store'

type Entry = { state: 'loading' } | { state: 'missing' } | { state: 'ready'; lut: Lut; tex: WebGLTexture | null }
const cache = new Map<string, Entry>()
let ticks = 0
const changed = () => setState({ lutTick: ++ticks }) // (so the Clip tab and the banner draw again)
const keyOf = (name: string) => name.trim().toLowerCase()

// The table of a LUT, once it is here (null until then, and when it is not on this computer).
// Asking starts the fetch.
export function lutFor(name: string): Lut | null {
  const key = keyOf(name)
  const have = cache.get(key)
  if (have) return have.state === 'ready' ? have.lut : null
  cache.set(key, { state: 'loading' })
  window.api
    .readLut(name)
    .then((l) => {
      cache.set(key, l ? { state: 'ready', lut: { size: l.size, data: l.data instanceof Float32Array ? l.data : new Float32Array(l.data), title: l.title }, tex: null } : { state: 'missing' })
      changed()
    })
    .catch(() => {
      cache.set(key, { state: 'missing' })
      changed()
    })
  return null
}
export const lutState = (name: string): Entry['state'] | undefined => cache.get(keyOf(name))?.state
// The library changed (a LUT was added or removed, another project was opened): ask again.
export function forgetLuts(): void {
  for (const e of cache.values()) if (e.state === 'ready' && e.tex && gl) gl.deleteTexture(e.tex)
  cache.clear()
  changed()
}

// ---- the WebGL program ----
const VERT = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D src;
uniform sampler3D lut;
uniform int size;
uniform float amount;
in vec2 uv;
out vec4 color;
vec3 at(int x, int y, int z) { return texelFetch(lut, ivec3(x, y, z), 0).rgb; }
void main() {
  vec4 c = texture(src, vec2(uv.x, 1.0 - uv.y));
  vec3 rgb = clamp(c.rgb, 0.0, 1.0);
  vec3 p = rgb * float(size - 1);
  ivec3 a = ivec3(floor(p));
  ivec3 b = min(a + 1, ivec3(size - 1));
  vec3 f = p - vec3(a);
  vec3 c00 = mix(at(a.x, a.y, a.z), at(b.x, a.y, a.z), f.x);
  vec3 c10 = mix(at(a.x, b.y, a.z), at(b.x, b.y, a.z), f.x);
  vec3 c01 = mix(at(a.x, a.y, b.z), at(b.x, a.y, b.z), f.x);
  vec3 c11 = mix(at(a.x, b.y, b.z), at(b.x, b.y, b.z), f.x);
  vec3 look = mix(mix(c00, c10, f.y), mix(c01, c11, f.y), f.z);
  vec3 o = clamp(rgb + (look - rgb) * amount, 0.0, 1.0);
  // cut down to a whole step, as ffmpeg does (the quarter keeps the card's own rounding from moving it)
  o = (floor(o * 255.0 + 0.0001) + 0.25) / 255.0;
  color = vec4(o * c.a, c.a);
}`

let canvas: HTMLCanvasElement | null = null
let gl: WebGL2RenderingContext | null = null
let failed = false
let program: WebGLProgram | null = null
let srcTex: WebGLTexture | null = null
let uSize: WebGLUniformLocation | null = null
let uAmount: WebGLUniformLocation | null = null

function start(): WebGL2RenderingContext | null {
  if (gl || failed) return gl
  canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 16
  const g = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
  if (!g) {
    failed = true
    return null
  }
  const shader = (type: number, text: string) => {
    const s = g.createShader(type)!
    g.shaderSource(s, text)
    g.compileShader(s)
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) || 'shader')
    return s
  }
  try {
    const p = g.createProgram()!
    g.attachShader(p, shader(g.VERTEX_SHADER, VERT))
    g.attachShader(p, shader(g.FRAGMENT_SHADER, FRAG))
    g.linkProgram(p)
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || 'link')
    g.useProgram(p)
    g.uniform1i(g.getUniformLocation(p, 'src'), 0)
    g.uniform1i(g.getUniformLocation(p, 'lut'), 1)
    uSize = g.getUniformLocation(p, 'size')
    uAmount = g.getUniformLocation(p, 'amount')
    program = p
  } catch (e) {
    console.error('The LUT preview could not start:', e)
    failed = true
    return null
  }
  srcTex = g.createTexture()
  g.activeTexture(g.TEXTURE0)
  g.bindTexture(g.TEXTURE_2D, srcTex)
  for (const [k, v] of [
    [g.TEXTURE_MIN_FILTER, g.NEAREST],
    [g.TEXTURE_MAG_FILTER, g.NEAREST],
    [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
    [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]
  ])
    g.texParameteri(g.TEXTURE_2D, k, v)
  g.disable(g.BLEND)
  // the graphics card can drop everything it holds (a driver restart, the computer waking up): start again then
  canvas.addEventListener('webglcontextlost', () => {
    gl = null
    program = null
    srcTex = null
    for (const e of cache.values()) if (e.state === 'ready') e.tex = null
  })
  gl = g
  return g
}

function tableTexture(g: WebGL2RenderingContext, e: Extract<Entry, { state: 'ready' }>): WebGLTexture {
  if (e.tex) return e.tex
  const t = g.createTexture()!
  g.activeTexture(g.TEXTURE1)
  g.bindTexture(g.TEXTURE_3D, t)
  g.pixelStorei(g.UNPACK_ALIGNMENT, 1)
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false)
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  const N = e.lut.size
  g.texImage3D(g.TEXTURE_3D, 0, g.RGB32F, N, N, N, 0, g.RGB, g.FLOAT, e.lut.data)
  for (const [k, v] of [
    [g.TEXTURE_MIN_FILTER, g.NEAREST],
    [g.TEXTURE_MAG_FILTER, g.NEAREST],
    [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
    [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
    [g.TEXTURE_WRAP_R, g.CLAMP_TO_EDGE]
  ])
    g.texParameteri(g.TEXTURE_3D, k, v)
  e.tex = t
  return t
}

// spare canvases (they keep their size between frames): the piece as it goes in, and as it comes out
const pool: HTMLCanvasElement[] = []
function sheet(i: number, w: number, h: number): HTMLCanvasElement {
  while (pool.length <= i) pool.push(document.createElement('canvas'))
  const s = pool[i]
  if (s.width !== w || s.height !== h) {
    s.width = w
    s.height = h
  } else s.getContext('2d')!.clearRect(0, 0, w, h)
  return s
}

// The part (sx, sy, sw, sh) of a picture put through a LUT at a strength (0..1), at its own size.
// slot: which pair of spare canvases to use. Returns null when there is nothing to do or the
// table is not here (yet): the picture then shows as it is.
export function lutPass(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, name: string, amount: number, slot = 0): HTMLCanvasElement | null {
  if (!(amount > 0)) return null
  lutFor(name)
  const e = cache.get(keyOf(name))
  if (!e || e.state !== 'ready') return null
  const g = start()
  if (!g || !canvas) return null
  const w = Math.max(2, Math.round(sw))
  const h = Math.max(2, Math.round(sh))
  // the piece itself, drawn the way every other clip is drawn (so its colours are exactly the same going in)
  const a = sheet(slot * 2, w, h)
  a.getContext('2d')!.drawImage(src, sx, sy, sw, sh, 0, 0, w, h)
  // the WebGL canvas only ever grows: a smaller piece is drawn into its bottom-left corner
  if (canvas.width < w || canvas.height < h) {
    canvas.width = Math.max(canvas.width, w)
    canvas.height = Math.max(canvas.height, h)
  }
  g.useProgram(program)
  g.viewport(0, 0, w, h)
  g.activeTexture(g.TEXTURE0)
  g.bindTexture(g.TEXTURE_2D, srcTex)
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false)
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, a)
  const table = tableTexture(g, e)
  g.activeTexture(g.TEXTURE1)
  g.bindTexture(g.TEXTURE_3D, table)
  g.uniform1i(uSize, e.lut.size)
  g.uniform1f(uAmount, Math.min(1, amount))
  g.clearColor(0, 0, 0, 0)
  g.clear(g.COLOR_BUFFER_BIT)
  g.drawArrays(g.TRIANGLES, 0, 3)
  const out = sheet(slot * 2 + 1, w, h)
  out.getContext('2d')!.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h)
  return out
}
