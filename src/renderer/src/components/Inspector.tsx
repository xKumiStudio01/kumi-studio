import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { clipBlends, NEUTRAL_TRANSFORM, sizeFacts } from '../../../shared/motion'
import { Clip, clipEnd, clipSpeed, ClipColor, COLOR_LOOKS, Ease, isDrawn, KeyProp, NEUTRAL_COLOR, Project, ShapeProps, TextProps, Transform } from '../../../shared/project'
import { EASES, keyNear, propAt, shapeAt, textAt, transformAt } from '../../../shared/keys'
import { cleanTransition, TRANSITIONS } from '../../../shared/transitions'
import { clearKeyframes, freezeFrame, linkClips, removeKeyframe, setClipColor, setFreezeLength, setKeyEase, setKeyframe, setMotion, setSpeed, setTransform, unlinkClips, renameClip, setClipsEnabled, setTransition, setAdjustment } from '../actions'
import { engine } from '../engine'
import { findPreset, knobsOf, MOTION_PRESETS } from '../motion-text'
import { withAnim, withClipColor, withFades, withKeys, withShape, withText, withTransform, withAdjustAmount } from '../ops'
import { commit, getState, setLive, setState, usePlayhead, useStore } from '../store'
import { Looks } from './Looks'
import { GradeControls } from './GradeControls'
import { ReverseControls } from './Reverse'
import { StabilizeControls } from './Stabilize'
import { BlendControls, MaskControls } from './LayerControls'
import { isMaskKeyProp as isMaskProp_, maskAt as maskAt_, MASK_KEY_FIELD as MASK_FIELD_ } from '../../../shared/keys'
import { withMask as withMask_ } from '../ops'
import { hasSpeedRamp as hasRamp_, speedAt as speedAt_ } from '../../../shared/project'
import { setSpeedRamp as setRamp_ } from '../actions'
import { openSequence } from '../actions'
import { SectionHead } from './Section'
import { isSceneKeyProp, sceneKeyLabel, sceneKeyOf } from '../../../shared/scene'
import { withCameraAt, withSubjectAt } from '../ops'
import { ScenePanel } from './ScenePanel'

const SLIDERS: { key: keyof ClipColor; label: string; min: number; max: number }[] = [
  { key: 'contrast', label: 'Contrast', min: 0.5, max: 2 },
  { key: 'brightness', label: 'Brightness', min: 0.5, max: 1.6 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 2 }
]
const sameColor = (a: ClipColor, b: ClipColor) => a.brightness === b.brightness && a.contrast === b.contrast && a.saturation === b.saturation

// Fonts every Windows PC has, shown until the full list of installed fonts has loaded.
const COMMON_FONTS = ['Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana']
let fontCache: string[] | null = null
function useFonts(): string[] {
  const [fonts, setFonts] = useState<string[]>(fontCache || COMMON_FONTS)
  useEffect(() => {
    if (fontCache) return
    window.api.listFonts().then((list) => {
      if (!list.length) return
      fontCache = list.sort((a, b) => a.localeCompare(b))
      setFonts(fontCache)
    })
  }, [])
  return fonts
}

// A slider that changes the project live while you drag and makes one undo step when you let go.
// The little keyframe buttons next to a slider: ◆ adds a keyframe at the playhead (or removes the
// one that is there), the arrows jump to the keyframe before / after.
export function KeyButtons({ clip, ids, prop }: { clip: Clip; ids: string[]; prop: KeyProp }) {
  const { time } = usePlayhead()
  const keys = clip.keys?.[prop] || []
  const local = time - clip.start
  const inside = local >= -1e-6 && local <= clip.duration + 1e-6
  const here = keyNear(keys, local)
  const prev = [...keys].reverse().find((k) => k.t < local - 0.012)
  const next = keys.find((k) => k.t > local + 0.012)
  const go = (t: number) => {
    engine.pause()
    engine.seek(clip.start + t)
  }
  const tell = (e: unknown) => setState({ status: String((e as Error)?.message || e) })
  return (
    <span className="keybtns">
      {keys.length > 0 && (
        <button disabled={!prev} title="Go to the keyframe before" onClick={() => prev && go(prev.t)}>
          ◀
        </button>
      )}
      <button
        className={`key ${here ? 'on' : keys.length ? 'some' : ''}`}
        disabled={!inside}
        title={
          !inside
            ? 'Move the playhead onto this clip to set a keyframe'
            : here
              ? 'There is a keyframe here. Click to remove it.'
              : keys.length
                ? 'Add a keyframe here'
                : 'Animate this: add a keyframe here, move the playhead, then change the value'
        }
        onClick={() => {
          try {
            if (here) removeKeyframe({ ids, prop })
            else setKeyframe({ ids, prop })
          } catch (e) {
            tell(e)
          }
        }}
      >
        {here ? '◆' : '◇'}
      </button>
      {keys.length > 0 && (
        <button disabled={!next} title="Go to the keyframe after" onClick={() => next && go(next.t)}>
          ▶
        </button>
      )}
    </span>
  )
}

export const KEY_LABEL: Record<KeyProp, string> = { scale: 'Size', x: 'Left / right', y: 'Up / down', opacity: 'Opacity', volume: 'Volume', rotation: 'Turn', w: 'Width', h: 'Height', maskX: 'Mask left / right', maskY: 'Mask up / down', maskW: 'Mask width', maskH: 'Mask height', maskTurn: 'Mask turn', maskSoft: 'Mask soft edge', speed: 'Speed' }
// (a 3D shot's camera and subjects have names of their own: shared/scene.ts)
export const keyLabel = (prop: KeyProp, clip?: Clip): string => (isSceneKeyProp(prop) ? sceneKeyLabel(clip?.scene, prop) : KEY_LABEL[prop])
// One line per animated property: how its move runs, and a button to take the animation off.
export function KeysBlock({ clip, ids, props }: { clip: Clip; ids: string[]; props: KeyProp[] }) {
  const { time } = usePlayhead()
  const animated = props.filter((p) => clip.keys?.[p]?.length)
  if (!animated.length) return null
  const local = time - clip.start
  return (
    <div className="keys-block">
      {animated.map((prop) => {
        const keys = clip.keys![prop]!
        const from = [...keys].reverse().find((k) => k.t <= local + 0.012) || keys[0]
        return (
          <div className="insp-row" key={prop}>
            <span title={`${keys.length} keyframe${keys.length > 1 ? 's' : ''}`}>
              {keyLabel(prop, clip)} ◆{keys.length}
            </span>
            <select
              value={from.ease || 'linear'}
              title="How the move leaves the keyframe before the playhead"
              onChange={(e) => setKeyEase({ ids, prop, time: clip.start + from.t, ease: e.target.value as Ease })}
            >
              {EASES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <button title="Take this animation off (the value at the playhead stays)" onClick={() => keepAndClear(clip, ids, prop, time)}>
              ✕
            </button>
          </div>
        )
      })}
      <p className="muted small">
        ◇ / ◆ next to a slider adds or removes a keyframe at the playhead. While something is animated, changing its slider (or dragging the clip in the
        picture) sets a keyframe where the playhead is.
      </p>
    </div>
  )
}
// Take a property's animation off but keep the value it has right now (one undo step).
function keepAndClear(clip: Clip, ids: string[], prop: KeyProp, time: number): void {
  const now = propAt(clip, prop, time)
  const set = new Set(ids)
  let next = withKeys(getState().project, set, prop, () => undefined)
  if (prop === 'speed') return void commit(next) // (the clip goes back to its plain, even speed)
  if (isSceneKeyProp(prop)) {
    // a 3D shot: the camera or the subject stays where it is at the playhead
    const what = sceneKeyOf(clip.scene, prop)
    if (what && 'cam' in what) next = withCameraAt(next, clip.id, { [what.cam]: now }, time)
    else if (what) next = withSubjectAt(next, clip.id, what.subject.id, { [what.field]: now }, time)
    return void commit(next)
  }
  if (isMaskProp_(prop)) {
    const pose = maskAt_(clip, time)
    if (clip.mask?.shape === 'path' && pose?.points && prop !== 'maskSoft' && prop !== 'maskTurn') {
      // a drawn shape moves as a whole: its place and size come off together, and its corners stay where they are now
      for (const q of ['maskX', 'maskY', 'maskW', 'maskH'] as KeyProp[]) next = withKeys(next, set, q, () => undefined)
      next = withMask_(next, set, { points: pose.points })
    } else next = withMask_(next, set, { [MASK_FIELD_[prop]]: now })
    return void commit(next)
  }
  if (prop === 'volume') next = withFades(next, set, { volume: now })
  else if (clip.kind === 'shape') {
    // "Size" was a multiplier on its width and height: bake it in
    if (prop === 'scale') next = withShape(next, set, { w: (clip.shape?.w ?? 0) * now, h: (clip.shape?.h ?? 0) * now })
    else next = withShape(next, set, { [prop]: now })
  } else if (clip.kind === 'text') {
    if (prop === 'scale') next = withText(next, set, { size: Math.round((clip.text?.size ?? 7) * now * 10) / 10 })
    else next = withText(next, set, { [prop]: now })
  } else next = withTransform(next, set, { [prop]: now })
  commit(next)
}

// A slider with its number beside it. The number can be CLICKED and TYPED (the owner wanted to click
// 100% and type 150% in its place): Enter or a click elsewhere takes it, Esc leaves it. What is typed is in
// the unit the number shows: `unit` is how the slider's own value becomes that number (100 for a
// fraction shown as a percent, which is the default for a number that ends in %; else 1), or `typed`
// when the two are not a plain multiple (a pitch on a logarithmic slider). A typed number may go past
// the slider's ends as far as `typeMin` / `typeMax` allow: the knob then simply stays at its end.
export function Slider(p: {
  label: string
  min: number
  max: number
  step: number
  value: number
  show: string
  onLive: (v: number) => void
  onDone: () => void
  onReset?: () => void
  disabled?: boolean
  hint?: string
  keys?: React.ReactNode
  mark?: number
  unit?: number
  typed?: { from: (value: number) => number; to: (typed: number) => number }
  typeMin?: number
  typeMax?: number
}) {
  const markId = useId() // (a tick on the track at `mark`, say where a picture starts to be enlarged)
  const [typing, setTyping] = useState<string | null>(null)
  const open = useRef(false)
  const boxRef = useRef<HTMLInputElement>(null)
  const marked = p.mark !== undefined && p.mark > p.min && p.mark < p.max
  const unit = p.unit ?? (/%\s*$/.test(p.show) ? 100 : 1)
  const startTyping = (e: React.MouseEvent) => {
    e.preventDefault() // (the whole row is a label: without this the click would go to the slider)
    if (p.disabled) return
    const n = p.typed ? p.typed.from(p.value) : p.value * unit
    // one more decimal than a step of the slider is worth, and no zeros at the end: "100", "0.5", "12.5"
    const places = p.typed ? 0 : Math.max(0, Math.min(4, Math.ceil(-Math.log10(p.step * unit) - 1e-9) + 1))
    open.current = true
    setTyping(String(Number(n.toFixed(places))))
  }
  const stopTyping = (take: boolean) => {
    if (!open.current) return // (Enter closes the box, and the box going away must not take the number twice)
    open.current = false
    const text = typing
    setTyping(null)
    const m = take && text ? text.replace(',', '.').replace('−', '-').match(/[-+]?\d*\.?\d+/) : null // "150", "150 %", "1,5", "-3 dB"
    if (!m) return
    let v = p.typed ? p.typed.to(Number(m[0])) : Number(m[0]) / unit
    if (!Number.isFinite(v)) return
    v = Math.max(p.typeMin ?? p.min, Math.min(p.typeMax ?? p.max, v))
    const grain = p.step / 10
    v = Number((Math.round(v / grain) * grain).toFixed(8))
    if (Math.abs(v - p.value) < grain / 2) return
    p.onLive(v)
    p.onDone()
  }
  // The box takes the keyboard with its number selected, and a press anywhere else takes the number.
  // Both are done here and not left to the box's own focus and blur events: those do not come while
  // the editor's window is not the one in front (which is how the tests run beside the owner's work).
  const stop = useRef(stopTyping)
  stop.current = stopTyping
  const isTyping = typing !== null
  useEffect(() => {
    if (!isTyping) return
    boxRef.current?.focus()
    boxRef.current?.select()
    const away = (e: MouseEvent) => {
      if (e.target !== boxRef.current) stop.current(true)
    }
    document.addEventListener('mousedown', away, true)
    return () => document.removeEventListener('mousedown', away, true)
  }, [isTyping])
  if (p.keys) {
    const { keys, ...rest } = p
    return (
      <div className="slider-row">
        <Slider {...rest} />
        {keys}
      </div>
    )
  }
  return (
    <label className="slider" data-slider={p.label}>
      <span>{p.label}</span>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        list={marked ? markId : undefined}
        onChange={(e) => p.onLive(Number(e.target.value))}
        onPointerUp={(e) => {
          p.onDone()
          e.currentTarget.blur() // give the keyboard back to the timeline (Space, arrows)
        }}
        onBlur={p.onDone}
        onDoubleClick={p.onReset}
        disabled={p.disabled}
        title={p.hint || (p.onReset ? 'Drag to adjust. Double-click to reset.' : 'Drag to adjust.')}
      />
      {typing !== null ? (
        <input
          className="val-edit"
          type="text"
          inputMode="decimal"
          ref={boxRef}
          value={typing}
          aria-label={`${p.label}: type a number`}
          onChange={(e) => setTyping(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') stopTyping(true)
            else if (e.key === 'Escape') stopTyping(false)
          }}
          onBlur={() => stopTyping(true)}
        />
      ) : (
        <span className={`val ${p.disabled ? '' : 'can-type'}`} onClick={startTyping} title={p.disabled ? undefined : 'Click to type a number. Enter takes it, Esc leaves it as it was.'}>
          {p.show}
        </span>
      )}
      {marked && (
        <datalist id={markId}>
          <option value={p.mark} />
        </datalist>
      )}
    </label>
  )
}

// Settings of the selected clip: text for a text clip, color for a video clip.
export function Inspector() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const fonts = useFonts()
  const { time } = usePlayhead() // animated values are shown as they are at the playhead
  const before = useRef<Project | null>(null) // the project when a live change started, for one undo step
  const [ripple, setRipple] = useState(true) // changing speed moves the clips after it
  const [freezeLen, setFreezeLen] = useState(2)
  const textRef = useRef<HTMLTextAreaElement>(null)

  // double-clicking a text in the viewer jumps here, ready to type
  useEffect(() => {
    const focus = () => {
      textRef.current?.focus()
      textRef.current?.select()
    }
    window.addEventListener('vedit-edit-text', focus)
    return () => window.removeEventListener('vedit-edit-text', focus)
  }, [])

  const video = new Set(project.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  const clips = project.clips.filter((c) => selection.includes(c.id) && video.has(c.trackId))
  const texts = clips.filter((c) => c.kind === 'text' && c.text)
  const shapes = clips.filter((c) => c.kind === 'shape' && c.shape)
  const scenes = clips.filter((c) => c.kind === 'scene' && c.scene)
  const pictures = clips.filter((c) => !isDrawn(c))

  const begin = () => {
    if (!before.current) before.current = getState().project
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }

  // ---------- fades, dissolve and volume: for any selected clip, picture or sound ----------
  const allSel = project.clips.filter((c) => selection.includes(c.id))
  const blends = useMemo(() => clipBlends(project), [project])
  const fadeIds = new Set(allSel.map((c) => c.id))
  const soundIds = new Set(allSel.filter((c) => !video.has(c.trackId)).map((c) => c.id))
  const liveFade = (patch: { fadeIn?: number; fadeOut?: number; dissolve?: number }) => {
    begin()
    setLive(withFades(getState().project, fadeIds, patch))
  }
  const setFade = (patch: { fadeIn?: number; fadeOut?: number; dissolve?: number }) => commit(withFades(getState().project, fadeIds, patch))
  const f0 = allSel[0]
  const touchesBefore = allSel.some((c) => project.clips.some((x) => x.trackId === c.trackId && Math.abs(clipEnd(x) - c.start) < 1e-4))
  const dissolve = allSel.find((c) => c.dissolve)?.dissolve || 0
  const realDissolve = Math.max(0, ...allSel.map((c) => blends.get(c.id)?.inLen || 0))
  const sound = allSel.find((c) => soundIds.has(c.id))
  const sec = (v: number) => (v ? `${v.toFixed(2)}s` : 'off')
  // the kind of transition (on the picture; its sound cross-fades whatever the kind)
  const transClip = allSel.find((c) => c.dissolve && video.has(c.trackId))
  const trans = cleanTransition(transClip?.transition)
  const transDef = TRANSITIONS.find((x) => x.id === trans.kind)
  const transIds = allSel.filter((c) => c.dissolve).map((c) => c.id)
  const tellT = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }

  // the sound settings live on the right-hand side now (SoundPanel)
  const soundBlock = sound && (
    <p className="muted small">
      Volume, loudness and ducking are on the right, under{' '}
      <button className="chip" onClick={() => setState({ rightTab: 'sound' })}>
        Sound
      </button>
    </p>
  )
  const fadesBlock = f0 && (
    <>
      <SectionHead>This clip</SectionHead>
      <div className="insp-row">
        <span>Name</span>
        <input
          className="clip-name-input"
          key={f0.id}
          defaultValue={f0.name || ''}
          placeholder={project.media.find((m) => m.id === f0.mediaId)?.name || (f0.kind === 'text' ? 'Title' : f0.kind === 'shape' ? 'Shape' : f0.kind === 'scene' ? '3D shot' : 'Clip')}
          title="What the clip is called on the timeline. Empty = the name of its file."
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => e.target.value.trim() !== (f0.name || '') && renameClip({ id: f0.id, name: e.target.value })}
        />
      </div>
      <div className="insp-row">
        <label title="A clip that is off stays on the timeline but is not shown, not heard and not exported. Handy for trying a cut without it.">
          <input type="checkbox" checked={allSel.every((c) => c.off)} onChange={(e) => setClipsEnabled({ ids: allSel.map((c) => c.id), on: !e.target.checked })} /> Turned off
        </label>
      </div>
      <SectionHead>Fades</SectionHead>
      <Slider label="Fade in" min={0} max={3} step={0.05} value={f0.fadeIn || 0} show={sec(f0.fadeIn || 0)} onLive={(v) => liveFade({ fadeIn: v })} onDone={finish} onReset={() => setFade({ fadeIn: 0 })} />
      <Slider label="Fade out" min={0} max={3} step={0.05} value={f0.fadeOut || 0} show={sec(f0.fadeOut || 0)} onLive={(v) => liveFade({ fadeOut: v })} onDone={finish} onReset={() => setFade({ fadeOut: 0 })} />
      <Slider
        label="Transition"
        min={0}
        max={3}
        step={0.05}
        value={dissolve}
        show={sec(dissolve)}
        disabled={!touchesBefore}
        hint={touchesBefore ? 'How long the transition from the clip right before this one lasts. Ctrl+D adds a 1 second cross dissolve. Double-click to take it off.' : 'A transition needs a clip touching the start of this one, on the same track.'}
        onLive={(v) => liveFade({ dissolve: v })}
        onDone={finish}
        onReset={() => setFade({ dissolve: 0 })}
      />
      {dissolve > 0 && transClip && (
        <>
          <div className="insp-row">
            <span>Kind</span>
            <select value={trans.kind} title={TRANSITIONS.find((x) => x.id === trans.kind)?.what} onChange={(e) => tellT(() => setTransition({ ids: transIds, kind: e.target.value }))}>
              {TRANSITIONS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
          {transDef?.dirs && (
            <div className="insp-row">
              <span>Direction</span>
              <select value={trans.dir} onChange={(e) => tellT(() => setTransition({ ids: transIds, dir: e.target.value }))}>
                {transDef.dirs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {transDef?.soft && (
            <div className="insp-row">
              <label title="A soft, blended edge instead of a hard line">
                <input type="checkbox" checked={!!trans.soft} onChange={(e) => tellT(() => setTransition({ ids: transIds, soft: e.target.checked }))} /> Soft edge
              </label>
            </div>
          )}
        </>
      )}
      {dissolve > 0 && realDissolve < dissolve - 0.05 && (
        <p className="warn small">
          Only {realDissolve.toFixed(2)}s of it fits. A transition uses spare footage past the cut on both clips; trim the clip ends back a little for a longer one.
        </p>
      )}
      <p className="muted small">A fade works on the picture and the sound of the clip. The slanted marks on the timeline show them.</p>
      {soundBlock}
    </>
  )

  // ---------- speed and freeze frame: video and audio clips ----------
  const timed = allSel.filter((c) => !isDrawn(c) && !c.freeze && project.media.find((m) => m.id === c.mediaId)?.kind !== 'image')
  const frozen = allSel.find((c) => c.freeze)
  const speedNow = timed.length ? clipSpeed(timed[0]) : 1
  const tell = (e: unknown) => setState({ status: String((e as Error)?.message || e) })
  const anyLinked = allSel.some((c) => c.linkId)
  const canLink = !anyLinked && allSel.filter((c) => !isDrawn(c)).length >= 2
  const linkRow = (anyLinked || canLink) && (
    <div className="insp-row">
      {anyLinked && (
        <button
          title="Make the picture and its sound separate clips, so each can be moved and trimmed on its own (Ctrl+L)"
          onClick={() => {
            try {
              unlinkClips()
            } catch (e) {
              tell(e)
            }
          }}
        >
          Unlink picture and sound
        </button>
      )}
      {canLink && (
        <button
          title="Link the selected clips so they are selected, moved and trimmed together (Ctrl+L)"
          onClick={() => {
            try {
              linkClips()
            } catch (e) {
              tell(e)
            }
          }}
        >
          Link these clips
        </button>
      )}
    </div>
  )
  const speedBlock = (timed.length > 0 || frozen) && (
    <>
      {linkRow}
      <SectionHead>Speed</SectionHead>
      {timed.length > 0 && (
        <>
          <div className="looks">
            {[25, 50, 75, 100, 150, 200, 400].map((pct) => (
              <button
                key={pct}
                className={Math.abs(speedNow * 100 - pct) < 0.5 ? 'on' : ''}
                title={pct < 100 ? 'Slow motion' : pct > 100 ? 'Faster' : 'Normal speed'}
                onClick={() => {
                  try {
                    setSpeed({ ids: timed.map((c) => c.id), speed: pct / 100, ripple })
                  } catch (e) {
                    tell(e)
                  }
                }}
              >
                {pct}%
              </button>
            ))}
          </div>
          <div className="insp-row">
            <span>Speed</span>
            <input
              type="number"
              min={10}
              max={1600}
              step={5}
              key={`${timed[0].id}:${speedNow}`}
              defaultValue={Math.round(speedNow * 100)}
              style={{ width: 70 }}
              title="Any speed in percent. Press Enter."
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                try {
                  setSpeed({ ids: timed.map((c) => c.id), speed: Number(e.currentTarget.value) / 100, ripple })
                } catch (err) {
                  tell(err)
                }
                e.currentTarget.blur()
              }}
            />
            <span style={{ width: 'auto' }}>% · {timed[0].duration.toFixed(2)}s long</span>
          </div>
          <div className="insp-row">
            <label title="On: the clips after this one move along, so nothing is covered and no gap is left. Off: a faster clip leaves a gap, a slower one stops at the next clip.">
              <input type="checkbox" checked={ripple} onChange={(e) => setRipple(e.target.checked)} /> Move the clips after it
            </label>
          </div>
          <ReverseControls clips={timed} />
          <div className="insp-row">
            <span title="A speed ramp: the speed changes along the clip. ◇ adds a keyframe for the speed at the playhead; add one, move the playhead, add another with a different speed.">Over the clip</span>
            <KeyButtons clip={timed[0]} ids={timed.map((c) => c.id)} prop="speed" />
            {hasRamp_(timed[0]) && (
              <span className="chip on" title="The speed at the playhead">
                {Math.round(speedAt_(timed[0], time - timed[0].start) * 100)}% here
              </span>
            )}
          </div>
          <div className="looks">
            {(
              [
                ['Slow down', 'Normal speed, then down to 40% across the middle of the clip', [[0.25, speedNow], [0.75, 0.4]]],
                ['Speed up', 'Normal speed, then up to 250% across the middle of the clip', [[0.25, speedNow], [0.75, 2.5]]],
                ['Slow in the middle', 'Down to 40% for the middle of the clip, then back up', [[0.2, speedNow], [0.4, 0.4], [0.6, 0.4], [0.8, speedNow]]]
              ] as [string, string, [number, number][]][]
            ).map(([name, what, points]) => (
              <button
                key={name}
                title={`${what}. The clip keeps its length; the Curves panel shows the speed as a line you can drag.`}
                onClick={() => {
                  try {
                    const c = timed[0]
                    setRamp_({ ids: [c.id], points: points.map(([at, speed]) => ({ time: c.start + c.duration * at, speed })), ease: 'inout' })
                  } catch (e) {
                    tell(e)
                  }
                }}
              >
                {name}
              </button>
            ))}
            {hasRamp_(timed[0]) && (
              <button title="Back to one even speed for the whole clip" onClick={() => clearKeyframes({ ids: [timed[0].id], prop: 'speed' })}>
                Even speed again
              </button>
            )}
          </div>
          {hasRamp_(timed[0]) && <p className="muted small">The speed changes along this clip (a speed ramp). The clip keeps its length; its sound follows. Press Curves above the timeline to see the speed as a line and drag its points.</p>}
        </>
      )}
      {frozen && (
        <div className="insp-row">
          <span>Hold for</span>
          <input
            type="number"
            min={0.1}
            max={600}
            step={0.5}
            key={`${frozen.id}:${frozen.duration}`}
            defaultValue={Math.round(frozen.duration * 100) / 100}
            style={{ width: 70 }}
            title="How long this freeze frame lasts, in seconds. Press Enter. The clips after it move along."
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              try {
                setFreezeLength({ id: frozen.id, duration: Number(e.currentTarget.value) })
              } catch (err) {
                tell(err)
              }
              e.currentTarget.blur()
            }}
          />
          <span style={{ width: 'auto' }}>s · a freeze frame</span>
        </div>
      )}
      {clips.some((c) => !isDrawn(c) && !c.freeze) && (
        <div className="insp-row">
          <button
            title="Hold the frame under the playhead: the clip is cut there, a still of that frame goes in, and what follows moves later"
            onClick={() => {
              try {
                freezeFrame({ duration: freezeLen })
              } catch (e) {
                tell(e)
              }
            }}
          >
            Freeze frame at playhead
          </button>
          <input type="number" min={0.1} max={60} step={0.5} value={freezeLen} style={{ width: 56 }} onChange={(e) => setFreezeLen(Math.max(0.1, Number(e.target.value) || 2))} title="How long to hold it, in seconds" />
          <span style={{ width: 'auto' }}>s</span>
        </div>
      )}
    </>
  )

  if (!allSel.length) {
    return (
      <div className="inspector">
        <div className="empty">
          Click a clip on the timeline to change it here: the words and look of a text, or the place, size, color and fades of a video clip. Press <b>T</b>{' '}
          to add text.
        </div>
      </div>
    )
  }
  if (!clips.length) {
    const m = project.media.find((x) => x.id === allSel[0].mediaId)
    return (
      <div className="inspector">
        <div className="insp-title">{allSel.length > 1 ? `${allSel.length} audio clips` : allSel[0].name || m?.name || 'Audio clip'}</div>
        {speedBlock}
        {fadesBlock}
      </div>
    )
  }

  // ---------- a 3D shot ----------
  if (scenes.length)
    return (
      <div className="inspector">
        <ScenePanel clip={scenes[0]} />
        {fadesBlock}
        <BlendControls clip={scenes[0]} ids={[scenes[0].id]} />
        <MaskControls clip={scenes[0]} ids={[scenes[0].id]} frame />
      </div>
    )

  // ---------- a shape ----------
  if (shapes.length) {
    const ids = new Set(shapes.map((c) => c.id))
    const idList = [...ids]
    const first = shapes[0]
    const sh = first.shape!
    const keyed = (prop: KeyProp) => !!first.keys?.[prop]?.length
    const val = (prop: KeyProp) => propAt(first, prop, time) // as it is at the playhead
    const liveS = (patch: Partial<ShapeProps>) => {
      begin()
      setLive(withShape(getState().project, ids, patch))
    }
    const setS = (patch: Partial<ShapeProps>) => commit(withShape(getState().project, ids, patch))
    // change one thing: an animated one gets a keyframe at the playhead, a plain one just changes
    const liveKey = (prop: KeyProp, value: number, plain: Partial<ShapeProps>) => {
      if (keyed(prop)) {
        begin()
        setKeyframe({ ids: idList, prop, value, live: true })
      } else liveS(plain)
    }
    const resetKey = (prop: KeyProp, plain: Partial<ShapeProps>) => (keyed(prop) ? clearKeyframes({ ids: idList, prop }) : setS(plain))
    const kb = (prop: KeyProp) => <KeyButtons clip={first} ids={idList} prop={prop} />
    const pct = (v: number) => `${Math.round(v * 100)}%`
    const { width: W, height: H } = project.settings
    const isLine = sh.type === 'line'
    void shapeAt
    return (
      <div className="inspector">
        <div className="insp-title">{shapes.length > 1 ? `${shapes.length} shapes` : sh.name || 'Shape'}</div>
        <div className="insp-row">
          <span>Shape</span>
          <select value={sh.type} onChange={(e) => setS({ type: e.target.value as ShapeProps['type'] })}>
            <option value="rect">Rectangle</option>
            <option value="ellipse">Circle / oval</option>
            <option value="triangle">Triangle</option>
            <option value="line">Line</option>
          </select>
        </div>

        <SectionHead>Color</SectionHead>
        <div className="insp-row">
          <span>Color</span>
          <input type="color" value={sh.fill} onChange={(e) => liveS({ fill: e.target.value })} onBlur={finish} />
          {!isLine && (
            <label title="Draw only the outline (set its thickness below)">
              <input type="checkbox" checked={sh.noFill} onChange={(e) => setS({ noFill: e.target.checked, strokeWidth: e.target.checked && !sh.strokeWidth ? 0.4 : sh.strokeWidth })} /> Outline only
            </label>
          )}
        </div>
        <Slider label="Solid" min={0} max={1} step={0.01} value={sh.fillAlpha} show={pct(sh.fillAlpha)} onLive={(v) => liveS({ fillAlpha: v })} onDone={finish} onReset={() => setS({ fillAlpha: 1 })} />
        <div className="insp-row">
          <span>Gradient</span>
          <select value={sh.gradient} onChange={(e) => setS({ gradient: e.target.value as ShapeProps['gradient'] })}>
            <option value="none">None (one color)</option>
            <option value="linear">Across the shape</option>
            <option value="radial">From the middle out</option>
          </select>
        </div>
        {sh.gradient !== 'none' && (
          <>
            <div className="insp-row">
              <span>Second color</span>
              <input type="color" value={sh.fill2} onChange={(e) => liveS({ fill2: e.target.value })} onBlur={finish} />
              <button title="Swap the two colors" onClick={() => setS({ fill: sh.fill2, fill2: sh.fill, fillAlpha: sh.fill2Alpha, fill2Alpha: sh.fillAlpha })}>
                Swap
              </button>
            </div>
            <Slider label="Solid" min={0} max={1} step={0.01} value={sh.fill2Alpha} show={pct(sh.fill2Alpha)} onLive={(v) => liveS({ fill2Alpha: v })} onDone={finish} onReset={() => setS({ fill2Alpha: 1 })} hint="How solid the second color is. 0% makes the gradient fade to nothing." />
            {sh.gradient === 'linear' && (
              <Slider label="Direction" min={0} max={360} step={1} value={((sh.angle % 360) + 360) % 360} show={`${Math.round(((sh.angle % 360) + 360) % 360)}°`} onLive={(v) => liveS({ angle: v })} onDone={finish} onReset={() => setS({ angle: 0 })} hint="0° runs left to right, 90° top to bottom." />
            )}
          </>
        )}
        {!isLine && (
          <>
            <SectionHead>Outline and corners</SectionHead>
            <div className="insp-row">
              <span>Outline</span>
              <input type="color" value={sh.stroke} onChange={(e) => liveS({ stroke: e.target.value })} onBlur={finish} />
            </div>
            <Slider label="Thickness" min={0} max={5} step={0.05} value={sh.strokeWidth} show={sh.strokeWidth ? sh.strokeWidth.toFixed(2) : 'off'} onLive={(v) => liveS({ strokeWidth: v })} onDone={finish} onReset={() => setS({ strokeWidth: 0 })} />
            {sh.type === 'rect' && <Slider label="Round" min={0} max={1} step={0.01} value={sh.radius} show={pct(sh.radius)} onLive={(v) => liveS({ radius: v })} onDone={finish} onReset={() => setS({ radius: 0 })} />}
          </>
        )}
        {isLine && (
          <div className="insp-row">
            <label>
              <input type="checkbox" checked={sh.radius > 0} onChange={(e) => setS({ radius: e.target.checked ? 1 : 0 })} /> Round ends
            </label>
          </div>
        )}

        <SectionHead>Place and size</SectionHead>
        <div className="insp-row">
          <button onClick={() => setS({ x: 0.5, y: 0.5, anchor: 'center' })} title="Put it in the middle of the picture">
            Centre
          </button>
          <button onClick={() => setS({ x: 0.5, y: 0.5, w: 1, h: 1, anchor: 'center', rotation: 0 })} title="Cover the whole picture">
            Fill the frame
          </button>
          {!isLine && (
            <button onClick={() => setS({ h: Math.round(((sh.w * W) / H) * 10000) / 10000 })} title="Make it as tall as it is wide: a true square or circle">
              Square
            </button>
          )}
        </div>
        <div className="insp-row">
          <span>Grows from</span>
          <select value={sh.anchor} onChange={(e) => setS({ anchor: e.target.value as ShapeProps['anchor'] })} title="The point that stays put when the shape changes size or turns. Left: a bar that wipes in from the left.">
            <option value="center">Its middle</option>
            <option value="left">Its left edge</option>
            <option value="right">Its right edge</option>
            <option value="top">Its top edge</option>
            <option value="bottom">Its bottom edge</option>
          </select>
        </div>
        <Slider label="Width" min={0} max={1.2} step={0.001} value={val('w')} show={pct(val('w'))} onLive={(v) => liveKey('w', v, { w: v })} onDone={finish} keys={kb('w')} />
        <Slider label={isLine ? 'Thickness' : 'Height'} min={0} max={isLine ? 0.1 : 1.2} step={isLine ? 0.0005 : 0.001} value={val('h')} show={isLine ? `${(val('h') * 100).toFixed(1)}%` : pct(val('h'))} onLive={(v) => liveKey('h', v, { h: v })} onDone={finish} keys={kb('h')} />
        <Slider label="Left / right" min={-0.5} max={1.5} typeMin={-5} typeMax={6} step={0.001} value={val('x')} show={pct(val('x'))} onLive={(v) => liveKey('x', v, { x: v })} onDone={finish} onReset={() => resetKey('x', { x: 0.5 })} keys={kb('x')} />
        <Slider label="Up / down" min={-0.5} max={1.5} typeMin={-5} typeMax={6} step={0.001} value={val('y')} show={pct(val('y'))} onLive={(v) => liveKey('y', v, { y: v })} onDone={finish} onReset={() => resetKey('y', { y: 0.5 })} keys={kb('y')} />
        <Slider label="Turn" min={-180} max={180} step={1} value={Math.max(-180, Math.min(180, val('rotation')))} show={`${Math.round(val('rotation'))}°`} onLive={(v) => liveKey('rotation', v, { rotation: v })} onDone={finish} onReset={() => resetKey('rotation', { rotation: 0 })} keys={kb('rotation')} />
        <Slider
          label="Size"
          min={0}
          max={3}
          step={0.01}
          value={val('scale')}
          show={pct(val('scale'))}
          disabled={!keyed('scale')}
          hint={keyed('scale') ? 'Grows or shrinks the whole shape over time (100% = the width and height above).' : 'For pop-in and grow moves: click ◇ to start animating the size.'}
          onLive={(v) => liveKey('scale', v, {})}
          onDone={finish}
          keys={kb('scale')}
        />
        <Slider label="Opacity" min={0} max={1} step={0.01} value={val('opacity')} show={pct(val('opacity'))} onLive={(v) => liveKey('opacity', v, { opacity: v })} onDone={finish} onReset={() => resetKey('opacity', { opacity: 1 })} keys={kb('opacity')} />
        <KeysBlock clip={first} ids={idList} props={['w', 'h', 'x', 'y', 'rotation', 'scale', 'opacity']} />
        <p className="muted small">You can also drag the shape in the picture and drag a corner to resize it. Drag the clip on the timeline to change when it shows.</p>
        {fadesBlock}
        <BlendControls clip={first} ids={idList} />
        <MaskControls clip={first} ids={idList} frame />
      </div>
    )
  }

  // ---------- text ----------
  if (texts.length) {
    const ids = new Set(texts.map((c) => c.id))
    const t = texts[0].text!
    const live = (patch: Partial<TextProps>) => {
      begin()
      setLive(withText(getState().project, ids, patch))
    }
    const set = (patch: Partial<TextProps>) => commit(withText(getState().project, ids, patch))
    // with keyframes the title is wherever its animation has it at the playhead
    const first = texts[0]
    const idList = [...ids]
    const now = first.keys ? textAt(first, time) : t
    const keyed = (prop: KeyProp) => !!first.keys?.[prop]?.length
    // change one thing: an animated one gets a keyframe at the playhead, a plain one just changes
    const liveKey = (prop: KeyProp, value: number, plain: Partial<TextProps>) => {
      if (keyed(prop)) {
        begin()
        setKeyframe({ ids: idList, prop, value, live: true })
      } else live(plain)
    }
    const resetKey = (prop: KeyProp, plain: Partial<TextProps>) => (keyed(prop) ? clearKeyframes({ ids: idList, prop }) : set(plain))
    const anim = texts[0].anim
    const preset = findPreset(anim?.preset)
    const knobs = anim ? knobsOf(anim) : {}
    // change a setting of the preset while dragging (one undo step when you let go)
    const liveAnim = (patch: Parameters<typeof withAnim>[2]) => {
      begin()
      setLive(withAnim(getState().project, ids, patch))
    }
    return (
      <div className="inspector">
        <div className="insp-title">{texts.length > 1 ? `${texts.length} text clips` : 'Text'}</div>
        <textarea ref={textRef} value={t.text} onChange={(e) => live({ text: e.target.value })} onBlur={finish} placeholder="Type your text" />
        <SectionHead>Styles</SectionHead>
        <Looks kind="text" />
        <SectionHead>Motion</SectionHead>
        <div className="insp-row">
          <select
            value={preset?.name || ''}
            title="Animate this title with a motion preset"
            onChange={(e) => {
              try {
                setMotion({ ids: [...ids], preset: e.target.value || null })
                engine.seek(texts[0].start)
                engine.play()
              } catch (err) {
                setState({ status: String((err as Error).message) })
              }
            }}
          >
            <option value="">No animation</option>
            {MOTION_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            disabled={!preset}
            title="Play this title from its start"
            onClick={() => {
              engine.seek(texts[0].start)
              engine.play()
            }}
          >
            ▶
          </button>
        </div>
        {preset && (
          <>
            <p className="muted small">
              {preset.what} <b>Text:</b> {preset.text}
            </p>
            <div className="insp-row">
              <span>Accent color</span>
              <input
                type="color"
                value={anim?.accent || preset.accent}
                onChange={(e) => {
                  begin()
                  setLive(withAnim(getState().project, ids, { accent: e.target.value }))
                }}
                onBlur={finish}
              />
              {preset.name === 'Stack Build' && (
                <input
                  type="color"
                  title="Color of the first label"
                  value={anim?.second || '#5A1A2B'}
                  onChange={(e) => {
                    begin()
                    setLive(withAnim(getState().project, ids, { second: e.target.value }))
                  }}
                  onBlur={finish}
                />
              )}
            </div>
            <Slider
              label="Speed"
              min={0.25}
              max={3}
              step={0.05}
              value={anim?.speed || 1}
              show={`${Math.round((anim?.speed || 1) * 100)}%`}
              hint="How fast the whole move plays. Double-click to reset."
              onLive={(v) => liveAnim({ speed: v })}
              onDone={finish}
              onReset={() => setMotion({ ids: [...ids], speed: 1 })}
            />
            <Slider
              label="Starts after"
              min={0}
              max={3}
              step={0.05}
              value={anim?.delay || 0}
              show={`${(anim?.delay || 0).toFixed(2)}s`}
              hint="How long the title waits before it starts moving. Double-click to reset."
              onLive={(v) => liveAnim({ delay: v })}
              onDone={finish}
              onReset={() => setMotion({ ids: [...ids], delay: 0 })}
            />
            {!preset.noOut && (
              <div className="insp-row">
                <label title="At the end of the clip the title leaves the way it came in: the same move, backwards">
                  <input type="checkbox" checked={!!anim?.out} onChange={(e) => setMotion({ ids: [...ids], out: e.target.checked })} /> Play it backwards at the end
                </label>
              </div>
            )}
            {preset.knobs.map((kn) =>
              kn.toggle ? (
                <div className="insp-row" key={kn.id}>
                  <label title={kn.hint}>
                    <input type="checkbox" checked={knobs[kn.id] > 0} onChange={(e) => setMotion({ ids: [...ids], set: { [kn.id]: e.target.checked ? 1 : 0 } })} /> {kn.label}
                  </label>
                </div>
              ) : (
                <Slider
                  key={kn.id}
                  label={kn.label}
                  min={kn.min}
                  max={kn.max}
                  step={kn.step}
                  value={knobs[kn.id]}
                  show={kn.step >= 1 ? `${Math.round(knobs[kn.id])}` : knobs[kn.id].toFixed(2)}
                  hint={`${kn.hint ? kn.hint + ' ' : ''}Double-click to put back ${kn.value}.`}
                  onLive={(v) => liveAnim({ set: { [kn.id]: v } })}
                  onDone={finish}
                  onReset={() => setMotion({ ids: [...ids], set: { [kn.id]: kn.value } })}
                />
              )
            )}
            <div className="insp-row">
              <button onClick={() => setMotion({ ids: [...ids], reset: true })} title="Put the speed, delay and every setting of this preset back to how it was approved">
                Reset settings
              </button>
            </div>
          </>
        )}
        <div className="insp-row">
          <span>Font</span>
          <select value={t.font} onChange={(e) => set({ font: e.target.value })} style={{ fontFamily: `"${t.font}"` }}>
            {(fonts.includes(t.font) ? fonts : [t.font, ...fonts]).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="insp-row">
          <span>Style</span>
          <button className={t.bold ? 'on' : ''} onClick={() => set({ bold: !t.bold })} title="Bold">
            <b>B</b>
          </button>
          <button className={t.italic ? 'on' : ''} onClick={() => set({ italic: !t.italic })} title="Italic">
            <i>I</i>
          </button>
          {(['left', 'center', 'right'] as const).map((a) => (
            <button key={a} className={t.align === a ? 'on' : ''} onClick={() => set({ align: a })} title={`Align ${a}`}>
              {a === 'left' ? '⇤' : a === 'center' ? '↔' : '⇥'}
            </button>
          ))}
          <input type="color" value={t.color} onChange={(e) => live({ color: e.target.value })} onBlur={finish} title="Text color" />
        </div>
        <Slider
          label="Size"
          min={1}
          max={40}
          step={0.1}
          value={now.size}
          show={`${now.size.toFixed(1)}`}
          onLive={(v) => liveKey('scale', v / t.size, { size: v })}
          onDone={finish}
          keys={<KeyButtons clip={first} ids={idList} prop="scale" />}
        />
        <Slider
          label="Opacity"
          min={0}
          max={1}
          step={0.01}
          value={now.opacity ?? 1}
          show={`${Math.round((now.opacity ?? 1) * 100)}%`}
          onLive={(v) => liveKey('opacity', v, { opacity: v })}
          onDone={finish}
          onReset={() => resetKey('opacity', { opacity: 1 })}
          keys={<KeyButtons clip={first} ids={idList} prop="opacity" />}
        />
        <Slider
          label="Turn"
          min={-180}
          max={180}
          step={1}
          value={Math.max(-180, Math.min(180, now.rotation || 0))}
          show={`${Math.round(now.rotation || 0)}°`}
          hint="Turns the title around its own middle. Double-click to put it straight again."
          onLive={(v) => liveKey('rotation', v, { rotation: v })}
          onDone={finish}
          onReset={() => resetKey('rotation', { rotation: 0 })}
          keys={<KeyButtons clip={first} ids={idList} prop="rotation" />}
        />

        <SectionHead>Outline and shadow</SectionHead>
        <Slider label="Outline" min={0} max={30} step={0.5} value={t.outline} show={t.outline ? `${t.outline}` : 'off'} onLive={(v) => live({ outline: v })} onDone={finish} onReset={() => set({ outline: 0 })} />
        <div className="insp-row">
          <span>Outline color</span>
          <input type="color" value={t.outlineColor} onChange={(e) => live({ outlineColor: e.target.value })} onBlur={finish} />
          <label>
            <input type="checkbox" checked={t.shadow} onChange={(e) => set({ shadow: e.target.checked })} /> Drop shadow
          </label>
        </div>

        <SectionHead>Background box</SectionHead>
        <div className="insp-row">
          <label>
            <input type="checkbox" checked={t.box} onChange={(e) => set({ box: e.target.checked })} /> Show a box behind the text
          </label>
          {t.box && <input type="color" value={t.boxColor} onChange={(e) => live({ boxColor: e.target.value })} onBlur={finish} title="Box color" />}
        </div>
        {t.box && (
          <Slider label="Box opacity" min={0} max={1} step={0.01} value={t.boxOpacity} show={`${Math.round(t.boxOpacity * 100)}%`} onLive={(v) => live({ boxOpacity: v })} onDone={finish} />
        )}

        <SectionHead>Position</SectionHead>
        <div className="insp-row">
          <button onClick={() => set({ x: 0.5, y: 0.14 })}>Top</button>
          <button onClick={() => set({ x: 0.5, y: 0.5 })}>Middle</button>
          <button onClick={() => set({ x: 0.5, y: 0.82 })}>Lower third</button>
          <button onClick={() => set({ x: 0.5 })} title="Centre left to right">
            Centre ↔
          </button>
        </div>
        <Slider
          label="Left / right"
          min={-0.5}
          max={1.5}
          typeMin={-5}
          typeMax={6}
          step={0.001}
          value={now.x}
          show={`${Math.round(now.x * 100)}%`}
          onLive={(v) => liveKey('x', v, { x: v })}
          onDone={finish}
          onReset={() => resetKey('x', { x: 0.5 })}
          keys={<KeyButtons clip={first} ids={idList} prop="x" />}
        />
        <Slider
          label="Up / down"
          min={-0.5}
          max={1.5}
          typeMin={-5}
          typeMax={6}
          step={0.001}
          value={now.y}
          show={`${Math.round(now.y * 100)}%`}
          onLive={(v) => liveKey('y', v, { y: v })}
          onDone={finish}
          onReset={() => resetKey('y', { y: 0.5 })}
          keys={<KeyButtons clip={first} ids={idList} prop="y" />}
        />
        <KeysBlock clip={first} ids={idList} props={['scale', 'x', 'y', 'opacity', 'rotation']} />
        <p className="muted small">
          You can also drag the text in the picture (it snaps to the centre; hold Alt to stop that) and drag a corner to resize it. Drag the pink clip on
          the timeline to change when it shows and for how long.
        </p>
        {fadesBlock}
        <BlendControls clip={first} ids={idList} />
        <MaskControls clip={first} ids={idList} frame />
      </div>
    )
  }

  // ---------- an adjustment layer ----------
  const adjusts = clips.filter((c) => c.kind === 'adjust')
  if (adjusts.length) {
    const first = adjusts[0]
    const adjIds = adjusts.map((c) => c.id)
    const amount = first.adjust?.amount ?? 1
    return (
      <div className="inspector">
        <div className="insp-title">{first.name || 'Adjustment layer'}</div>
        <p className="muted small">Its color and effects go on everything on the tracks under it, for as long as this clip lasts. Stretch it over the part you want to change.</p>
        <SectionHead>Strength</SectionHead>
        <Slider
          label="Amount"
          min={0}
          max={1}
          step={0.01}
          value={amount}
          show={`${Math.round(amount * 100)}%`}
          hint="How strongly the adjustment shows: 100% is all of it, 50% is half way back to the untouched picture. Double-click for 100%."
          onLive={(v) => {
            begin()
            setLive(withAdjustAmount(getState().project, new Set(adjIds), v))
          }}
          onDone={finish}
          onReset={() => setAdjustment({ ids: adjIds, amount: 1 })}
        />
        <MaskControls clip={first} ids={adjIds} frame />
        <GradeControls clip={first} ids={adjIds} />
        {fadesBlock}
      </div>
    )
  }
  if (!pictures.length) return <div className="inspector"><div className="empty">Select a clip on the timeline to change it.</div></div>

  // ---------- a video or picture clip ----------
  const ids = new Set(pictures.map((c) => c.id))
  const media = project.media.find((m) => m.id === pictures[0].mediaId)

  // ---------- place and size of a video / picture clip ----------
  const pic = pictures[0]
  const picIds = [...ids]
  const tr: Transform = pic.keys ? transformAt(pic, time) : { ...NEUTRAL_TRANSFORM, ...(pic.transform || {}) }
  // change something: an animated property gets a keyframe at the playhead, a plain one just changes
  const liveT = (patch: Partial<Transform>) => {
    begin()
    const plain: Record<string, number | boolean> = {}
    for (const [key, v] of Object.entries(patch) as [keyof Transform, number | boolean][]) {
      if ((key === 'x' || key === 'y' || key === 'scale' || key === 'opacity' || key === 'rotation') && pic.keys?.[key]?.length) setKeyframe({ ids: picIds, prop: key, value: Number(v), live: true })
      else plain[key] = v
    }
    if (Object.keys(plain).length) setLive(withTransform(getState().project, ids, plain as Partial<Transform>))
  }
  const setT = (patch: Partial<Transform>) => {
    const key = Object.keys(patch)[0] as keyof Transform
    if ((key === 'x' || key === 'y' || key === 'scale' || key === 'opacity' || key === 'rotation') && pic.keys?.[key]?.length) clearKeyframes({ ids: picIds, prop: key })
    else commit(withTransform(getState().project, ids, patch))
  }
  const kb = (prop: KeyProp) => <KeyButtons clip={pic} ids={picIds} prop={prop} />
  const pctOf = (v: number) => `${Math.round(v * 100)}%`
  // the file's own size against the frame: "Size 100%" only says it fits, not how much detail there is to zoom into
  const facts = media?.width && media.height ? sizeFacts(project.settings.width, project.settings.height, media.width, media.height, tr.scale) : null
  const sharpTo = facts ? Math.floor(facts.real * 100 + 0.0001) : 0 // as the Size slider counts, in percent
  const soft = !!facts && facts.shown > 1.005
  const crops: ['cropL' | 'cropR' | 'cropT' | 'cropB', string][] = [
    ['cropL', 'Crop left'],
    ['cropR', 'Crop right'],
    ['cropT', 'Crop top'],
    ['cropB', 'Crop bottom']
  ]

  return (
    <div className="inspector">
      <div className="insp-title">{pictures.length > 1 ? `${pictures.length} clips` : pictures[0].name || media?.name || 'Clip'}</div>
      {media?.sequenceId && (
        <div className="insp-row">
          <button onClick={() => tellT(() => openSequence({ id: media.sequenceId! }))} title="Open that sequence to change what is in it. Changes show here too.">
            Open this sequence
          </button>
          <span className="muted small">This clip is a whole sequence.</span>
        </div>
      )}
      {media?.sequenceId && (
        <div className="muted small nest-see-note" title="A sequence with only titles, shapes or a logo in it can sit over your footage as one clip: the footage shows around them. A sequence filled by footage covers what is under it.">
          Where it has no picture, what is under it shows through.
        </div>
      )}
      <SectionHead>Place and size</SectionHead>
      <div className="insp-row">
        <button onClick={() => setTransform({ ids: [...ids], fit: 'fit' })} title="Show the whole picture inside the frame">
          Fit
        </button>
        <button onClick={() => setTransform({ ids: [...ids], fit: 'fill' })} title="Make it cover the whole frame, with no bars (the edges that do not fit are cut off)">
          Fill
        </button>
        <button
          onClick={() => setTransform({ ids: [...ids], fit: 'real' })}
          title={
            facts
              ? `Show the file at its own size: one pixel of it for one pixel of the frame (Size ${sharpTo}%). This is how Premiere places a clip. A file bigger than the frame then looks zoomed in; a smaller one sits in the middle with room around it.`
              : 'Show the file at its own size: one pixel of it for one pixel of the frame'
          }
        >
          Real size
        </button>
        <button onClick={() => setTransform({ ids: [...ids], reset: true })} title="Back to normal: centred, fitting the frame, nothing cropped">
          Reset
        </button>
        <button onClick={() => setState({ moveClip: pictures[0].id })} title="A selected clip already has its box in the picture: drag it to move the clip, drag a corner to resize it. This button keeps the box on this clip (also over a title that lies on it) until you click outside it or press Escape.">
          Move in picture
        </button>
      </div>
      <Slider label="Size" min={0.1} max={4} typeMin={0.05} typeMax={10} step={0.01} value={tr.scale} show={pctOf(tr.scale)} onLive={(v) => liveT({ scale: v })} onDone={finish} onReset={() => setT({ scale: 1 })} keys={kb('scale')} mark={facts ? facts.real : undefined} />
      {facts && !media?.sequenceId && (
        <div
          className={`size-facts ${soft ? 'soft' : ''}`}
          title={[
            'Size 100% means the whole picture fits the frame, whatever size the file is. This line says how big the file really is.',
            'The editor always works from the original file, so zooming in uses the detail that is there. Past the sharp point the picture is being enlarged and starts to look soft.',
            'The small tick on the Size slider is that point. "Real size" jumps to it.'
          ].join(String.fromCharCode(10))}
        >
          File {media!.width} × {media!.height}, frame {project.settings.width} × {project.settings.height}. Shown at {Math.round(facts.shown * 100)}% of its real size.{' '}
          {soft ? `Enlarged: sharp only up to Size ${sharpTo}%.` : sharpTo > Math.round(tr.scale * 100) ? `Sharp up to Size ${sharpTo}%.` : 'This is its real size.'}
        </div>
      )}
      <Slider label="Left / right" min={-0.5} max={1.5} typeMin={-5} typeMax={6} step={0.001} value={tr.x} show={pctOf(tr.x)} onLive={(v) => liveT({ x: v })} onDone={finish} onReset={() => setT({ x: 0.5 })} keys={kb('x')} />
      <Slider label="Up / down" min={-0.5} max={1.5} typeMin={-5} typeMax={6} step={0.001} value={tr.y} show={pctOf(tr.y)} onLive={(v) => liveT({ y: v })} onDone={finish} onReset={() => setT({ y: 0.5 })} keys={kb('y')} />
      <Slider label="Opacity" min={0} max={1} step={0.01} value={tr.opacity} show={pctOf(tr.opacity)} onLive={(v) => liveT({ opacity: v })} onDone={finish} onReset={() => setT({ opacity: 1 })} keys={kb('opacity')} />
      <Slider
        label="Turn"
        min={-180}
        max={180}
        step={1}
        value={Math.max(-180, Math.min(180, tr.rotation || 0))}
        show={`${Math.round(tr.rotation || 0)}°`}
        hint="Turns the picture around its own centre. Double-click to put it straight again."
        onLive={(v) => liveT({ rotation: v })}
        onDone={finish}
        onReset={() => setT({ rotation: 0 })}
        keys={kb('rotation')}
      />
      <div className="insp-row">
        <button className={tr.flipH ? 'on' : ''} onClick={() => commit(withTransform(getState().project, ids, { flipH: !tr.flipH }))} title="Mirror it left to right">
          Flip ↔
        </button>
        <button className={tr.flipV ? 'on' : ''} onClick={() => commit(withTransform(getState().project, ids, { flipV: !tr.flipV }))} title="Turn it upside down">
          Flip ↕
        </button>
        <button onClick={() => setT({ rotation: ((((Math.round((tr.rotation || 0) / 90) + 1) * 90 + 180) % 360) + 360) % 360 - 180 })} title="A quarter turn to the right">
          Turn 90°
        </button>
      </div>
      <KeysBlock clip={pic} ids={picIds} props={['scale', 'x', 'y', 'opacity', 'rotation']} />
      {crops.map(([key, label]) => (
        <Slider key={key} label={label} min={0} max={0.9} step={0.005} value={tr[key]} show={pctOf(tr[key])} onLive={(v) => liveT({ [key]: v })} onDone={finish} onReset={() => setT({ [key]: 0 })} />
      ))}
      {speedBlock}
      <StabilizeControls clip={pic} ids={picIds} />
      {fadesBlock}
      <GradeControls clip={pic} ids={picIds} />
      <BlendControls clip={pic} ids={picIds} />
      <MaskControls clip={pic} ids={picIds} />
    </div>
  )
}
