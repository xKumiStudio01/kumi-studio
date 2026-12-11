// Blend modes: how a clip's picture is mixed with what is under it. Plain data on the clip
// (clip.blend; missing = normal). The preview uses the browser's own blend operations, the export
// ffmpeg's; both follow the same formulas, on the picture's own 0..255 values.
//
// With a clip that is partly see-through (opacity, a fade, a mask, the edges of a title) the result
// is, as in every editor:   shown = under * (1 - alpha) + blended(under, clip) * alpha
// "add" is the one exception, in both places:   shown = under + clip * alpha   (the browser's rule).
export type BlendMode = 'normal' | 'screen' | 'add' | 'lighten' | 'multiply' | 'darken' | 'overlay' | 'softlight' | 'hardlight' | 'difference'

export interface BlendDef {
  id: BlendMode
  name: string
  what: string // one plain sentence for the Clip tab
  canvas: string // the browser's name for it (globalCompositeOperation)
  ffmpeg?: string // ffmpeg's blend mode, with what is under as the FIRST input (soft light has its own table, see softLightLut)
}
export const BLEND_MODES: BlendDef[] = [
  { id: 'normal', name: 'Normal', what: 'The clip simply covers what is under it.', canvas: 'source-over' },
  { id: 'screen', name: 'Screen', what: 'Lightens. Black disappears, so it is the one for light leaks, sparks, smoke or fire shot on black.', canvas: 'screen', ffmpeg: 'screen' },
  { id: 'add', name: 'Add', what: 'Lightens harder than Screen: bright parts burn out to white. For glows and flashes.', canvas: 'lighter', ffmpeg: 'addition' },
  { id: 'lighten', name: 'Lighten', what: 'Keeps whichever is lighter, this clip or what is under it.', canvas: 'lighten', ffmpeg: 'lighten' },
  { id: 'multiply', name: 'Multiply', what: 'Darkens. White disappears, so it is the one for paper, textures and shadows on white.', canvas: 'multiply', ffmpeg: 'multiply' },
  { id: 'darken', name: 'Darken', what: 'Keeps whichever is darker, this clip or what is under it.', canvas: 'darken', ffmpeg: 'darken' },
  { id: 'overlay', name: 'Overlay', what: 'Adds contrast: light parts lighten, dark parts darken, mid grey does nothing. For grain, dust and textures.', canvas: 'overlay', ffmpeg: 'overlay' },
  { id: 'softlight', name: 'Soft light', what: 'A gentler Overlay. Good for a colour wash or a soft texture.', canvas: 'soft-light' },
  { id: 'hardlight', name: 'Hard light', what: 'A stronger Overlay, led by this clip rather than by what is under it.', canvas: 'hard-light', ffmpeg: 'hardlight' },
  { id: 'difference', name: 'Difference', what: 'Shows where the two pictures differ; where they are the same it is black. Handy for lining two takes up.', canvas: 'difference', ffmpeg: 'difference' }
]
export const findBlend = (name?: string | null): BlendDef | undefined => {
  if (!name) return undefined
  const key = String(name).toLowerCase().replace(/[\s_-]/g, '')
  return BLEND_MODES.find((b) => b.id === key || b.name.toLowerCase().replace(/[\s_-]/g, '') === key)
}
// the mode a clip really uses (anything unknown is normal)
export const blendOf = (c: { blend?: string }): BlendDef | null => {
  const b = c.blend && c.blend !== 'normal' ? BLEND_MODES.find((x) => x.id === c.blend) : undefined
  return b || null
}

// Soft light for ffmpeg, as a two-picture lookup (lut2: x = what is under, y = the clip), written
// from the same formula the browser uses.
export const softLightLut = (): string => {
  const e = `'if(lte(y,127.5),x-(1-2*y/255)*x*(1-x/255),x+(2*y/255-1)*(if(lte(x,63.75),((16*x/255-12)*x/255+4)*x,sqrt(x/255)*255)-x))+0.5'`
  return `lut2=c0=${e}:c1=${e}:c2=${e}`
}
