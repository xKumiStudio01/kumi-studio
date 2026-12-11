import { memo, useRef, useState } from 'react'
import type { Clip, Key, Project } from '../../../shared/project'
import { dbLabel, gainToY, toDb, yToGain } from '../../../shared/audio'
import { valueAt, withKey } from '../../../shared/keys'
import { engine } from '../engine'
import { withLinks } from '../ops'
import { commit, getState, setLive, setState } from '../store'

// The volume line on an audio clip (the "rubber band"). Higher = louder; the very bottom is silence.
//   drag the line          the whole clip louder or quieter
//   Ctrl+click the line    a keyframe there; drag a keyframe to move it in time and level
//   drag between two       both keyframes of that stretch move together
//   Alt+click a keyframe   (or double-click) removes it
//   hold Shift             fine steps; on a keyframe it also keeps its time
// It writes the clip's plain volume, or its ordinary volume keyframes: the same ones the Clip tab shows.
const SAMPLES = 12

function pathOf(c: Clip): string {
  const keys = c.keys?.volume
  const d = c.duration
  const pt = (t: number, v: number) => `${t.toFixed(4)},${gainToY(v).toFixed(4)}`
  if (!keys?.length) return `M${pt(0, c.volume)} L${pt(d, c.volume)}`
  const out: string[] = [`M${pt(0, valueAt(keys, 0, c.volume))}`]
  for (let i = 0; i < keys.length; i++) {
    const a = keys[i]
    if (a.t > d) break
    if (a.t >= 0) out.push(`L${pt(a.t, a.v)}`)
    const b = keys[i + 1]
    if (!b) break
    // a straight move in gain is a curve on a dB scale, and eases curve too: follow the real values
    for (let k = 1; k < SAMPLES; k++) {
      const t = a.t + ((b.t - a.t) * k) / SAMPLES
      if (t > 0 && t < d) out.push(`L${pt(t, valueAt(keys, t, c.volume))}`)
    }
    if (a.ease === 'hold' && b.t <= d) out.push(`L${pt(b.t, a.v)}`)
  }
  out.push(`L${pt(d, valueAt(keys, d, c.volume))}`)
  return out.join(' ')
}

export const VolumeLine = memo(function VolumeLine({ clip, zoom, locked }: { clip: Clip; zoom: number; locked: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const [grabbed, setGrabbed] = useState(-1)
  const keys = clip.keys?.volume || []

  // change this clip while dragging (one undo step when the mouse is let go)
  const change = (fn: (c: Clip) => Clip) => {
    const p = getState().project
    setLive({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? fn(c) : c)) })
  }
  const setKeys = (c: Clip, list: Key[]): Clip => {
    const next = { ...c }
    const all = { ...(c.keys || {}) }
    if (list.length) all.volume = list
    else delete all.volume
    if (Object.keys(all).length) next.keys = all
    else delete next.keys
    return next
  }
  const snap = (v: number, fine: boolean) => (!fine && v > 0 && Math.abs(toDb(v)) < 0.6 ? 1 : Math.round(v * 10000) / 10000)

  const drag = (e: React.MouseEvent, move: (dx: number, dyFrac: number, ev: MouseEvent) => number | null, from?: Project) => {
    e.stopPropagation()
    e.preventDefault()
    const box = svg.current!.getBoundingClientRect()
    const before = from || getState().project
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 2) return
      moved = true
      const v = move(ev.clientX - x0, (ev.clientY - y0) / Math.max(1, box.height), ev)
      if (v !== null) setTip({ x: ev.clientX + 14, y: ev.clientY - 24, text: dbLabel(v) })
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setTip(null)
      setGrabbed(-1)
      if (getState().project !== before) commit(getState().project, before)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const dragPoint = (e: React.MouseEvent, index: number, list: Key[], from?: Project) => {
    const k0 = list[index]
    const lo = index > 0 ? list[index - 1].t + 0.02 : 0
    const hi = index < list.length - 1 ? list[index + 1].t - 0.02 : clip.duration
    const y0 = gainToY(k0.v)
    setGrabbed(index)
    drag(e, (dx, dy, ev) => {
      const t = ev.shiftKey ? k0.t : Math.round(Math.max(lo, Math.min(hi, k0.t + dx / zoom)) * 1000) / 1000
      const v = snap(yToGain(y0 + dy * (ev.shiftKey ? 0.2 : 1)), ev.shiftKey)
      change((c) => {
        const cur = [...(c.keys?.volume || [])]
        if (!cur[index]) return c
        cur[index] = { ...cur[index], t, v }
        return setKeys(c, cur)
      })
      return v
    }, from)
  }

  const onLine = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    const box = svg.current!.getBoundingClientRect()
    const t = Math.max(0, Math.min(clip.duration, (e.clientX - box.left) / zoom))
    setState({ selection: withLinks(getState().project, [clip.id]) })
    if (e.ctrlKey || e.metaKey) {
      // a new keyframe right here, at the level the line has here; keep hold of it
      const v = valueAt(keys, t, clip.volume)
      const list = withKey(keys, { t, v })
      const before = getState().project
      change((c) => setKeys(c, list))
      const index = list.findIndex((k) => Math.abs(k.t - Math.round(t * 1000) / 1000) < 0.002)
      dragPoint(e, Math.max(0, index), list, before)
      return
    }
    if (!keys.length) {
      const y0 = gainToY(clip.volume)
      drag(e, (_dx, dy, ev) => {
        const v = snap(yToGain(y0 + dy * (ev.shiftKey ? 0.2 : 1)), ev.shiftKey)
        change((c) => ({ ...c, volume: v }))
        return v
      })
      return
    }
    // between two keyframes: that stretch moves as one
    let i = -1
    for (let k = 0; k < keys.length; k++) if (keys[k].t <= t) i = k
    const which = i < 0 ? [0] : i >= keys.length - 1 ? [keys.length - 1] : [i, i + 1]
    const starts = which.map((k) => gainToY(keys[k].v))
    drag(e, (_dx, dy, ev) => {
      let shown = 0
      change((c) => {
        const cur = [...(c.keys?.volume || [])]
        which.forEach((k, n) => {
          if (!cur[k]) return
          const v = Math.round(yToGain(starts[n] + dy * (ev.shiftKey ? 0.2 : 1)) * 10000) / 10000
          cur[k] = { ...cur[k], v }
          if (n === 0) shown = v
        })
        return setKeys(c, cur)
      })
      return shown
    })
  }

  const removePoint = (index: number) => {
    const before = getState().project
    change((c) => setKeys(c, (c.keys?.volume || []).filter((_, k) => k !== index)))
    commit(getState().project, before)
  }

  const d = pathOf(clip)
  return (
    <>
      <svg ref={svg} className="vol-line" viewBox={`0 0 ${Math.max(0.001, clip.duration)} 1`} preserveAspectRatio="none">
        <path className="shown" d={d} />
        {!locked && (
          <path className="hit" d={d} onMouseDown={onLine}>
            <title>{`Volume ${keys.length ? '(keyframed)' : dbLabel(clip.volume)}. Drag up or down. Ctrl+click adds a keyframe. Shift = fine.`}</title>
          </path>
        )}
      </svg>
      {keys.map((k, i) =>
        k.t < -0.001 || k.t > clip.duration + 0.001 ? null : (
          <span
            key={i}
            className={`vol-point ${grabbed === i ? 'on' : ''}`}
            style={{ left: k.t * zoom, top: `calc(3px + ${gainToY(k.v)} * (100% - 6px))`, pointerEvents: locked ? 'none' : undefined }}
            title={`${dbLabel(k.v)}. Drag to move. Alt+click or double-click removes it.`}
            onMouseDown={(e) => {
              if (e.button !== 0) return
              setState({ selection: withLinks(getState().project, [clip.id]) })
              if (e.altKey) {
                e.stopPropagation()
                e.preventDefault()
                return removePoint(i)
              }
              engine.pause()
              engine.seek(clip.start + k.t)
              dragPoint(e, i, keys)
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              removePoint(i)
            }}
          />
        )
      )}
      {tip && (
        <div className="vol-tip" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}
    </>
  )
})
