import { useRef } from 'react'
import { ClipFx, FX_LIMITS, GRADE_LIMITS } from '../../../shared/fx'
import { activeLuts, Clip, ClipColor, COLOR_LOOKS, lutsOf, NEUTRAL_COLOR, Project, slidersNeutral } from '../../../shared/project'
import { AREA_EFFECTS, areaEffect, setClipColor, setEffects } from '../actions'
import { ColorWheels } from './ColorWheels'
import { limitsEffects } from '../../../shared/mask'
import { withClipColor, withFx } from '../ops'
import { commit, getState, setLive, setState } from '../store'
import { Slider } from './Inspector'
import { SectionHead } from './Section'

// The Color and Effects settings of a video clip, a picture, or an adjustment layer.
// Every slider and color wheel can be dragged while you watch; double-click one to put it back.
const BASIC: { key: 'contrast' | 'brightness' | 'saturation'; label: string; min: number; max: number }[] = [
  { key: 'contrast', label: 'Contrast', min: 0.5, max: 2 },
  { key: 'brightness', label: 'Brightness', min: 0.5, max: 1.6 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 2 }
]
const FINE: { key: 'temperature' | 'tint' | 'exposure' | 'gamma' | 'blacks'; label: string; hint: string; show: (v: number) => string; unit: number }[] = [
  { key: 'temperature', label: 'Temperature', hint: 'Left is cooler (bluer), right is warmer (more orange).', show: (v) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}`), unit: 100 },
  { key: 'tint', label: 'Tint', hint: 'Left is greener, right is more magenta. For fixing a colour cast.', show: (v) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}`), unit: 100 },
  { key: 'exposure', label: 'Exposure', hint: 'More or less light overall, in stops: +1 is twice the light.', show: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`, unit: 1 },
  { key: 'gamma', label: 'Midtones', hint: 'Lifts or darkens the middle of the picture, leaving pure black and pure white where they are.', show: (v) => v.toFixed(2), unit: 1 },
  { key: 'blacks', label: 'Blacks', hint: 'Right lifts the darkest parts for a faded look; left crushes them deeper.', show: (v) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}`), unit: 100 }
]
// (a ready-made slider look is "on" when the sliders stand where it puts them, whatever LUT files the clip has)
const sliders = (c: ClipColor) => JSON.stringify({ ...NEUTRAL_COLOR, ...c, lut: undefined, lutAmount: undefined, luts: undefined })
const same = (a: ClipColor, b: ClipColor) => sliders(a) === sliders(b)
// (every clip's color and effects, to tell whether a drag changed anything in the end)
const looks = (p: Project) => JSON.stringify(p.clips.map((c) => [c.color || null, c.fx || null]))

export function GradeControls({ clip, ids }: { clip: Clip; ids: string[] }) {
  const before = useRef<Project | null>(null) // the project when a drag started, for one undo step
  const set = new Set(ids)
  const color: ClipColor = { ...NEUTRAL_COLOR, ...(clip.color || {}) }
  const fx: ClipFx = clip.fx || {}
  const onClip = lutsOf(clip.color)
  const shown = useRef<Project | null>(null) // the project as this panel last showed it while dragging
  const live = (next: Project) => {
    if (!before.current) before.current = getState().project
    shown.current = next
    setLive(next)
  }
  const finish = () => {
    const start = before.current
    before.current = null
    const now = getState().project
    if (!start || now === start) return
    // (something else changed the project meanwhile, an undo say: this drag is no longer the last word)
    if (now !== shown.current) return
    // (back where it started, as after a double-click on a wheel that was off: no undo step for nothing)
    if (looks(now) === looks(start)) return setLive(start)
    commit(now, start)
  }
  const liveColor = (key: keyof ClipColor, value: ClipColor[keyof ClipColor]) => live(withClipColor(getState().project, set, { ...color, [key]: value }))
  const liveFx = (patch: Partial<ClipFx>) => live(withFx(getState().project, set, patch))
  const untouched = !clip.color && !clip.fx
  return (
    <>
      <SectionHead>Color</SectionHead>
      <div className="insp-row lut-row">
        <button
          className={`lut-open ${onClip.length ? 'on' : ''}`}
          title="A LUT is a ready-made color look in a small .cube file. They have a tab of their own: add as many files as you like there, and switch them on and off for this clip."
          onClick={() => setState({ sideTab: 'luts' })}
        >
          {onClip.length ? `LUT files on this clip: ${onClip.map((l) => l.name).join(', ')}` : 'LUT files…'}
        </button>
      </div>
      <div className="looks">
        {Object.entries(COLOR_LOOKS).map(([name, look]) => (
          <button key={name} className={same(look, color) ? 'on' : ''} onClick={() => setClipColor({ ids, look: name })}>
            {name}
          </button>
        ))}
      </div>
      {BASIC.map((s) => (
        <Slider
          key={s.key}
          label={s.label}
          min={s.min}
          max={s.max}
          step={0.01}
          value={color[s.key]}
          show={`${Math.round(color[s.key] * 100)}%`}
          onLive={(v) => liveColor(s.key, v)}
          onDone={finish}
          onReset={() => setClipColor({ ids, color: { [s.key]: 1 } })}
        />
      ))}
      {FINE.map((s) => {
        const [min, max, dflt] = GRADE_LIMITS[s.key]
        const value = color[s.key] ?? dflt
        return (
          <Slider
            key={s.key}
            label={s.label}
            min={min}
            max={max}
            step={0.01}
            value={value}
            show={s.show(value)}
            unit={s.unit}
            hint={`${s.hint} Double-click to reset.`}
            onLive={(v) => liveColor(s.key, Math.abs(v - dflt) < 0.015 ? dflt : v)}
            onDone={finish}
            onReset={() => setClipColor({ ids, color: { [s.key]: dflt } })}
          />
        )
      })}
      <ColorWheels wheels={color.wheels} onLive={(w) => liveColor('wheels', w)} onDone={finish} />
      <div className="insp-row">
        <button
          className="save-look"
          disabled={!activeLuts(clip.color).length && slidersNeutral(clip.color)}
          title={
            !activeLuts(clip.color).length && slidersNeutral(clip.color)
              ? 'Nothing to save yet: change the color of this clip first.'
              : 'Keeps this clip’s color (its LUTs, these sliders and the wheels) as one LUT file of your own, for any clip and any project. Opens the LUTs tab, where you give it a name.'
          }
          onClick={() => {
            setState({ sideTab: 'luts' })
            setTimeout(() => (document.querySelector('.lut-save input') as HTMLInputElement | null)?.focus(), 80)
          }}
        >
          Save this color as a LUT…
        </button>
      </div>
      <SectionHead>Effects</SectionHead>
      <Slider
        label="Blur"
        min={FX_LIMITS.blur[0]}
        max={FX_LIMITS.blur[1]}
        step={0.05}
        value={fx.blur || 0}
        show={fx.blur ? fx.blur.toFixed(2) : 'off'}
        hint="Softens the picture. The edges stay solid (their pixels are repeated outwards). Double-click to take it off."
        onLive={(v) => liveFx({ blur: v })}
        onDone={finish}
        onReset={() => setEffects({ ids, blur: 0 })}
      />
      <Slider
        label="Sharpen"
        min={FX_LIMITS.sharpen[0]}
        max={FX_LIMITS.sharpen[1]}
        step={0.01}
        value={fx.sharpen || 0}
        show={fx.sharpen ? fx.sharpen.toFixed(2) : 'off'}
        hint="Makes edges crisper. A little goes a long way: too much looks harsh and brings out noise. Double-click to take it off."
        onLive={(v) => liveFx({ sharpen: v })}
        onDone={finish}
        onReset={() => setEffects({ ids, sharpen: 0 })}
      />
      {clip.kind !== 'adjust' && (
        <>
          <SectionHead>Only part of the picture</SectionHead>
          <div className="looks area-effects">
            {AREA_EFFECTS.map((k) => (
              <button
                key={k.id}
                title={`${k.what}\nIt puts a soft oval on the clip (a mask that limits the effects) which you can drag in the picture and change under Mask.`}
                onClick={() => {
                  try {
                    areaEffect({ ids, kind: k.id })
                  } catch (e) {
                    setState({ status: String((e as Error).message || e) })
                  }
                }}
              >
                {k.name}
              </button>
            ))}
          </div>
          <p className="muted small">
            {limitsEffects(clip.mask)
              ? `This clip's blur, sharpen, color and LUTs apply only ${clip.mask!.invert ? 'outside' : 'inside'} its mask (the dashed shape in the picture). Drag the shape to move it; its size, soft edge and Invert are under Mask.`
              : 'One click blurs or darkens only part of this clip, with no copy of the footage. For a shape of your own, use Mask further down and choose Change only this part.'}
          </p>
        </>
      )}
      <div className="insp-row">
        <button
          disabled={untouched}
          title="Take all colour changes and effects off"
          onClick={() => {
            const p = getState().project
            commit(withFx(withClipColor(p, set, null), set, null))
          }}
        >
          Reset color and effects
        </button>
      </div>
      <p className="muted small">What you see here is what exports. Ctrl+Z undoes a change.</p>
    </>
  )
}
