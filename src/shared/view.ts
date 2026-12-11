// How closely a monitor looks at the frame: zoom and where the middle of the panel is. A view aid
// only: it never changes the video, the export, or what an AI gets from get_frame.
//   zoom: 1 = one pixel of the frame is one pixel of the screen ("100%")
//   x, y: the point of the frame (0..1) that sits in the middle of the panel
// No view at all (null) means "Fit": the whole frame, as big as the panel allows.
export interface View {
  zoom: number
  x: number
  y: number
}
export const VIEW_MIN = 0.05
export const VIEW_MAX = 8
export const VIEW_STEPS = [0.25, 0.5, 1, 2, 4] // the sizes in the monitor's menu

const r4 = (v: number) => Math.round(v * 10000) / 10000
// (the frame can be pushed most of the way out of the panel, but never lost)
export function tidyView(v: View): View {
  return {
    zoom: r4(Math.max(VIEW_MIN, Math.min(VIEW_MAX, v.zoom || 1))),
    x: r4(Math.max(-0.25, Math.min(1.25, Number.isFinite(v.x) ? v.x : 0.5))),
    y: r4(Math.max(-0.25, Math.min(1.25, Number.isFinite(v.y) ? v.y : 0.5)))
  }
}

// Where the frame sits in a panel of pw x ph (all in CSS pixels; dpr = screen pixels per CSS pixel).
export function viewBox(v: View, W: number, H: number, pw: number, ph: number, dpr = 1): { x: number; y: number; w: number; h: number } {
  const w = (W * v.zoom) / dpr
  const h = (H * v.zoom) / dpr
  return { x: pw / 2 - v.x * w, y: ph / 2 - v.y * h, w, h }
}

// Zoom to `zoom`, keeping the point of the frame under (mx, my) where it is. mx, my: from the
// middle of the panel, in CSS pixels.
export function zoomAt(v: View, zoom: number, mx: number, my: number, W: number, H: number, dpr = 1): View {
  const z = Math.max(VIEW_MIN, Math.min(VIEW_MAX, zoom))
  const fx = v.x + (mx * dpr) / (W * v.zoom)
  const fy = v.y + (my * dpr) / (H * v.zoom)
  return tidyView({ zoom: z, x: fx - (mx * dpr) / (W * z), y: fy - (my * dpr) / (H * z) })
}

// Move the view by dx, dy CSS pixels (a drag to the right shows what is further left).
export function panBy(v: View, dx: number, dy: number, W: number, H: number, dpr = 1): View {
  return tidyView({ zoom: v.zoom, x: v.x - (dx * dpr) / (W * v.zoom), y: v.y - (dy * dpr) / (H * v.zoom) })
}
