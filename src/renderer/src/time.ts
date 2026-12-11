// HH:MM:SS:FF timecode, like Premiere.
export function formatTC(t: number, fps: number): string {
  const f = Math.round(fps)
  const total = Math.round(Math.max(0, t) * fps)
  const frames = total % f
  const secs = Math.floor(total / f)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(secs / 3600))}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}:${pad(frames)}`
}

export function formatDuration(t: number): string {
  const s = Math.round(t)
  const m = Math.floor(s / 60)
  return m ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s}s`
}

export function formatBytes(b: number): string {
  if (b > 1e9) return `${(b / 1e9).toFixed(2)} GB`
  if (b > 1e6) return `${(b / 1e6).toFixed(1)} MB`
  return `${Math.round(b / 1e3)} KB`
}
