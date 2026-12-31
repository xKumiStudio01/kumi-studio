// The Clip tab for a 3D shot (shared/scene.ts): the camera, what is in the shot, and how it looks.
// Every control here calls what a command also does (setCamera, setSubject, setScene ...), so an AI
// and a person change a shot the same way. A setting that is animated gets a keyframe at the
// playhead when it is changed, like everything else in the Clip tab.
import { useRef } from 'react'
import { Clip, clipEnd, KeyProp, Project } from '../../../shared/project'
import { keyPropsOf } from '../../../shared/keys'
import { CameraMovement } from './CameraMovement'
import { authoredScene, CAM_RANGE, camProp, cameraWords, colorName, DEFAULT_CAMERA, DEFAULT_SCENE, isSceneKeyProp, partsOf, SCENE_COLORS, SHOT_ANGLES, SUB_RANGE, SUBJECT_KINDS, subjectName, subProp, type CamField, type SceneProps, type SubField, type SubjectKind } from '../../../shared/scene'
import { addSubject, removeSubject, setCamera, setScene, setSubject } from '../actions'
import { withCameraAt, withScene, withSubjectAt } from '../ops'
import { commit, getState, setLive, setState, usePlayhead, useStore } from '../store'
import { KeyButtons, KeysBlock, Slider } from './Inspector'
import { SectionHead } from './Section'

const deg = (v: number) => `${Math.round(v * 10) / 10}°`
const metres = (v: number) => `${Math.round(v * 100) / 100} m`

export function ScenePanel({ clip }: { clip: Clip }) {
  const { time } = usePlayhead()
  const picked = useStore((s) => s.sceneSubject)
  const before = useRef<Project | null>(null) // the project when a live change started, for one undo step
  // (the settings show the shot as it is at the playhead; off the clip, as it is at its nearer end)
  const at = Math.max(clip.start, Math.min(clipEnd(clip), time))
  const sc = authoredScene(clip, at)
  const cam = sc.camera
  // does the camera move in this shot? (any keyframe on one of its settings)
  const camMoves = !!clip.scene?.movement || Object.entries(clip.keys || {}).some(([k, v]) => k.startsWith('cam.') && (v as unknown[] | undefined)?.length)
  const ids = [clip.id]
  const one = new Set(ids)
  const begin = () => {
    if (!before.current) before.current = getState().project
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error)?.message || e) })
    }
  }
  const kb = (prop: KeyProp) => <KeyButtons clip={clip} ids={ids} prop={prop} />

  // ---- the camera ----
  const liveCam = (f: CamField, v: number) => {
    begin()
    setLive(withCameraAt(getState().project, clip.id, { [f]: v }, at))
  }
  const resetCam = (f: CamField) => commit(withCameraAt(getState().project, clip.id, { [f]: DEFAULT_CAMERA[f] }, at))
  const camSlider = (f: CamField, label: string, min: number, max: number, step: number, show: (v: number) => string, hint?: string) => (
    <Slider
      label={label}
      min={min}
      max={max}
      step={step}
      value={Math.max(min, Math.min(max, cam[f]))}
      show={show(cam[f])}
      typeMin={CAM_RANGE[f][0]}
      typeMax={CAM_RANGE[f][1]}
      hint={hint}
      onLive={(v) => liveCam(f, v)}
      onDone={finish}
      onReset={() => resetCam(f)}
      keys={kb(camProp(f))}
    />
  )

  // ---- what is in the shot ----
  const who = sc.subjects.find((s) => s.id === picked)
  const liveSub = (f: SubField, v: number) => {
    if (!who) return
    begin()
    setLive(withSubjectAt(getState().project, clip.id, who.id, { [f]: v }, at))
  }
  const subSlider = (f: SubField, label: string, min: number, max: number, step: number, show: (v: number) => string, reset: number, hint?: string) =>
    who && (
      <Slider
        label={label}
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, who[f] ?? 0))}
        show={show(who[f] ?? 0)}
        typeMin={SUB_RANGE[f][0]}
        typeMax={SUB_RANGE[f][1]}
        hint={hint}
        onLive={(v) => liveSub(f, v)}
        onDone={finish}
        onReset={() => commit(withSubjectAt(getState().project, clip.id, who.id, { [f]: reset }, at))}
        keys={kb(subProp(who.id, f))}
      />
    )

  // ---- how it looks ----
  const liveLook = (patch: Partial<SceneProps>) => {
    begin()
    setLive(withScene(getState().project, one, (x) => ({ ...x, ...patch })))
  }
  const setLook = (patch: Partial<SceneProps>) => commit(withScene(getState().project, one, (x) => ({ ...x, ...patch })))
  const liveColor = (id: string, color: string) => {
    begin()
    setLive(withScene(getState().project, one, (x) => ({ ...x, subjects: x.subjects.map((s) => (s.id === id ? { ...s, color } : s)) })))
  }

  return (
    <>
      <div className="insp-title">{clip.name || sc.name || '3D shot'}</div>
      <p className="muted small scene-says">The camera looks {cameraWords(cam)}.</p>

      <SectionHead>Camera</SectionHead>
      <div className="insp-row scene-angles">
        {SHOT_ANGLES.map((a) => (
          <button key={a.id} className="chip" title={`${a.what}. What the camera looks at, its distance and its lens stay.`} onClick={() => tell(() => setCamera({ id: clip.id, angle: a.id }))}>
            {a.name}
          </button>
        ))}
      </div>
      <div className="insp-row scene-cam-buttons">
        <button className="scene-fit" title="Move the camera back and aim it so that everything in the shot is in the picture. Its angle and its lens stay." onClick={() => tell(() => setCamera({ id: clip.id, fit: true }))}>
          See everything
        </button>
        <button className="scene-reset" title="Put the camera back where a new shot has it: from the front right, 8 m away, 35 mm lens, looking at the middle. Its move in this shot (its keyframes) is taken away too." onClick={() => tell(() => setCamera({ id: clip.id, reset: true }))}>
          Reset camera
        </button>
        <button
          className="scene-still"
          disabled={!camMoves}
          title={camMoves ? 'Take the camera\'s move away: all its keyframes in this shot go, and the camera stays as it is at the playhead. Then frame the shot afresh.' : 'The camera of this shot does not move. (A move is keyframes: the ◇ beside a setting.)'}
          onClick={() => tell(() => setCamera({ id: clip.id, still: true }))}
        >
          Clear move
        </button>
      </div>
      <CameraMovement key={clip.id} clip={clip} at={at} />
      {camSlider('orbit', 'Orbit', -180, 180, 1, deg, 'Around what it looks at: 0° from the front, 90° from the right, 180° from behind. Double-click to reset.')}
      {camSlider('rise', 'Height', -20, 89, 0.5, deg, 'How high the camera is: 0° level with what it looks at, 90° straight down on it. Below 0° it looks up from the ground.')}
      {camSlider('dist', 'Distance', 0.5, 40, 0.1, metres, 'How far the camera is from what it looks at.')}
      {camSlider('lens', 'Lens', 12, 135, 1, (v) => `${Math.round(v)} mm`, 'A short lens (18 to 28 mm) is wide and makes distance look bigger; a long one (85 mm and up) is close and flattens it.')}
      {camSlider('pan', 'Pan', -90, 90, 0.5, deg, 'The camera turned right or left on the spot.')}
      {camSlider('tilt', 'Tilt', -60, 60, 0.5, deg, 'The camera turned up or down on the spot.')}
      {camSlider('roll', 'Roll', -45, 45, 0.5, deg, 'The horizon tipped.')}
      {camSlider('shake', 'Shake', 0, 3, 0.05, (v) => (v > 0 ? `${v.toFixed(2)}°` : 'off'), 'A hand-held wobble. Off: the camera is on a tripod.')}
      <div className="insp-row">
        <span className="muted">It looks at</span>
        {who && (
          <button title={`Turn the camera to ${subjectName(who, sc.subjects)}, where it is at the playhead`} onClick={() => tell(() => setCamera({ id: clip.id, lookAt: who.id }))}>
            {subjectName(who, sc.subjects)}
          </button>
        )}
        <button title="Back to the middle of the scene, at chest height" onClick={() => commit(withCameraAt(getState().project, clip.id, { x: DEFAULT_CAMERA.x, y: DEFAULT_CAMERA.y, z: DEFAULT_CAMERA.z }, at))}>
          The middle
        </button>
      </div>
      {camSlider('x', 'Left / right', -15, 15, 0.05, metres, 'The point the camera looks at and orbits: metres to the right of the middle.')}
      {camSlider('y', 'Up / down', 0, 10, 0.05, metres, 'The point the camera looks at: metres above the ground.')}
      {camSlider('z', 'Near / far', -15, 15, 0.05, metres, 'The point the camera looks at: metres towards the front.')}

      <SectionHead>In the shot</SectionHead>
      <div className="scene-list">
        {sc.subjects.map((s) => (
          <button
            key={s.id}
            className={`scene-subject ${s.id === picked ? 'on' : ''} ${s.hidden ? 'hidden' : ''}`}
            data-subject={s.id}
            title={`${subjectName(s, sc.subjects)}: ${/^[aeiou]/.test(colorName(s.color)) ? 'an' : 'a'} ${colorName(s.color)} ${s.kind === 'custom' ? 'object' : s.kind}${s.hidden ? ' (hidden)' : ''}. Click to change it.`}
            onClick={() => setState({ sceneSubject: s.id === picked ? null : s.id })}
          >
            <span className="swatch" style={{ background: s.color }} />
            {subjectName(s, sc.subjects)}
          </button>
        ))}
        {!sc.subjects.length && <span className="muted small">Nothing yet. Add a person, a vehicle, a wall…</span>}
      </div>
      <div className="insp-row">
        <span>Add</span>
        <select
          className="scene-add"
          value=""
          title="Put a stand-in into the shot. It appears in the middle, in a colour nothing else has; drag it in the picture to where it belongs."
          onChange={(e) => {
            const kind = e.target.value as SubjectKind
            if (kind) tell(() => addSubject({ id: clip.id, kind }))
          }}
        >
          <option value="">Choose…</option>
          {SUBJECT_KINDS.filter((k) => k.id !== 'custom').map((k) => (
            <option key={k.id} value={k.id} title={k.what}>
              {k.name}
            </option>
          ))}
        </select>
      </div>
      {who && (
        <div className="scene-one" data-picked={who.id}>
          <div className="insp-row">
            <span>Name</span>
            <input
              className="clip-name-input"
              key={who.id}
              defaultValue={who.name || ''}
              placeholder={subjectName(who, sc.subjects)}
              title="What you call it, for yourself and for the AI."
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => e.target.value.trim() !== (who.name || '') && tell(() => setSubject({ id: clip.id, subject: who.id, name: e.target.value }))}
            />
          </div>
          <div className="insp-row">
            <span>It is a</span>
            <select value={who.kind} onChange={(e) => tell(() => setSubject({ id: clip.id, subject: who.id, kind: e.target.value as SubjectKind }))}>
              {SUBJECT_KINDS.filter((k) => k.id !== 'custom' || who.kind === 'custom').map((k) => (
                <option key={k.id} value={k.id}>
                  {k.id === 'custom' ? `Object of its own (${partsOf(who).length} parts)` : k.name}
                </option>
              ))}
            </select>
          </div>
          {who.kind === 'custom' && <p className="muted small scene-own">Built for this shot from {partsOf(who).length} parts. An AI can rebuild or change it; here you place, turn, size and color it. Picking another kind in the list above replaces it.</p>}
          <div className="insp-row scene-colors">
            <span>Color</span>
            <input type="color" value={who.color} onChange={(e) => liveColor(who.id, e.target.value)} onBlur={finish} />
            {SCENE_COLORS.map((c) => (
              <button key={c.name} className={`swatch-btn ${who.color === c.hex ? 'on' : ''}`} style={{ background: c.hex }} title={`${c.name[0].toUpperCase()}${c.name.slice(1)}: a color that is easy to name in a prompt`} onClick={() => tell(() => setSubject({ id: clip.id, subject: who.id, color: c.hex }))} />
            ))}
          </div>
          {subSlider('x', 'Left / right', -15, 15, 0.05, metres, 0, 'Metres to the right of the middle.')}
          {subSlider('z', 'Near / far', -15, 15, 0.05, metres, 0, 'Metres towards the front.')}
          {subSlider('y', 'Height', 0, 10, 0.05, metres, 0, 'Metres above the ground.')}
          {subSlider('turn', 'Turn', -180, 180, 1, deg, 0, 'Which way it faces: 0° towards the front.')}
          {subSlider('tip', 'Tip', -180, 180, 1, deg, 0, 'Tipped forward (or back, below 0°): a lid opening, a ball rolling, someone bowing.')}
          {subSlider('lean', 'Lean', -90, 90, 1, deg, 0, 'Leaned to its left (or right, below 0°): someone ducking aside, a thing falling over.')}
          {subSlider('size', 'Size', 0.2, 5, 0.01, (v) => `${Math.round(v * 100)}%`, 1, '100% is its real size (a person is 1.8 m tall).')}
          {sc.grey && (
            <div className="insp-row">
              <label title="In a grey box everything is grey. Tick this for the few things your prompt names by their color (the person, the thing the shot is about).">
                <input className="scene-keep" type="checkbox" checked={!!who.keep} onChange={(e) => tell(() => setSubject({ id: clip.id, subject: who.id, keep: e.target.checked }))} /> Keeps its color in the grey box
              </label>
            </div>
          )}
          <div className="insp-row">
            <button title={who.hidden ? 'Show it in the shot again' : 'Keep it, but leave it out of the picture'} onClick={() => tell(() => setSubject({ id: clip.id, subject: who.id, hidden: !who.hidden }))}>
              {who.hidden ? 'Show' : 'Hide'}
            </button>
            <button className="danger" title="Take it out of the shot, with its keyframes" onClick={() => tell(() => removeSubject({ id: clip.id, subject: who.id }))}>
              Remove
            </button>
          </div>
        </div>
      )}
      <KeysBlock clip={clip} ids={ids} props={keyPropsOf(clip).filter((p) => isSceneKeyProp(p))} />
      <p className="muted small">
        In the picture: drag to move the camera around, Shift + drag to move what it looks at, the mouse wheel to come closer. Drag something to move it over the ground; Alt + drag turns it, Shift + drag lifts it.
      </p>

      <SectionHead>Look of the shot</SectionHead>
      <div className="insp-row">
        <label title="For handing the shot to a video model as a guide only: everything is drawn grey and lit, with no outlines and no metre lines, so the model takes position, size and camera from it and the look from your prompt and pictures. Tick 'Keeps its color' on the few things the prompt names by color.">
          <input className="scene-grey" type="checkbox" checked={!!sc.grey} onChange={(e) => tell(() => setScene({ id: clip.id, grey: e.target.checked }))} /> Grey box
        </label>
      </div>
      {sc.grey && <p className="muted small scene-grey-note">Greys and light only: the shot says where things are and how the camera moves, not how the film looks.</p>}
      <Slider
        label="Light"
        min={0}
        max={1}
        step={0.01}
        unit={100}
        value={sc.shade}
        show={sc.shade > 0 ? `${Math.round(sc.shade * 100)}%` : 'flat'}
        hint="Flat: every stand-in is exactly its one color, which a video model reads best. Higher: a sun lights the shot and things throw shadows."
        onLive={(v) => liveLook({ shade: Math.round(v * 100) / 100 })}
        onDone={finish}
        onReset={() => setLook({ shade: 0 })}
      />
      {sc.shade > 0 && (
        <>
          <Slider label="Sun from" min={-180} max={180} step={1} value={sc.sunTurn} show={deg(sc.sunTurn)} onLive={(v) => liveLook({ sunTurn: v })} onDone={finish} onReset={() => setLook({ sunTurn: DEFAULT_SCENE.sunTurn })} />
          <Slider label="Sun height" min={5} max={90} step={1} value={sc.sunRise} show={deg(sc.sunRise)} onLive={(v) => liveLook({ sunRise: v })} onDone={finish} onReset={() => setLook({ sunRise: DEFAULT_SCENE.sunRise })} />
        </>
      )}
      <div className="insp-row">
        <span>Ground</span>
        <input type="color" value={sc.ground} onChange={(e) => liveLook({ ground: e.target.value })} onBlur={finish} />
        <span>Sky</span>
        <input type="color" value={sc.sky} onChange={(e) => liveLook({ sky: e.target.value })} onBlur={finish} />
      </div>
      <div className="insp-row">
        <label title="Lines on the ground, one metre apart (bolder every ten). They show how far and how fast things and the camera move.">
          <input type="checkbox" checked={sc.grid} onChange={(e) => setLook({ grid: e.target.checked })} /> Metre lines on the ground
        </label>
      </div>
    </>
  )
}
