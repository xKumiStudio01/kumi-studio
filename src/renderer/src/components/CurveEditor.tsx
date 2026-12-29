import { useLayoutEffect, useRef, useState } from 'react'
import { EASES, keyPropsOf, keyNear, valueAt } from '../../../shared/keys'
import { isSceneKeyProp } from '../../../shared/scene'
import { Clip, clipEnd, Ease, Key, KeyProp, Project } from '../../../shared/project'
import { keyRange, removeKeyframe, setKeyEase, setKeyframe } from '../actions'
import { engine } from '../engine'
import { withKeyMoved } from '../ops'
import { commit, getState, setLive, setState, usePlayhead, useStore } from '../store'
import { formatTC } from '../time'
import { keyLabel } from './Inspector'

// The Curves panel: every animated setting of the selected clip as a line over the clip's length.
// A point is a keyframe: drag it sideways to change WHEN, up or down to change HOW MUCH. The shape
// of the line between two points is the ease of the point it leaves from.
const COLORS = ['#ffd24a', '#56ccf2', '#6fcf97', '#eb5757', '#bb6bd9', '#f2994a', '#9aa7ff', '#7ee0c8']
const H = 170 // the graph's height
const PAD = 14 // room above and below the lines
// how a value is written for people
// a 3D shot's dotted names ("cam.orbit", "s1.turn"): what they count in
const sceneUnit = (prop: KeyProp): '°' | 'mm' | 'm' | '' | null => {
  if (!isSceneKeyProp(prop)) return null
  const f = prop.slice(prop.indexOf('.') + 1)
  if (f === 'lens') return 'mm'
  if (f === 'size') return ''
  return prop.startsWith('cam.') ? (f === 'dist' || f === 'x' || f === 'y' || f === 'z' ? 'm' : '°') : f === 'turn' ? '°' : 'm'
}
function show(prop: KeyProp, v: number): string {
  const unit = sceneUnit(prop)
  if (unit === '') return `${Math.round(v * 100)}%`
  if (unit) return unit === 'm' ? `${Math.round(v * 100) / 100} m` : `${Math.round(v * 10) / 10}${unit === 'mm' ? ' mm' : '°'}`
  if (prop === 'rotation' || prop === 'maskTurn') return `${Math.round(v)}°`
  if (prop === 'maskSoft') return v.toFixed(1)
  return `${Math.round(v * 100)}%`
}
// the stretch of values a line is drawn across: from its lowest to its highest keyframe, with a
// little room; a flat line sits in the middle
function spanOf(prop: KeyProp, keys: Key[]): [number, number] {
  let lo = Math.min(...keys.map((k) => k.v))
  let hi = Math.max(...keys.map((k) => k.v))
  if (hi - lo < 1e-6) {
    const unit = sceneUnit(prop)
    const room = unit === '°' ? 45 : unit === 'mm' ? 20 : unit === 'm' ? 2 : prop === 'rotation' || prop === 'maskTurn' ? 45 : prop === 'maskSoft' ? 5 : Math.max(0.25, Math.abs(lo) * 0.5)
    lo -= room
    hi += room
  } else {
    const room = (hi - lo) * 0.25
    lo -= room
    hi += room
  }
  return [lo, hi]
}

export function CurveEditor() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const { time } = usePlayhead()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState<KeyProp | null>(null) // the line in front
  const [picked, setPicked] = useState<{ prop: KeyProp; t: number } | null>(null) // the selected point
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const frozen = useRef<Partial<Record<KeyProp, [number, number]>> | null>(null) // the value stretches, held still during a drag

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setWidth(Math.max(200, el.clientWidth))
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  // the clip whose curves show: the first selected one that has keyframes (else the first selected)
  const chosen = project.clips.filter((c) => selection.includes(c.id))
  const clip: Clip | undefined = chosen.find((c) => keyPropsOf(c).length) || chosen[0]
  const props = clip ? keyPropsOf(clip) : []
  const colorOf = (p: KeyProp) => COLORS[Math.max(0, props.indexOf(p)) % COLORS.length]
  const fps = project.settings.fps
  const front = active && props.includes(active) ? active : props[0]
  const close = (
    <button className="curve-close" title="Close the Curves panel" onClick={() => setState({ curves: false })}>
      ✕
    </button>
  )

  if (!clip || !props.length) {
    return (
      <div className="curve-editor empty">
        <div className="curve-head">
          <span className="curve-title">Curves</span>
          <span className="grow" />
          {close}
        </div>
        <p className="muted">
          {clip
            ? 'This clip has nothing animated yet. In the Clip tab, the ◇ next to a slider adds a keyframe; add one, move the playhead, change the value, and the move shows here as a line.'
            : 'Select a clip that has keyframes (the small diamonds on a clip). Its animated settings show here as lines: drag a point sideways to change when, up or down to change how much.'}
        </p>
      </div>
    )
  }

  const dur = Math.max(1 / fps, clip.duration)
  const xOf = (t: number) => (t / dur) * width
  const spans: Partial<Record<KeyProp, [number, number]>> = {}
  for (const p of props) spans[p] = frozen.current?.[p] || spanOf(p, clip.keys![p]!)
  const yOf = (p: KeyProp, v: number) => {
    const [lo, hi] = spans[p]!
    return PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD)
  }
  const local = time - clip.start
  const pickedKey = picked && picked.prop && clip.keys?.[picked.prop] ? keyNear(clip.keys[picked.prop], picked.t) : undefined
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }

  // drag a point: sideways = when (whole frames, kept between its neighbours), up / down = how much.
  // Shift keeps the value and only moves it in time.
  function onPointDown(e: React.MouseEvent, prop: KeyProp, k: Key) {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    engine.pause()
    setActive(prop)
    setPicked({ prop, t: k.t })
    const before: Project = getState().project
    const id = clip!.id
    const keys = clip!.keys![prop]!
    const i = keys.findIndex((x) => Math.abs(x.t - k.t) < 0.012)
    const minT = i > 0 ? keys[i - 1].t + 1 / fps : 0
    const maxT = i < keys.length - 1 ? keys[i + 1].t - 1 / fps : dur
    const [lo, hi] = spans[prop]!
    frozen.current = { ...spans }
    const x0 = e.clientX
    const y0 = e.clientY
    const [min, max] = keyRange(prop)
    let moved = false
    const mm = (ev: MouseEvent) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return
      moved = true
      // (whole frames on the timeline, so a keyframe never sits between two frames)
      const wanted = k.t + ((ev.clientX - x0) / width) * dur
      const t = Math.max(minT, Math.min(maxT, Math.round((clip!.start + wanted) * fps) / fps - clip!.start))
      const v = ev.shiftKey ? k.v : Math.max(min, Math.min(max, k.v - ((ev.clientY - y0) / (H - 2 * PAD)) * (hi - lo)))
      const next = { t: Math.round(t * 1000) / 1000, v: Math.round(v * 10000) / 10000 }
      setLive(withKeyMoved(before, id, prop, k.t, next))
      setPicked({ prop, t: next.t })
      setTip({ x: xOf(next.t), y: yOf(prop, next.v), text: `${formatTC(clip!.start + next.t, fps)} · ${show(prop, next.v)}` })
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      frozen.current = null
      setTip(null)
      if (moved && getState().project !== before) commit(getState().project, before)
      else if (!moved) engine.seek(clip!.start + k.t) // a click: go to that keyframe
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }

  return (
    <div className="curve-editor">
      <div className="curve-head">
        <span className="curve-title">Curves</span>
        <span className="muted">{clip.kind === 'text' ? 'Title' : clip.kind === 'scene' ? clip.name || clip.scene?.name || '3D shot' : clip.kind === 'shape' ? clip.shape?.name || 'Shape' : clip.kind === 'adjust' ? clip.name || 'Adjustment layer' : clip.name || project.media.find((m) => m.id === clip.mediaId)?.name || 'Clip'}</span>
        <span className="grow" />
        {picked && pickedKey ? (
          <>
            <span className="muted small">
              {keyLabel(picked.prop, clip)} at {formatTC(clip.start + pickedKey.t, fps)}: {show(picked.prop, pickedKey.v)}
            </span>
            <select
              className="curve-ease"
              value={pickedKey.ease || 'linear'}
              title="How the move leaves this keyframe on its way to the next one"
              onChange={(e) => tell(() => setKeyEase({ ids: [clip.id], prop: picked.prop, time: clip.start + pickedKey.t, ease: e.target.value as Ease }))}
            >
              {EASES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <button
              title="Remove this keyframe"
              onClick={() => {
                tell(() => removeKeyframe({ ids: [clip.id], prop: picked.prop, time: clip.start + pickedKey.t }))
                setPicked(null)
              }}
            >
              Remove point
            </button>
          </>
        ) : (
          <span className="muted small">Drag a point sideways to change when, up or down to change how much (Shift: only when). Double-click a line to add a point. Click a point to choose its ease.</span>
        )}
        {close}
      </div>
      <div className="curve-body">
        <div className="curve-list">
          {props.map((p) => (
            <button key={p} className={`curve-prop ${p === front ? 'on' : ''}`} onClick={() => setActive(p)} title="Bring this line to the front">
              <span className="swatch" style={{ background: colorOf(p) }} />
              {keyLabel(p, clip)}
              <span className="count">◆{clip.keys![p]!.length}</span>
            </button>
          ))}
        </div>
        <div
          className="curve-graph"
          ref={box}
          onMouseDown={(e) => {
            // an empty spot: put the playhead there
            if (e.button !== 0 || (e.target as HTMLElement).closest('.curve-point')) return
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
            engine.pause()
            engine.seek(clip.start + Math.max(0, Math.min(dur, ((e.clientX - r.left) / width) * dur)))
            setPicked(null)
          }}
          onDoubleClick={(e) => {
            if (!front || (e.target as HTMLElement).closest('.curve-point')) return
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
            const at = clip.start + Math.max(0, Math.min(dur, ((e.clientX - r.left) / width) * dur))
            tell(() => {
              const made = setKeyframe({ ids: [clip.id], prop: front, time: at })
              setPicked({ prop: front, t: made.time - clip.start })
            })
          }}
        >
          <svg width={width} height={H}>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} className="curve-grid" x1={f * width} y1={0} x2={f * width} y2={H} />
            ))}
            <line className="curve-grid" x1={0} y1={H / 2} x2={width} y2={H / 2} />
            {[...props.filter((p) => p !== front), front!].map((p) => {
              const keys = clip.keys![p]!
              const color = colorOf(p)
              const steps = Math.max(40, Math.min(400, Math.round(width / 3)))
              const pts: string[] = []
              for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * dur
                pts.push(`${xOf(t).toFixed(1)},${yOf(p, valueAt(keys, t, keys[0].v)).toFixed(1)}`)
              }
              return (
                <g key={p} className={`curve-line ${p === front ? 'front' : ''}`}>
                  <polyline points={pts.join(' ')} style={{ stroke: color }} />
                  {keys.map((k) => (
                    <rect
                      key={k.t}
                      className={`curve-point ${picked && picked.prop === p && Math.abs(picked.t - k.t) < 0.012 ? 'on' : ''}`}
                      x={xOf(k.t) - 5}
                      y={yOf(p, k.v) - 5}
                      width={10}
                      height={10}
                      transform={`rotate(45 ${xOf(k.t)} ${yOf(p, k.v)})`}
                      style={{ fill: color }}
                      onMouseDown={(e) => onPointDown(e, p, k)}
                    >
                      <title>{`${keyLabel(p, clip)} · ${formatTC(clip.start + k.t, fps)} · ${show(p, k.v)}`}</title>
                    </rect>
                  ))}
                </g>
              )
            })}
            {local >= 0 && local <= dur && <line className="curve-playhead" x1={xOf(local)} y1={0} x2={xOf(local)} y2={H} />}
          </svg>
          {tip && (
            <div className="curve-tip" style={{ left: Math.min(width - 150, tip.x + 10), top: Math.max(2, tip.y - 26) }}>
              {tip.text}
            </div>
          )}
          <div className="curve-ends">
            <span>{formatTC(clip.start, fps)}</span>
            <span>{formatTC(clipEnd(clip), fps)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
