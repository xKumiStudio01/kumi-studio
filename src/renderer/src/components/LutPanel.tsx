import { useRef, useState } from 'react'
import { cleanLutName, lutAmountOf } from '../../../shared/lut'
import { activeLuts, ClipLut, colorControlsInUse, lutsOf, Project, slidersNeutral } from '../../../shared/project'
import { addLut, removeLut, saveGradeAsLut } from '../actions'
import { withClipLuts } from '../ops'
import { commit, getState, setLive, setState, useStore } from '../store'
import { Slider } from './Inspector'
import { SectionHead } from './Section'

// The LUTs tab. A LUT is a ready-made color look in a small file (.cube): see shared/lut.ts.
// Top: the LUTs on the selected clip, each with a tick to switch it on and off and its own
// strength; the picture goes through them from top to bottom. Below: every LUT file there is
// (add as many as you like); click one to put it on the clip, click it again to take it off.
const clean = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const tell = (work: () => unknown) => {
  try {
    const r = work()
    if (r instanceof Promise) r.catch((e) => setState({ status: clean(e) }))
  } catch (e) {
    setState({ status: clean(e) })
  }
}

export function LutPanel() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const library = useStore((s) => s.luts)
  const before = useRef<Project | null>(null) // the project when a drag started, for one undo step
  const [lookName, setLookName] = useState('') // the name typed for "save this color as a LUT"
  const [saving, setSaving] = useState(false)
  const luts = library || []
  const video = new Set(project.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  // (a title or a shape has no footage to put a LUT on)
  const targets = project.clips.filter((c) => selection.includes(c.id) && video.has(c.trackId) && c.kind !== 'text' && c.kind !== 'shape')
  const first = targets[0]
  const ids = new Set(targets.map((c) => c.id))
  const list = lutsOf(first?.color)
  const here = (name: string) => luts.some((l) => l.name.toLowerCase() === name.toLowerCase())
  const media = first ? project.media.find((m) => m.id === first.mediaId) : undefined
  const clipName = first ? (first.kind === 'adjust' ? 'this adjustment layer' : `“${first.name || media?.name || 'this clip'}”`) : ''

  const change = (fn: (l: ClipLut[]) => ClipLut[]) => {
    const p = getState().project
    const next = withClipLuts(p, ids, fn)
    if (next !== p) commit(next)
  }
  const live = (fn: (l: ClipLut[]) => ClipLut[]) => {
    if (!before.current) before.current = getState().project
    setLive(withClipLuts(getState().project, ids, fn))
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  // ---- this clip's color (its LUTs that are on, then the Color sliders) kept as one LUT file ----
  const lutsOn = activeLuts(first?.color)
  const slidersOn = !!first && !slidersNeutral(first.color)
  const hasLook = !!first && (lutsOn.length > 0 || slidersOn)
  const plainName = first ? first.name || media?.name?.replace(/\.[a-z0-9]+$/i, '') || (first.kind === 'adjust' ? 'Adjustment layer' : 'Clip') : ''
  const defaultLook = cleanLutName(`${plainName} look`)
  const lookParts = [...lutsOn.map((l) => `${l.name}${l.amount < 1 ? ` at ${Math.round(l.amount * 100)}%` : ''}`), ...(slidersOn ? [colorControlsInUse(first?.color)] : [])]
  const notInLook = first ? [...(first.fx?.blur ? ['blur'] : []), ...(first.fx?.sharpen ? ['sharpen'] : []), ...(first.mask ? ['the mask'] : [])] : []
  const saveLook = async () => {
    if (!first || saving) return
    const name = cleanLutName(lookName) || defaultLook
    const have = luts.find((l) => same(l.name, name))
    if (have && have.where !== 'editor') return setState({ status: `A LUT called “${have.name}” came with this project. Give the new one another name.` })
    const ask = [`There is already a LUT called “${have?.name}”.`, 'Replace it with this look? Every clip that uses it, in any project, then shows the new look.', 'Cancel keeps it as it is: type another name to save this look next to it.']
    if (have && !confirm(ask.join(String.fromCharCode(10, 10)))) return
    setSaving(true)
    try {
      await saveGradeAsLut({ id: first.id, name, replace: !!have })
      setLookName('')
    } catch (e) {
      setState({ status: clean(e) })
    } finally {
      setSaving(false)
    }
  }
  // click a file: on the clip if it is not, off it if it is
  const toggleOnClip = (name: string) => {
    if (!first) return setState({ status: 'Click a video clip, a picture or an adjustment layer on the timeline first, then click the LUT to put it on.' })
    change((l) => (l.some((x) => same(x.name, name)) ? l.filter((x) => !same(x.name, name)) : [...l, { name }]))
  }
  const move = (i: number, by: number) =>
    change((l) => {
      const out = [...l]
      const j = i + by
      if (j < 0 || j >= out.length) return l
      ;[out[i], out[j]] = [out[j], out[i]]
      return out
    })

  return (
    <div className="lut-panel">
      <SectionHead id="luts on this clip">{targets.length > 1 ? `On these ${targets.length} clips` : 'On this clip'}</SectionHead>
      {!first && <p className="muted lut-none">Click a video clip, a picture or an adjustment layer on the timeline. Then click a LUT in the list below to put it on.</p>}
      {first && list.length === 0 && <p className="muted small lut-none">No LUT on {clipName} yet. Click one in the list below.</p>}
      {first &&
        list.map((l, i) => {
          const gone = !!library && !here(l.name)
          const amount = lutAmountOf(l.amount)
          return (
            <div className={`lut-on ${l.off ? 'off' : ''}`} key={l.name} data-lut={l.name}>
              <div className="lut-on-head">
                <label title={l.off ? 'Switched off: the picture skips this LUT. Tick to switch it back on.' : 'Untick to see the picture without this LUT (it stays on the clip).'}>
                  <input type="checkbox" checked={!l.off} onChange={(e) => change((x) => x.map((q, k) => (k === i ? { ...q, off: !e.target.checked } : q)))} /> <span className="lut-on-name">{l.name}</span>
                </label>
                {list.length > 1 && (
                  <>
                    <button className="x" disabled={i === 0} title="Apply this one earlier" onClick={() => move(i, -1)}>
                      ▲
                    </button>
                    <button className="x" disabled={i === list.length - 1} title="Apply this one later" onClick={() => move(i, 1)}>
                      ▼
                    </button>
                  </>
                )}
                <button className="x" title="Take this LUT off the clip (the file stays in the list below)" onClick={() => change((x) => x.filter((_, k) => k !== i))}>
                  ×
                </button>
              </div>
              {gone ? (
                <p className="warn small lut-missing">
                  This LUT's file is not on this computer, so the clip shows without it and cannot be exported like this. Click <b>Add LUT files…</b> below and pick its .cube file again, or take it off with ×.
                </p>
              ) : (
                <Slider
                  label="Strength"
                  min={0}
                  max={1}
                  step={0.01}
                  value={amount}
                  show={`${Math.round(amount * 100)}%`}
                  hint="How strongly this LUT shows: 100% is the look as its maker meant it, less mixes it with the picture as it was. Double-click for 100%."
                  disabled={!!l.off}
                  onLive={(v) => live((x) => x.map((q, k) => (k === i ? { ...q, amount: v > 0.985 ? 1 : v } : q)))}
                  onDone={finish}
                  onReset={() => change((x) => x.map((q, k) => (k === i ? { ...q, amount: 1 } : q)))}
                />
              )}
            </div>
          )
        })}
      {first && list.length > 1 && <p className="muted small">The picture goes through these from top to bottom, then through the Color sliders and wheels in the Clip tab.</p>}
      {first && list.length === 1 && <p className="muted small">The picture goes through the LUT first, then through the Color sliders and wheels in the Clip tab. Click another LUT below to add it after this one.</p>}

      {first && (
        <>
          <SectionHead>Save this color as a LUT</SectionHead>
          {hasLook ? (
            <>
              <div className="insp-row lut-save">
                <input
                  type="text"
                  value={lookName}
                  maxLength={80}
                  placeholder={defaultLook}
                  title="The name the new LUT goes by. Leave it empty to use the name shown."
                  onChange={(e) => setLookName(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') void saveLook()
                  }}
                />
                <button
                  className="primary"
                  disabled={saving}
                  title="Works out one LUT file from everything color on this clip and puts it in the list below. The clip itself is not changed."
                  onClick={() => void saveLook()}
                >
                  Save as LUT
                </button>
              </div>
              <p className="muted small lut-save-note">
                Makes one LUT file of your own out of the color of {clipName}: {lookParts.join(', then ')}. It lands in the list below, ready for any clip and any project, and the .cube file works in other editing programs
                too.{notInLook.length ? ` Not part of it: ${notInLook.join(', ')} (a LUT only changes colors).` : ''}
              </p>
            </>
          ) : (
            <p className="muted small lut-none">Nothing to save yet: {clipName} has no color change. Set its color (Clip tab → Color, or a LUT from the list below) and it can be kept here as a LUT of your own.</p>
          )}
        </>
      )}

      <SectionHead>LUT files</SectionHead>
      <div className="insp-row">
        <button className="primary lut-add" title="Pick one or more .cube files. They are copied into the editor's own folder, so they are here in every project; your files stay where they are." onClick={() => tell(() => addLut())}>
          Add LUT files…
        </button>
      </div>
      {library && luts.length === 0 && (
        <p className="muted small">
          No LUT files yet. A LUT is a ready-made color look in a small file ending in <b>.cube</b>: camera makers give them out to turn flat-looking “log” footage into normal color, and colorists share them as film looks. Add
          as many as you like, here or by dropping the files onto the window.
        </p>
      )}
      {luts.map((l) => {
        const on = list.some((x) => same(x.name, l.name))
        return (
          <div
            key={l.name}
            className={`lut-file ${on ? 'on' : ''}`}
            data-lut={l.name}
            title={first ? (on ? `On ${clipName}. Click to take it off.` : `Click to put it on ${clipName}.`) : 'Click a clip on the timeline first, then click this LUT to put it on.'}
            onClick={() => toggleOnClip(l.name)}
          >
            <span className="lut-tick">{on ? '✓' : ''}</span>
            <span className="lut-name">{l.name}</span>
            {l.where === 'project' && <span className="muted small">with this project</span>}
            {l.where === 'editor' && (
              <button
                className="x"
                title="Take this file out of the editor's list (your own .cube file is not touched). Clips that use it then show without it."
                onClick={(e) => {
                  e.stopPropagation()
                  if (confirm(`Take “${l.name}” out of the list of LUT files? Clips that use it will show without it until the file is added again.`)) tell(() => removeLut({ name: l.name }))
                }}
              >
                ×
              </button>
            )}
          </div>
        )
      })}
      {luts.length > 0 && (
        <p className="muted small">
          Click a LUT to put it on the selected clip; click it again to take it off. A clip can carry several. To give a whole section one look, put the LUT on an adjustment layer (Shape ▾ → Adjustment layer). What you
          see is what exports.
        </p>
      )}
    </div>
  )
}
