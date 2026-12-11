import { useMemo, useRef } from 'react'
import { BLEND_MODES, blendOf } from '../../../shared/blend'
import { ClipMask, DEFAULT_MASK, limitsEffects, MASK_LIMITS } from '../../../shared/mask'
import { isNeutralFx } from '../../../shared/fx'
import { isNeutralColor } from '../../../shared/project'
import { clipBlends } from '../../../shared/motion'
import { Clip, Project } from '../../../shared/project'
import { clearKeyframes, setBlend, setMask } from '../actions'
import { engine } from '../engine'
import { withKeys, withMask, withMaskAt } from '../ops'
import { commit, getPlayhead, getState, setLive, setState, usePlayhead, useStore } from '../store'
import { KeyButtons, Slider } from './Inspector'
import { baseValue, hasMaskKeys, MASK_KEY_PROPS, maskAt, withKey } from '../../../shared/keys'
import type { MaskKeyProp } from '../../../shared/project'
import { SectionHead } from './Section'

// "Blend mode": how the clip mixes with what is under it.
export function BlendControls({ clip, ids }: { clip: Clip; ids: string[] }) {
  const project = useStore((s) => s.project)
  const blends = useMemo(() => clipBlends(project), [project])
  const b = blends.get(clip.id)
  const joined = !!(b?.inKind || b?.outWith) // part of a wipe / push / circle / zoom
  const mode = blendOf(clip)
  const def = mode || BLEND_MODES[0]
  return (
    <>
      <SectionHead>Blend mode</SectionHead>
      <div className="insp-row">
        <select className="blend-select" value={def.id} onChange={(e) => setBlend({ ids, mode: e.target.value })} title="How this clip mixes with what is on the tracks under it">
          {BLEND_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        {mode && (
          <button onClick={() => setBlend({ ids, mode: 'normal' })} title="Back to Normal">
            Reset
          </button>
        )}
      </div>
      <p className="muted small">{def.what}</p>
      {mode && joined && <p className="warn small">This clip is joined to its neighbour by a wipe, push, circle or zoom, and those are laid normally. Use a cross dissolve (or a plain cut) to keep the blend mode.</p>}
    </>
  )
}

// "Mask": the part of the clip that shows. frame: the mask is measured on the whole frame (titles,
// shapes, adjustment layers) rather than on the clip's own picture.
export function MaskControls({ clip, ids, frame }: { clip: Clip; ids: string[]; frame?: boolean }) {
  const before = useRef<Project | null>(null) // the project when a drag started, for one undo step
  const maskEdit = useStore((s) => s.maskEdit)
  const maskDraw = useStore((s) => s.maskDraw)
  const maskPen = useStore((s) => s.maskPen)
  const set = new Set(ids)
  const m: ClipMask | undefined = clip.mask
  const drawn = m?.shape === 'path'
  const drawingNow = maskDraw === clip.id
  // on a video or picture clip a mask can do one of two things (see shared/mask.ts: scope)
  const limits = !frame && limitsEffects(m)
  const nothingToLimit = limits && isNeutralFx(clip.fx) && isNeutralColor(clip.color)
  // a mask that moves over time: the sliders show it as it is at the playhead
  const { time } = usePlayhead()
  const pose = (m && maskAt(clip, time)) || m
  const animated = hasMaskKeys(clip)
  const moments = new Set(MASK_KEY_PROPS.flatMap((q) => (clip.keys?.[q] || []).map((k) => k.t))).size
  const keyed = (q: MaskKeyProp) => !!clip.keys?.[q]?.length
  const kb = (q: MaskKeyProp) => <KeyButtons clip={clip} ids={ids} prop={q} />
  const PROP: Record<'x' | 'y' | 'w' | 'h', MaskKeyProp> = { x: 'maskX', y: 'maskY', w: 'maskW', h: 'maskH' }
  // "Animate the mask": remember where it is now (place and size); from then on, moving it at
  // another moment remembers that too, and it glides in between
  const startMoving = () => {
    const at = getPlayhead().time
    if (at < clip.start - 1e-6 || at > clip.start + clip.duration + 1e-6) return setState({ status: 'Move the playhead onto this clip first: the mask is remembered where the playhead is.' })
    let p = getState().project
    for (const q of ['maskX', 'maskY', 'maskW', 'maskH'] as MaskKeyProp[]) p = withKeys(p, set, q, (c, keys) => withKey(keys, { t: Math.round((at - c.start) * 1000) / 1000, v: baseValue(c, q) }))
    commit(p)
    setState({ maskEdit: clip.id, moveClip: null, status: 'The mask is remembered here. Move the playhead, then move the mask in the picture: it remembers that place too and glides in between.' })
  }
  const stopMoving = () => {
    const now = maskAt(clip, getPlayhead().time)
    let p = getState().project
    for (const q of MASK_KEY_PROPS) p = withKeys(p, set, q, () => undefined)
    if (now) p = withMask(p, set, now.shape === 'path' ? { points: now.points, feather: now.feather || 0 } : { x: now.x, y: now.y, w: now.w, h: now.h, rotation: now.rotation || 0, feather: now.feather || 0 })
    commit(p)
  }
  const begin = () => {
    if (!before.current) before.current = getState().project
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }
  const live = (patch: Partial<ClipMask>) => {
    begin()
    // (a setting that is animated gets a keyframe at the playhead instead of changing for good)
    setLive(withMaskAt(getState().project, set, patch, getPlayhead().time))
  }
  // start drawing: every click in the picture places a corner (see Viewer)
  const draw = () => {
    engine.pause()
    setState({
      maskDraw: clip.id,
      maskPen: false,
      maskEdit: null,
      moveClip: null,
      status: 'Click in the picture to place the corners of the mask. Click the first corner again (or press Enter) to finish. Backspace takes the last one back, Esc cancels.'
    })
  }
  // the pen: hold the mouse button down in the picture and draw the outline in one go
  const pen = () => {
    engine.pause()
    setState({ maskDraw: clip.id, maskPen: true, maskEdit: null, moveClip: null, status: 'Pen: hold the mouse button down in the picture and draw around the part you want to keep. Let go to finish. Esc cancels.' })
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const row = (key: 'x' | 'y' | 'w' | 'h', label: string, hint: string) => (
    <Slider
      key={key}
      label={label}
      min={key === 'w' || key === 'h' ? 0.02 : MASK_LIMITS[key][0]}
      max={key === 'w' || key === 'h' ? 2 : MASK_LIMITS[key][1]}
      step={0.005}
      value={pose![key]}
      show={pct(pose![key])}
      hint={`${hint} Double-click to reset. ◇ makes it change over time.`}
      onLive={(v) => live({ [key]: v })}
      onDone={finish}
      onReset={() => (keyed(PROP[key]) ? clearKeyframes({ ids, prop: PROP[key] }) : setMask({ ids, [key]: DEFAULT_MASK[key] }))}
      keys={kb(PROP[key])}
    />
  )
  return (
    <>
      <SectionHead>Mask</SectionHead>
      <div className="looks">
        <button className={!m && !drawingNow ? 'on' : ''} onClick={() => setMask({ ids, off: true })} title="No mask: the whole clip shows">
          None
        </button>
        <button className={m?.shape === 'rect' ? 'on' : ''} onClick={() => setMask({ ids, shape: 'rect' })} title="Only a rectangle of the clip shows">
          Rectangle
        </button>
        <button className={m?.shape === 'ellipse' ? 'on' : ''} onClick={() => setMask({ ids, shape: 'ellipse' })} title="Only a circle or oval of the clip shows">
          Ellipse
        </button>
        <button className={(drawn && !drawingNow) || (drawingNow && !maskPen) ? 'on' : ''} onClick={draw} title="Draw the shape corner by corner: click in the picture to place its corners, one after the other. Best for straight edges.">
          Draw…
        </button>
        <button className={drawingNow && maskPen ? 'on' : ''} onClick={pen} title="Draw the shape freehand: hold the mouse button down in the picture, draw around what you want to keep, and let go. Best for round and uneven things.">
          Pen…
        </button>
      </div>
      {drawingNow && (
        <>
          <p className="warn small">
            {maskPen
              ? 'Pen: hold the mouse button down in the picture and draw around the part you want to keep. Let go and the shape closes itself.'
              : 'Drawing: click in the picture to place the corners, one after the other. Click the first corner again, or press Enter, to finish. Backspace takes the last corner back.'}
          </p>
          <div className="insp-row">
            <button onClick={() => setState({ maskDraw: null, maskPen: false, status: '' })}>Cancel drawing</button>
          </div>
        </>
      )}
      {!m && !drawingNow && (
        <p className="muted small">
          {clip.kind === 'adjust'
            ? 'A mask keeps the adjustment to one part of the frame: blur a face or a number plate, brighten one corner.'
            : frame
              ? 'A mask shows only part of this clip; the tracks under it show through everywhere else.'
              : 'A mask marks a part of this clip. It can show only that part (the tracks under it show through everywhere else), or keep the clip whole and limit its blur, color and LUTs to that part: to blur the edges, darken them, or hide one spot.'}
        </p>
      )}
      {m && !drawingNow && (
        <>
          {!frame && (
            <>
              <div className="looks mask-scope">
                <button className={!limits ? 'on' : ''} onClick={() => setMask({ ids, scope: 'cut' })} title="The clip is cut to the shape: only that part of it shows, and the tracks under it show everywhere else.">
                  Show only this part
                </button>
                <button
                  className={limits ? 'on' : ''}
                  onClick={() => setMask({ ids, scope: 'effects' })}
                  title="The whole clip stays. Its blur, sharpen, color and LUTs apply only inside the shape (or outside it, with Invert), blended over the soft edge. For blurring the edges, darkening them, or hiding one spot."
                >
                  Change only this part
                </button>
              </div>
              {limits && !nothingToLimit && <p className="muted small mask-scope-note">The whole clip shows. Its blur, sharpen, color and LUTs apply only {m.invert ? 'OUTSIDE' : 'inside'} the shape.</p>}
              {nothingToLimit && <p className="warn small mask-scope-note">Nothing to limit yet: give this clip a Blur, a Sharpen, a color change or a LUT, and it will apply only {m.invert ? 'outside' : 'inside'} the shape.</p>}
            </>
          )}
          <div className="insp-row">
            <button
              className={maskEdit === clip.id ? 'on' : ''}
              onClick={() => setState({ maskEdit: maskEdit === clip.id ? null : clip.id, moveClip: null })}
              title={
                drawn
                  ? 'Drag a dot in the picture to move that corner, drag inside the shape to move all of it, Alt+click a dot to take it away. Esc when you are done.'
                  : 'Drag the mask in the picture to move it. Drag one of its dots to reshape it freely; hold Shift while you drag a dot to keep its proportions. Esc when you are done.'
              }
            >
              Move mask in picture
            </button>
            <button className={m.invert ? 'on' : ''} onClick={() => setMask({ ids, invert: !m.invert })} title={limits ? 'Change everything EXCEPT the shape: the blur, color and LUTs apply outside it (the way to blur or darken the edges)' : 'Show everything EXCEPT the shape'}>
              Invert
            </button>
            {drawn ? (
              <button className={m.smooth ? 'on' : ''} onClick={() => setMask({ ids, smooth: !m.smooth })} title="Round the corners off into curves">
                Smooth
              </button>
            ) : (
              <button onClick={() => setMask({ ids, shape: m.shape, x: 0.5, y: 0.5, w: 0.5, h: 0.5, rotation: 0, round: 0, feather: 0, invert: false })} title="Back to a plain shape in the middle">
                Reset
              </button>
            )}
          </div>
          <div className="insp-row">
            {animated ? (
              <>
                <span className="chip on" title="The mask moves over time: it is remembered at these moments and glides in between">
                  Moves over time · {moments} {moments === 1 ? 'moment' : 'moments'}
                </span>
                <button onClick={stopMoving} title="Forget the moments: the mask stays as it is at the playhead">
                  Stop moving
                </button>
              </>
            ) : (
              <button onClick={startMoving} title="For a mask that follows something. It is remembered where it is now; move the playhead, move the mask in the picture, and it glides from one place to the next.">
                Make it move over time
              </button>
            )}
          </div>
          {animated && <p className="muted small">Move the playhead to another moment, then move or resize the mask in the picture (or with the sliders). Each moment is remembered (the small diamonds on the clip); in between, the mask glides.</p>}
          {!drawn && row('x', 'Left / right', 'Where the middle of the mask is, left to right.')}
          {!drawn && row('y', 'Up / down', 'Where the middle of the mask is, top to bottom.')}
          {!drawn && row('w', 'Width', 'How wide the mask is.')}
          {!drawn && row('h', 'Height', 'How tall the mask is.')}
          {!drawn && (
            <Slider
              label="Turn"
              min={-180}
              max={180}
              step={1}
              value={Math.max(-180, Math.min(180, pose!.rotation || 0))}
              show={`${Math.round(pose!.rotation || 0)}°`}
              hint="Turns the mask around its own middle. Double-click to put it straight."
              onLive={(v) => live({ rotation: v })}
              onDone={finish}
              onReset={() => (keyed('maskTurn') ? clearKeyframes({ ids, prop: 'maskTurn' }) : setMask({ ids, rotation: 0 }))}
              keys={kb('maskTurn')}
            />
          )}
          {m.shape === 'rect' && (
            <Slider
              label="Round corners"
              min={0}
              max={1}
              step={0.01}
              value={m.round || 0}
              show={pct(m.round || 0)}
              hint="Rounds the corners of the rectangle. Double-click for square corners."
              onLive={(v) => live({ round: v })}
              onDone={finish}
              onReset={() => setMask({ ids, round: 0 })}
            />
          )}
          <Slider
            label="Soft edge"
            min={0}
            max={MASK_LIMITS.feather[1]}
            step={0.1}
            value={pose!.feather || 0}
            show={pose!.feather ? pose!.feather.toFixed(1) : 'hard'}
            hint="How gradually the mask fades out at its edge. Double-click for a hard edge."
            onLive={(v) => live({ feather: v })}
            onDone={finish}
            onReset={() => (keyed('maskSoft') ? clearKeyframes({ ids, prop: 'maskSoft' }) : setMask({ ids, feather: 0 }))}
            keys={kb('maskSoft')}
          />
          <p className="muted small">
            {drawn
              ? `A shape you drew, with ${m.points?.length || 0} corners. With Move mask in picture on: drag a dot to move that corner, drag inside to move the whole shape, Alt+click a dot to take it away. Draw… or Pen… starts it again.`
              : frame
                ? 'The mask is placed on the frame. The yellow dashed line in the picture shows where it is. With Move mask in picture on: drag a dot to reshape it, or Shift-drag a dot to keep its proportions.'
                : 'The mask belongs to the clip: it moves, sizes and turns with it. The yellow dashed line in the picture shows where it is. With Move mask in picture on: drag a dot to reshape it, or Shift-drag a dot to keep its proportions.'}
          </p>
        </>
      )}
    </>
  )
}
