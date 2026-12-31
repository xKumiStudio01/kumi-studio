import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Clip, clipEnd, Note, NoteArea, projectDuration, rangeOf, isDrawn } from '../../../shared/project'
import { engine } from '../engine'
import { addRule, addUserNote, clearRange, jumpEdit, markIn, markOut, sendNotes, stepFrames } from '../actions'
import { noteWaiting } from '../../../shared/project'
import { placement } from '../../../shared/motion'
import { propAt, shapeAt, textAt as textNow, transformAt } from '../../../shared/keys'
import { shapeBounds } from '../shapes'
import { withCameraAt, withLinks, withMask, withMaskAt, withPlace, withSubjectAt } from '../ops'
import { grab as grabCamera, currentTake, monitorClip, operate, recording, useTake } from '../camera-recording'
import { authoredScene, cameraPose, groundUnder, projectPoint, sceneAt, subjectName, subjectTop, subjectUnder } from '../../../shared/scene'
import { maskAt, maskPointToBase } from '../../../shared/keys'
import { cleanPoints, maskOutline, MAX_MASK_POINTS, simplifyPath } from '../../../shared/mask'
import { commit, getState, noAi, setLive, setState, usePlayhead, useStore } from '../store'
import { hintFor } from '../keymap'
import { textBounds } from '../text'
import { formatTC } from '../time'
import { GuideButton, GuideLayer } from './Guides'
import { openMenu } from '../menu'
import { panBy, tidyView, View, viewBox, VIEW_STEPS, zoomAt } from '../../../shared/view'

const NO_NOTES: Note[] = []
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const SNAP = 0.012 // how close to the centre a dragged text has to be to snap to it

function Ellipse({ area, className, label }: { area: NoteArea; className: string; label?: string }) {
  return (
    <>
      <ellipse
        className={className}
        cx={`${(area.x + area.w / 2) * 100}%`}
        cy={`${(area.y + area.h / 2) * 100}%`}
        rx={`${area.w * 50}%`}
        ry={`${area.h * 50}%`}
      />
      {label && (
        <text className="note-num" x={`${area.x * 100}%`} y={`${area.y * 100}%`}>
          {label}
        </text>
      )}
    </>
  )
}

export function Viewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const userKeys = useStore((s) => s.keys)
  const none = useStore(noAi) // (no AI on this computer: a note is then the owner's own reminder)
  // a button's key: to show on the button (data-key), and for its hint
  const keyOf = (id: string) => hintFor(id, userKeys) || undefined
  const keyTip = (id: string) => (hintFor(id, userKeys) ? ` (${hintFor(id, userKeys)})` : '')
  const noteMode = useStore((s) => s.noteMode)
  // notes that are written and not handed to an AI yet, and who would get them
  const notesTo = useStore((s) => (s.aiListening ? 'the AI in your chat' : s.agent.helper === 'claude' ? 'Claude Code' : s.agent.helper === 'codex' ? 'Codex' : null))
  const notesQueued = useStore((s) => s.notesQueued)
  const moveClip = useStore((s) => s.moveClip)
  const maskEdit = useStore((s) => s.maskEdit)
  const maskDraw = useStore((s) => s.maskDraw)
  const maskPen = useStore((s) => s.maskPen)
  const sceneSubject = useStore((s) => s.sceneSubject)
  const useLight = useStore((s) => s.useProxies) // the preview shows the lighter copies of heavy files (not the originals)
  const [draft, setDraft] = useState<[number, number][]>([]) // the corners placed so far while drawing a mask
  const draftRef = useRef(draft)
  draftRef.current = draft
  const activeMonitor = useStore((s) => s.activeMonitor)
  const { time, playing } = usePlayhead()
  const take = useTake()
  const settings = project.settings
  const duration = projectDuration(project)
  const inPoint = project.inPoint ?? null
  const outPoint = project.outPoint ?? null
  const range = rangeOf(project)
  const rangeLen = range ? range.end - range.start : 0
  const notes = project.notes || NO_NOTES

  // where the picture sits inside the stage, so the overlay lines up with it
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  // how closely the monitor looks at the frame (null = the whole frame, fitted): see shared/view.ts
  const view = useStore((s) => s.programView)
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null)
  const [panning, setPanning] = useState(false)
  const [area, setArea] = useState<NoteArea | null>(null)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [keep, setKeep] = useState(false) // "Remember for every video": the note's words also become a rule
  const noteBox = useRef<HTMLInputElement>(null)
  const [guide, setGuide] = useState<{ v: boolean; h: boolean }>({ v: false, h: false })
  const [overText, setOverText] = useState(false)
  // the 3D shot the mouse wheel moves the camera of (kept where the wheel's listener can read it), and its one undo step
  const shotRef = useRef<{ id: string; dist: number; time: number } | null>(null)
  const wheelFrom = useRef<typeof project | null>(null)
  const wheelTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    engine.attach(canvasRef.current)
    return () => engine.attach(null)
  }, [])

  useLayoutEffect(() => {
    const stage = stageRef.current
    const cv = canvasRef.current
    if (!stage || !cv) return
    const measure = () => {
      const s = stage.getBoundingClientRect()
      const c = cv.getBoundingClientRect()
      setBox({ x: c.left - s.left, y: c.top - s.top, w: c.width, h: c.height })
      setStageSize((old) => (old && old.w === s.width && old.h === s.height ? old : { w: s.width, h: s.height }))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(stage)
    ro.observe(cv)
    measure()
    return () => ro.disconnect()
  }, [settings.width, settings.height, view === null])

  // ---- looking closer, or from further away (the video itself does not change) ----
  const dpr = window.devicePixelRatio || 1
  // the frame as it is fitted now, as a view: where zooming and moving start from
  const fittedView = (): View => {
    const c = canvasRef.current?.getBoundingClientRect()
    return { zoom: c && c.width > 0 ? (c.width * dpr) / getState().project.settings.width : 1, x: 0.5, y: 0.5 }
  }
  const zoomedBox = view && stageSize ? viewBox(view, settings.width, settings.height, stageSize.w, stageSize.h, dpr) : null
  const vbox = zoomedBox || box // where the frame is inside the stage, fitted or zoomed
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    // Ctrl + wheel zooms where the mouse is. Once zoomed, the wheel alone moves the view (Shift: sideways).
    const onWheel = (e: WheelEvent) => {
      const st = getState()
      // a 3D shot is selected and the mouse is over its picture: the wheel brings the camera closer or further
      // away (while the view is fitted; zoomed in, the wheel moves the view as always)
      const shotNow = shotRef.current
      const cv = canvasRef.current?.getBoundingClientRect()
      if (!st.noteMode && !e.ctrlKey && !st.programView && shotNow && cv && e.clientX >= cv.left && e.clientX <= cv.right && e.clientY >= cv.top && e.clientY <= cv.bottom) {
        e.preventDefault()
        const dist = Math.round(shotNow.dist * Math.exp(Math.max(-0.4, Math.min(0.4, e.deltaY * 0.0015))) * 100) / 100
        shotNow.dist = dist
        if (operate(shotNow.id, {dist}) || currentTake()) return
        if (!wheelFrom.current) wheelFrom.current = st.project
        setLive(withCameraAt(st.project, shotNow.id, { dist }, shotNow.time))
        // (one undo step for the whole turn of the wheel: taken a moment after it stops)
        window.clearTimeout(wheelTimer.current)
        wheelTimer.current = window.setTimeout(() => {
          const from = wheelFrom.current
          wheelFrom.current = null
          if (from && getState().project !== from) commit(getState().project, from)
        }, 350)
        return
      }
      if (st.noteMode || (!e.ctrlKey && !st.programView)) return
      e.preventDefault()
      const { width, height } = st.project.settings
      const cur = st.programView || fittedView()
      if (e.ctrlKey) {
        const r = stage.getBoundingClientRect()
        setState({ programView: zoomAt(cur, cur.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, width, height, dpr) })
      } else setState({ programView: panBy(cur, e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY, width, height, dpr) })
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [])
  // The middle mouse button drags the view around.
  function onStageDown(e: React.MouseEvent) {
    if (e.button !== 1 || noteMode) return
    e.preventDefault()
    const start = getState().programView || fittedView()
    const { width, height } = getState().project.settings
    const x0 = e.clientX
    const y0 = e.clientY
    setPanning(true)
    const mm = (ev: MouseEvent) => setState({ programView: panBy(start, ev.clientX - x0, ev.clientY - y0, width, height, dpr) })
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      setPanning(false)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }
  const zoomMenu = (e: React.MouseEvent) => {
    const cur = getState().programView
    const to = (zoom: number) => setState({ programView: tidyView({ zoom, x: cur?.x ?? 0.5, y: cur?.y ?? 0.5 }) })
    openMenu(e, [
      { title: 'How closely to look (the video does not change)' },
      { label: 'Fit: the whole frame', checked: !cur, run: () => setState({ programView: null }) },
      'sep',
      ...VIEW_STEPS.map((z) => ({ label: z === 1 ? '100%: real pixels' : `${Math.round(z * 100)}%`, checked: !!cur && Math.abs(cur.zoom - z) < 0.0005, run: () => to(z) })),
      'sep',
      { label: 'Back to the middle', disabled: !cur || (Math.abs(cur.x - 0.5) < 0.0005 && Math.abs(cur.y - 0.5) < 0.0005), run: () => cur && setState({ programView: { ...cur, x: 0.5, y: 0.5 } }) }
    ])
  }

  useEffect(() => {
    if (noteMode) {
      engine.pause()
      if (getState().programView) setState({ programView: null }) // a note is circled on the whole frame
    } else {
      setArea(null)
      setText('')
      setKeep(false)
    }
  }, [noteMode])

  // ---- text clips under the playhead (top track first), for clicking and dragging in the picture ----
  const W = settings.width
  const H = settings.height
  const videoTracks = project.tracks.filter((t) => t.kind === 'video')
  const textsHere: Clip[] = []
  for (const t of [...videoTracks].reverse()) {
    if (t.hidden || t.locked) continue
    // (titles and shapes: the clips the editor draws itself)
    const c = project.clips.find((x) => x.trackId === t.id && ((x.kind === 'text' && x.text) || (x.kind === 'shape' && x.shape)) && time >= x.start && time < clipEnd(x))
    if (c) textsHere.push(c)
  }
  const selectedText = textsHere.find((c) => selection.includes(c.id))
  // (with keyframes, a title or clip is wherever its animation has it at the playhead)
  const drawnBounds = (c: Clip) => (c.kind === 'shape' ? shapeBounds(shapeAt(c, time)) : textBounds(W, H, textNow(c, time)))
  const selBounds = selectedText ? drawnBounds(selectedText) : null
  const corners = selBounds
    ? [
        [selBounds.x, selBounds.y],
        [selBounds.x + selBounds.w, selBounds.y],
        [selBounds.x, selBounds.y + selBounds.h],
        [selBounds.x + selBounds.w, selBounds.y + selBounds.h]
      ]
    : []
  const textAt = (px: number, py: number) =>
    textsHere.find((c) => {
      const b = drawnBounds(c)
      // a shape that covers most of the picture (a background, a gradient) is only grabbed once it is
      // selected on the timeline: otherwise every click in the viewer would pick it up
      if (c.kind === 'shape' && b.w * b.h > 0.45 && !selection.includes(c.id)) return false
      return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h
    })

  // ---- a video / picture clip being moved in the picture: the SELECTED one under the playhead (the owner
  // expected to select a clip and drag it, as in After Effects), or the one asked for by a double-click on
  // the picture or by "Move in picture" in the Clip tab ----
  const boundsOf = (c: Clip) => {
    const m = project.media.find((x) => x.id === c.mediaId)
    if (!m?.width || !m.height) return null
    const p = placement(W, H, m.width, m.height, transformAt(c, time))
    return { x: p.dx / W, y: p.dy / H, w: p.dw / W, h: p.dh / H }
  }
  const asked = moveClip ? project.clips.find((c) => c.id === moveClip && !isDrawn(c) && time >= c.start && time < clipEnd(c)) : undefined
  // (not while a mask is being drawn or dragged, and a selected title or shape keeps its own box)
  const ofSelection =
    asked || maskEdit || maskDraw || selectedText
      ? undefined
      : [...videoTracks]
          .reverse()
          .filter((t) => !t.hidden && !t.locked)
          .map((t) => project.clips.find((c) => c.trackId === t.id && selection.includes(c.id) && !isDrawn(c) && !c.off && time >= c.start && time < clipEnd(c)))
          .find((c) => !!c && !!boundsOf(c))
  const moving = asked || ofSelection
  const mvBounds = moving ? boundsOf(moving) : null
  // the corner handles stay inside the picture even when the clip is bigger than the frame, so they can always be grabbed
  const inFrame = (v: number) => Math.max(0.012, Math.min(0.988, v))
  // (zoomed out, the part of the panel around the frame can be seen too: the handles go to the clip's real corners, as far as the panel reaches)
  const seenX = zoomedBox && stageSize ? [(8 - zoomedBox.x) / zoomedBox.w, (stageSize.w - 8 - zoomedBox.x) / zoomedBox.w] : null
  const seenY = zoomedBox && stageSize ? [(8 - zoomedBox.y) / zoomedBox.h, (stageSize.h - 8 - zoomedBox.y) / zoomedBox.h] : null
  const reachX = (v: number) => (seenX ? Math.max(seenX[0], Math.min(seenX[1], v)) : inFrame(v))
  const reachY = (v: number) => (seenY ? Math.max(seenY[0], Math.min(seenY[1], v)) : inFrame(v))
  const mvCorners = mvBounds
    ? [
        [mvBounds.x, mvBounds.y],
        [mvBounds.x + mvBounds.w, mvBounds.y],
        [mvBounds.x, mvBounds.y + mvBounds.h],
        [mvBounds.x + mvBounds.w, mvBounds.y + mvBounds.h]
      ].map(([cx, cy]) => [reachX(cx), reachY(cy)])
    : []
  useEffect(() => {
    if (moveClip && !selection.includes(moveClip)) setState({ moveClip: null })
  }, [moveClip, selection])

  // ---- a 3D shot (shared/scene.ts): the SELECTED one under the playhead is worked on in the picture. Drag = the
  // camera goes around, Shift + drag = what it looks at moves, the wheel = closer or further; drag a subject = it
  // moves over the ground (Alt: it turns, Shift: it is lifted). All of it is what the Clip tab's sliders do. ----
  const shotsHere = [...videoTracks]
    .reverse()
    .filter((t) => !t.hidden && !t.locked)
    .map((t) => project.clips.find((c) => c.trackId === t.id && c.kind === 'scene' && !!c.scene && !c.off && time >= c.start && time < clipEnd(c)))
    .filter((c): c is Clip => !!c)
  const shot = noteMode || maskEdit || maskDraw ? undefined : shotsHere.find((c) => selection.includes(c.id))
  const shotScene = shot ? sceneAt(monitorClip(shot), time, W/H) : null
  const controls = shot ? authoredScene(monitorClip(shot),time).camera : null
  const shotPose = shot && shotScene ? cameraPose(shotScene.camera, W / H, time - shot.start) : null
  // (the names over the picture: where the top of each subject is, as the camera sees it)
  const shotNames =
    shot && shotScene && shotPose
      ? shotScene.subjects
          .filter((s) => !s.hidden)
          .map((s) => ({ s, at: projectPoint(shotPose, subjectTop(s)) }))
          .filter((x): x is { s: (typeof shotScene.subjects)[number]; at: { u: number; v: number; depth: number } } => !!x.at && x.at.u > -0.05 && x.at.u < 1.05 && x.at.v > -0.05 && x.at.v < 1.05)
      : []
  shotRef.current = shot && shotScene ? { id: shot.id, dist: controls!.dist, time } : null
  useEffect(() => {
    if (sceneSubject && !shotsHere.some((c) => selection.includes(c.id) && c.scene!.subjects.some((s) => s.id === sceneSubject))) setState({ sceneSubject: null })
  }, [sceneSubject, selection, shotsHere.map((c) => c.id).join()])
  function onSceneDown(e: React.MouseEvent): boolean {
    if (!shot || !shotScene || !shotPose) return false
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const u0 = (e.clientX - r.left) / r.width
    const v0 = (e.clientY - r.top) / r.height
    if (textAt(u0, v0)) return false // (a title lying over the shot is still clicked as a title)
    const live = recording(shot.id)
    if (take && !live) return true
    if (!live) engine.pause()
    const hit = live ? null : subjectUnder(shotScene, shotPose, u0, v0)
    const before = getState().project
    const at = time
    const x0 = e.clientX
    const y0 = e.clientY
    const cam = controls!
    if (live) grabCamera(shot.id, e.shiftKey ? ['x','y','z'] : ['orbit','rise'])
    let moved = false
    if (hit && hit.id !== sceneSubject) setState({ sceneSubject: hit.id, sideTab: 'clip' })
    const r2 = (v: number) => Math.round(v * 100) / 100
    // where on the level the subject stands on the mouse took hold of it, and how far a pixel is up there
    const grab = hit ? groundUnder(shotPose, u0, v0, hit.y) : null
    const depth = hit ? projectPoint(shotPose, [hit.x, hit.y, hit.z])?.depth || cam.dist : cam.dist
    const perPixel = (depth * 2 * shotPose.tanH) / r.width
    const mm = (ev: MouseEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      if (!moved && Math.hypot(dx, dy) < 3) return
      moved = true
      if (hit) {
        if (ev.altKey) return setLive(withSubjectAt(before, shot.id, hit.id, { turn: Math.round(hit.turn + dx * 0.5) }, at))
        if (ev.shiftKey) return setLive(withSubjectAt(before, shot.id, hit.id, { y: r2(Math.max(0, hit.y - dy * perPixel)) }, at))
        const g = groundUnder(shotPose, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height, hit.y)
        // (a point of the picture above the horizon has no ground under it: the subject stays where it last was)
        if (!g || !grab || Math.hypot(g[0] - shotPose.pos[0], g[1] - shotPose.pos[2]) > 400) return
        return setLive(withSubjectAt(before, shot.id, hit.id, { x: r2(hit.x + g[0] - grab[0]), z: r2(hit.z + g[1] - grab[1]) }, at))
      }
      if (ev.shiftKey) {
        // the scene is taken hold of and pulled: what the camera looks at goes the other way
        const k = (cam.dist * 2 * shotPose.tanH) / r.width
        const to = [0, 1, 2].map((i) => r2([cam.x, cam.y, cam.z][i] - shotPose.r[i] * dx * k + shotPose.u[i] * dy * k))
        const patch = {x:to[0], y:to[1], z:to[2]}
        if (live) return void operate(shot.id,patch)
        return setLive(withCameraAt(before, shot.id, patch, at))
      }
      const patch = { orbit: Math.round((cam.orbit - dx * 0.4) * 10) / 10, rise: Math.round(Math.max(-20, Math.min(89, cam.rise + dy * 0.3)) * 10) / 10 }
      if (live) return void operate(shot.id,patch)
      setLive(withCameraAt(before, shot.id, patch, at))
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      if (live) return
      if (getState().project !== before) commit(getState().project, before)
      else if (!moved && !hit && getState().sceneSubject) setState({ sceneSubject: null }) // a click beside everything lets go of the subject
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
    return true
  }
  const pictureAt = (px: number, py: number) => {
    for (const t of [...videoTracks].reverse()) {
      if (t.hidden || t.locked) continue
      const c = project.clips.find((x) => x.trackId === t.id && !isDrawn(x) && time >= x.start && time < clipEnd(x))
      const b = c && boundsOf(c)
      if (c && b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return c
    }
    return undefined
  }

  // ---- the mask of the selected clip: a dashed outline over the picture; with "Move in picture" on, it can be dragged ----
  const maskClip = project.clips.find((c) => selection.includes(c.id) && !!c.mask && !c.off && time >= c.start && time < clipEnd(c))
  // how the clip's own picture sits in the frame: where a point of it (as fractions u, v) lands, and what a drag needs
  const maskSpaceOf = (c: Clip) => {
    if (isDrawn(c)) return { pw: W, ph: H, dw: W, dh: H, cos: 1, sin: 0, fx: 1, fy: 1, at: (u: number, v: number): [number, number] => [u, v], inv: (x: number, y: number): [number, number] => [x, y] }
    const m = project.media.find((x) => x.id === c.mediaId)
    if (!m?.width || !m.height) return null
    const place = transformAt(c, time)
    const p = placement(W, H, m.width, m.height, place)
    const cx = place.x * W
    const cy = place.y * H
    const a = ((place.rotation || 0) * Math.PI) / 180
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const fx = place.flipH ? -1 : 1
    const fy = place.flipV ? -1 : 1
    const at = (u: number, v: number): [number, number] => {
      const lx = (p.dx + u * p.dw - cx) * fx
      const ly = (p.dy + v * p.dh - cy) * fy
      return [(cx + lx * cos - ly * sin) / W, (cy + lx * sin + ly * cos) / H]
    }
    // (and the other way: a point of the frame, as fractions of the clip's own picture)
    const inv = (x: number, y: number): [number, number] => {
      const dX = x * W - cx
      const dY = y * H - cy
      const lx = (dX * cos + dY * sin) * fx
      const ly = (-dX * sin + dY * cos) * fy
      return [(lx + cx - p.dx) / p.dw, (ly + cy - p.dy) / p.dh]
    }
    return { pw: p.sw, ph: p.sh, dw: p.dw, dh: p.dh, cos, sin, fx, fy, at, inv }
  }
  const maskSpace = maskClip ? maskSpaceOf(maskClip) : null
  const maskPose = maskClip ? maskAt(maskClip, time) : undefined // (as it is at the playhead, if it moves over time)
  const maskLine = maskClip && maskSpace && maskPose ? maskOutline(maskPose, maskSpace.pw, maskSpace.ph) : null
  const maskPoints = maskLine && maskSpace ? maskLine.points.map(([u, v]) => maskSpace.at(u, v)) : []
  const maskCorners = maskLine && maskSpace ? maskLine.corners.map(([u, v]) => maskSpace.at(u, v)) : []
  const maskEditing = !!maskClip && maskEdit === maskClip.id
  useEffect(() => {
    if (maskEdit && !selection.includes(maskEdit)) setState({ maskEdit: null })
  }, [maskEdit, selection])
  // ---- drawing a mask by hand: each click in the picture is a corner ----
  const drawing = maskDraw ? project.clips.find((c) => c.id === maskDraw && time >= c.start && time < clipEnd(c)) : undefined
  const drawSpace = drawing ? maskSpaceOf(drawing) : null
  useEffect(() => {
    if (!maskDraw) setDraft([])
    else if (!selection.includes(maskDraw)) setState({ maskDraw: null })
  }, [maskDraw, selection])
  const finishDraw = (pts: [number, number][], smooth = false) => {
    const id = getState().maskDraw
    const clean = cleanPoints(pts)
    setDraft([])
    if (!id || !clean) return setState({ maskDraw: null, maskPen: false, status: 'A mask needs at least three corners.' })
    commit(withMask(getState().project, new Set([id]), { shape: 'path', points: clean, smooth }))
    setState({ maskDraw: null, maskPen: false, maskEdit: id, status: 'Mask drawn. Drag a dot to move a corner, drag inside the shape to move all of it.' })
  }
  useEffect(() => {
    if (!maskDraw) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Backspace') return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Enter') finishDraw(draftRef.current)
      else setDraft((d) => d.slice(0, -1))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [maskDraw])
  function onMaskDrawDown(e: React.MouseEvent): boolean {
    if (!drawing || !drawSpace) return false
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    engine.pause()
    if (getState().maskPen) {
      // The pen: hold the button down and draw the outline in one go; letting go closes the shape.
      const space = drawSpace
      const trace: [number, number][] = [[px, py]] // where the mouse went, in fractions of the frame
      const mm = (ev: MouseEvent) => {
        const qx = (ev.clientX - r.left) / r.width
        const qy = (ev.clientY - r.top) / r.height
        const last = trace[trace.length - 1]
        if (Math.hypot((qx - last[0]) * r.width, (qy - last[1]) * r.height) < 3) return
        trace.push([qx, qy])
        setDraft(trace.map(([x, y]) => space.inv(x, y)))
      }
      const mu = () => {
        window.removeEventListener('mousemove', mm)
        window.removeEventListener('mouseup', mu)
        let length = 0
        for (let i = 1; i < trace.length; i++) length += Math.hypot((trace[i][0] - trace[i - 1][0]) * r.width, (trace[i][1] - trace[i - 1][1]) * r.height)
        if (trace.length < 8 || length < 60) {
          // a click or a tiny stroke: not a shape yet, the pen stays ready
          setDraft([])
          setState({ status: 'Hold the mouse button down and draw around the part you want to keep, then let go.' })
          return
        }
        // the line as drawn has hundreds of points: keep the corners that matter (within a few pixels of it)
        const inPixels = trace.map(([x, y]) => [x * W, y * H] as [number, number])
        let eps = Math.max(W, H) * 0.003
        let simple = simplifyPath(inPixels, eps)
        while (simple.length > MAX_MASK_POINTS) {
          eps *= 1.4
          simple = simplifyPath(inPixels, eps)
        }
        finishDraw(simple.map(([x, y]) => space.inv(x / W, y / H)), true)
      }
      window.addEventListener('mousemove', mm)
      window.addEventListener('mouseup', mu)
      setDraft([space.inv(px, py)])
      return true
    }
    const first = draft[0]
    if (first && draft.length >= 3) {
      // a click on the first corner closes the shape
      const [fx, fy] = drawSpace.at(first[0], first[1])
      if (Math.hypot((fx - px) * r.width, (fy - py) * r.height) < 10) {
        finishDraw(draft)
        return true
      }
    }
    const [u, v] = drawSpace.inv(px, py)
    setDraft([...draft, [Math.round(u * 10000) / 10000, Math.round(v * 10000) / 10000]])
    return true
  }

  const insideMask = (px: number, py: number) => {
    let inside = false
    for (let i = 0, j = maskPoints.length - 1; i < maskPoints.length; j = i++) {
      const [xi, yi] = maskPoints[i]
      const [xj, yj] = maskPoints[j]
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }
  // Drag the mask to move it. Drag one of its dots to reshape it freely (the opposite dot stays
  // where it is); with Shift held it grows and shrinks around its middle, keeping its proportions.
  function onMaskDown(e: React.MouseEvent): boolean {
    if (!maskEditing || !maskClip || !maskSpace) return false
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    const corner = maskCorners.findIndex(([cx, cy]) => Math.hypot((cx - px) * r.width, (cy - py) * r.height) < 10)
    const onCorner = corner >= 0
    const line0 = maskLine
    if (!onCorner && !insideMask(px, py)) {
      setState({ maskEdit: null })
      return false
    }
    // a drawn shape: Alt+click a dot takes that corner away
    if (onCorner && e.altKey && maskClip.mask!.shape === 'path' && (maskClip.mask!.points?.length || 0) > 3) {
      commit(withMask(getState().project, new Set([maskClip.id]), { points: maskClip.mask!.points!.filter((_, i) => i !== corner) }))
      return true
    }
    engine.pause()
    const before = getState().project
    const at = time // an animated mask is remembered at this moment
    const stored = maskClip.mask!
    const m0 = maskPose || stored
    const moves = !!(maskClip.keys?.maskX?.length || maskClip.keys?.maskY?.length)
    const sp = maskSpace
    const ids = new Set([maskClip.id])
    const [mx, my] = sp.at(m0.x, m0.y) // the mask's middle, in the frame
    const grab = Math.hypot((px - mx) * r.width, (py - my) * r.height) || 1
    const r3 = (x: number) => Math.round(x * 1000) / 1000
    const mm = (ev: MouseEvent) => {
      const qx = (ev.clientX - r.left) / r.width
      const qy = (ev.clientY - r.top) / r.height
      if (m0.shape === 'path' && m0.points) {
        // a drawn shape: a dot is one corner; dragging inside moves all of them
        if (onCorner) {
          // (the shape itself changes: the corner is stored where it belongs when the mask is not moved)
          const [u, v] = sp.inv(qx, qy)
          const home = maskPointToBase(maskClip, at, u, v)
          setLive(withMask(before, ids, { points: (stored.points || []).map((pt, i) => (i === corner ? home : pt)) }))
        } else {
          const dX = (qx - px) * W
          const dY = (qy - py) * H
          const du = ((dX * sp.cos + dY * sp.sin) * sp.fx) / sp.dw
          const dv = ((-dX * sp.sin + dY * sp.cos) * sp.fy) / sp.dh
          // a mask that moves over time is remembered at this moment; otherwise the shape itself moves
          if (moves) setLive(withMaskAt(before, ids, { x: r3(m0.x + du), y: r3(m0.y + dv) }, at))
          else setLive(withMask(before, ids, { points: (stored.points || []).map(([a, b]) => [a + du, b + dv] as [number, number]) }))
        }
        return
      }
      if (onCorner && (ev.shiftKey || !line0)) {
        const k = Math.hypot((qx - mx) * r.width, (qy - my) * r.height) / grab
        setLive(withMaskAt(before, ids, { w: r3(m0.w * k), h: r3(m0.h * k) }, at))
        return
      }
      if (onCorner && line0) {
        // free: the opposite dot is the anchor, this one follows the mouse. The line between them,
        // measured along the mask's own sides, gives the new width and height.
        const [au, av] = line0.corners[(corner + 2) % 4]
        const [mu, mv] = sp.inv(qx, qy)
        const Dx = (mu - au) * sp.pw
        const Dy = (mv - av) * sp.ph
        const turn = ((m0.rotation || 0) * Math.PI) / 180
        const along = Dx * Math.cos(turn) + Dy * Math.sin(turn)
        const across = -Dx * Math.sin(turn) + Dy * Math.cos(turn)
        setLive(withMaskAt(before, ids, { w: r3(Math.max(0.01, Math.abs(along) / sp.pw)), h: r3(Math.max(0.01, Math.abs(across) / sp.ph)), x: r3((au + mu) / 2), y: r3((av + mv) / 2) }, at))
        return
      }
      // the drag, turned back into the clip's own picture (which may be turned, mirrored and sized)
      const dX = (qx - px) * W
      const dY = (qy - py) * H
      const lx = (dX * sp.cos + dY * sp.sin) * sp.fx
      const ly = (-dX * sp.sin + dY * sp.cos) * sp.fy
      setLive(withMaskAt(before, ids, { x: r3(m0.x + lx / sp.dw), y: r3(m0.y + ly / sp.dh) }, at))
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      if (getState().project !== before) commit(getState().project, before)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
    return true
  }

  // Drag the box to move the clip (snaps to the centre), drag a corner to resize it.
  function onPictureDown(e: React.MouseEvent): boolean {
    if (!moving || !mvBounds) return false
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    const onCorner = mvCorners.some(([cx, cy]) => Math.hypot((cx - px) * r.width, (cy - py) * r.height) < 10)
    const inside = px >= mvBounds.x && px <= mvBounds.x + mvBounds.w && py >= mvBounds.y && py <= mvBounds.y + mvBounds.h
    if (!onCorner && !inside) {
      if (moveClip) setState({ moveClip: null })
      return false
    }
    // a title or shape lying over the selected clip is still picked by a click on it
    // (a box that was asked for by name keeps every click inside it, as before)
    if (!asked && !onCorner && textAt(px, py)) return false
    engine.pause()
    const before = getState().project
    const t0 = transformAt(moving, time)
    const at = time
    const grab = Math.hypot((px - t0.x) * r.width, (py - t0.y) * r.height) || 1
    let begun = false
    const downX = e.clientX
    const downY = e.clientY
    const mm = (ev: MouseEvent) => {
      // a click that only wobbles moves nothing: the drag starts after three screen pixels
      if (!begun && Math.hypot(ev.clientX - downX, ev.clientY - downY) < 3) return
      begun = true
      const qx = (ev.clientX - r.left) / r.width
      const qy = (ev.clientY - r.top) / r.height
      if (onCorner) {
        const k = Math.hypot((qx - t0.x) * r.width, (qy - t0.y) * r.height) / grab
        setLive(withPlace(before, moving.id, { scale: Math.round(Math.max(0.05, Math.min(10, t0.scale * k)) * 1000) / 1000 }, at))
        return
      }
      let x = t0.x + (qx - px)
      let y = t0.y + (qy - py)
      const v = !ev.altKey && Math.abs(x - 0.5) < SNAP
      const h = !ev.altKey && Math.abs(y - 0.5) < SNAP
      if (v) x = 0.5
      if (h) y = 0.5
      setGuide({ v, h })
      setLive(withPlace(before, moving.id, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }, at))
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      setGuide({ v: false, h: false })
      if (getState().project !== before) commit(getState().project, before)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
    return true
  }
  function onOverlayDouble(e: React.MouseEvent) {
    if (noteMode) return
    if (drawing) return void (draftRef.current.length >= 3 && finishDraw(draftRef.current)) // a double-click finishes the shape
    if (selectedText) return selectedText.kind === 'text' ? void window.dispatchEvent(new Event('vedit-edit-text')) : setState({ sideTab: 'clip' })
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const c = pictureAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
    if (c) return setState({ selection: withLinks(project, [c.id]), moveClip: c.id, sideTab: 'clip' })
    // (a 3D shot fills the picture: a double-click on it selects it, and from then on a drag moves its camera)
    if (shotsHere.length && !shot) setState({ selection: [shotsHere[0].id], sideTab: 'clip' })
  }

  function onDrawDown(e: React.MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const at = (ev: { clientX: number; clientY: number }) => ({ x: clamp01((ev.clientX - r.left) / r.width), y: clamp01((ev.clientY - r.top) / r.height) })
    const a = at(e)
    const mm = (ev: MouseEvent) => {
      const b = at(ev)
      setArea({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) })
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      setArea((cur) => (cur && cur.w > 0.01 && cur.h > 0.01 ? cur : null))
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }

  // Click a text to select it, drag it to move it (snaps to the centre), drag a corner to resize it.
  function onTextDown(e: React.MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    const onCorner = selectedText && corners.some(([cx, cy]) => Math.hypot((cx - px) * r.width, (cy - py) * r.height) < 9)
    const hit = onCorner ? selectedText : textAt(px, py)
    if (!hit) {
      if (selectedText) setState({ selection: [] })
      return
    }
    engine.pause()
    if (!selection.includes(hit.id)) setState({ selection: [hit.id], sideTab: 'clip' })
    const before = getState().project
    const t0 = hit.kind === 'shape' ? shapeAt(hit, time) : textNow(hit, time)
    const at = time
    const grow0 = propAt(hit, 'scale', time) // a title's animated size, as a multiplier
    const grab = Math.hypot((px - t0.x) * r.width, (py - t0.y) * r.height) || 1
    const mm = (ev: MouseEvent) => {
      const qx = (ev.clientX - r.left) / r.width
      const qy = (ev.clientY - r.top) / r.height
      if (onCorner) {
        const k = Math.hypot((qx - t0.x) * r.width, (qy - t0.y) * r.height) / grab
        // an animated size gets a keyframe; a plain one changes the text size itself
        setLive(withPlace(before, hit.id, { scale: hit.keys?.scale?.length ? Math.round(grow0 * k * 1000) / 1000 : k }, at))
        return
      }
      let x = t0.x + (qx - px)
      let y = t0.y + (qy - py)
      const v = !ev.altKey && Math.abs(x - 0.5) < SNAP
      const h = !ev.altKey && Math.abs(y - 0.5) < SNAP
      if (v) x = 0.5
      if (h) y = 0.5
      setGuide({ v, h })
      setLive(withPlace(before, hit.id, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }, at))
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      setGuide({ v: false, h: false })
      if (getState().project !== before) commit(getState().project, before)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }

  function onOverlayDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    if (noteMode) onDrawDown(e)
    else if (!onMaskDrawDown(e) && !onMaskDown(e) && !onSceneDown(e) && !onPictureDown(e)) onTextDown(e)
  }
  function onOverlayMove(e: React.MouseEvent) {
    if (noteMode || (!textsHere.length && !mvBounds)) return overText && setOverText(false)
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    const over = !!textAt(px, py) || (!!mvBounds && px >= mvBounds.x && px <= mvBounds.x + mvBounds.w && py >= mvBounds.y && py <= mvBounds.y + mvBounds.h)
    if (over !== overText) setOverText(over)
  }

  async function saveNote() {
    const cv = canvasRef.current
    if (!cv || saving || (!text.trim() && !area)) return
    setSaving(true)
    const r = cv.getBoundingClientRect()
    await addUserNote(text.trim() || 'Look at this', area, { x: r.x, y: r.y, width: r.width, height: r.height })
    // (the note is sent first, so the AI that picks it up already finds the rule in what it reads next)
    if (keep && text.trim()) {
      try {
        addRule({ text: text.trim(), from: 'note' })
      } catch (e) {
        setState({ status: String((e as Error)?.message || e) })
      }
    }
    setSaving(false)
    setState({ noteMode: false })
  }

  const fps = settings.fps
  const waitingNotes = notes.filter((n) => noteWaiting(n) && !notesQueued.includes(n.id)).length
  const here = notes.map((n, i) => ({ n, i })).filter(({ n }) => !n.resolved && n.area && Math.abs(n.time - time) < 0.5 / fps)
  const pct = (v: number) => `${v * 100}%`
  const anyProxy = project.media.some((x) => x.proxy)

  return (
    <div className={`panel viewer program ${activeMonitor === 'program' ? 'active' : ''}`} onMouseDownCapture={() => getState().activeMonitor !== 'program' && setState({ activeMonitor: 'program' })}>
      <div className="panel-head">
        <span>Program</span>
        <span className="head-chips">
        {anyProxy && (
          <button
            className={useLight ? 'chip proxy-switch' : 'chip proxy-switch on'}
            title={
              useLight
                ? 'The preview is showing lighter copies of your heavy files, so it plays smoothly. Click to see the originals (sharper, but they may stutter). The export always uses the originals.'
                : 'The preview is showing the original files. Click to go back to the lighter copies, which play more smoothly. The export always uses the originals.'
            }
            onClick={() => setState({ useProxies: !useLight })}
          >
            {useLight ? 'Lighter copies' : 'Originals'}
          </button>
        )}
        <GuideButton />
        <button
          className={view ? 'chip view-zoom on' : 'chip view-zoom'}
          title={
            (view ? `Looking at ${Math.round(view.zoom * 100)}% (100% = real pixels). ` : 'Looking at the whole frame. ') +
            'Click to choose how closely to look. Ctrl + mouse wheel zooms where the mouse is; once zoomed, the wheel moves the view (Shift: sideways) and the middle mouse button drags it. This only changes how you look at it, never the video.'
          }
          onClick={zoomMenu}
        >
          {view ? `${Math.round(view.zoom * 100)}%` : 'Fit'}
        </button>
        </span>
        <span className="muted">
          {settings.width}×{settings.height} · {settings.fps} fps
        </span>
      </div>
      <div className={`viewer-stage ${zoomedBox ? 'zoomed' : ''} ${panning ? 'panning' : ''}`} ref={stageRef} onMouseDown={onStageDown}>
        <canvas
          ref={canvasRef}
          style={zoomedBox ? { aspectRatio: `${settings.width} / ${settings.height}`, position: 'absolute', left: zoomedBox.x, top: zoomedBox.y, width: zoomedBox.w, height: zoomedBox.h, maxWidth: 'none', maxHeight: 'none' } : { aspectRatio: `${settings.width} / ${settings.height}` }}
        />
        {vbox && (
          <div
            data-moving={moving ? '1' : undefined}
            data-shot={shot ? shot.id : undefined}
            className={`viewer-overlay ${noteMode ? 'drawing' : ''} ${overText && !noteMode ? 'over-text' : ''} ${shot && !noteMode ? 'on-shot' : ''}`}
            style={{ left: vbox.x, top: vbox.y, width: vbox.w, height: vbox.h }}
            onMouseDown={onOverlayDown}
            onMouseMove={onOverlayMove}
            onDoubleClick={onOverlayDouble}
          >
            <svg width="100%" height="100%">
              {take && <text x={14} y={26} fill={take.review ? '#d2e9ff' : '#ff7269'} stroke='#171c28' strokeWidth={3} paintOrder="stroke" fontSize={15} fontWeight={700}>{take.review ? 'REVIEW TAKE' : '● REC'}</text>}
              {!noteMode && <GuideLayer w={vbox.w} h={vbox.h} />}
              {!noteMode && here.map(({ n, i }) => <Ellipse key={n.id} area={n.area!} className="note-ring" label={String(i + 1)} />)}
              {noteMode && area && <Ellipse area={area} className="note-ring draft" />}
              {!noteMode && drawing && drawSpace && vbox && (
                <>
                  {draft.length > 1 && (
                    <polyline
                      className="mask-line editing"
                      points={draft
                        .map(([u, v]) => drawSpace.at(u, v))
                        .map(([x, y]) => `${(x * vbox.w).toFixed(1)},${(y * vbox.h).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                  {(maskPen ? draft.slice(0, 1) : draft).map(([u, v], i) => {
                    const [x, y] = drawSpace.at(u, v)
                    return <circle key={i} className={`mask-handle ${i === 0 ? 'first' : ''}`} cx={pct(x)} cy={pct(y)} r={i === 0 ? 7 : 4} />
                  })}
                </>
              )}
              {!noteMode && !playing && !drawing && maskPoints.length > 0 && vbox && (
                <>
                  <polygon className={`mask-line ${maskEditing ? 'editing' : ''}`} points={maskPoints.map(([x, y]) => `${(x * vbox.w).toFixed(1)},${(y * vbox.h).toFixed(1)}`).join(' ')} />
                  {maskEditing && maskCorners.map(([cx, cy], i) => <circle key={i} className="mask-handle" cx={pct(cx)} cy={pct(cy)} r={5} />)}
                </>
              )}
              {!noteMode && !playing && mvBounds && (
                <>
                  {guide.v && <line className="guide" x1="50%" y1="0" x2="50%" y2="100%" />}
                  {guide.h && <line className="guide" x1="0" y1="50%" x2="100%" y2="50%" />}
                  <rect className="text-box" x={pct(mvBounds.x)} y={pct(mvBounds.y)} width={pct(mvBounds.w)} height={pct(mvBounds.h)} />
                  {mvCorners.map(([cx, cy], i) => (
                    <circle key={i} className="text-handle" cx={pct(cx)} cy={pct(cy)} r={5} />
                  ))}
                </>
              )}
              {!noteMode && !playing &&
                shotNames.map(({ s, at }) => (
                  <text key={s.id} className={`scene-name ${s.id === sceneSubject ? 'on' : ''}`} x={pct(at.u)} y={pct(at.v)} dy={-6} textAnchor="middle">
                    {subjectName(s, shotScene!.subjects)}
                  </text>
                ))}
              {!noteMode && !playing && selBounds && (
                <>
                  {guide.v && <line className="guide" x1="50%" y1="0" x2="50%" y2="100%" />}
                  {guide.h && <line className="guide" x1="0" y1="50%" x2="100%" y2="50%" />}
                  <rect className="text-box" x={pct(selBounds.x)} y={pct(selBounds.y)} width={pct(selBounds.w)} height={pct(selBounds.h)} />
                  {corners.map(([cx, cy], i) => (
                    <circle key={i} className="text-handle" cx={pct(cx)} cy={pct(cy)} r={5} />
                  ))}
                </>
              )}
            </svg>
          </div>
        )}
      </div>
      {noteMode ? (
        <div className="notebar">
          <span className="tc">{formatTC(time, fps)}</span>
          <input
            autoFocus
            ref={noteBox}
            value={text}
            placeholder="What should change here? Drag on the picture to circle it (optional), then press Enter."
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveNote()
              else if (e.key === 'Escape') setState({ noteMode: false })
            }}
          />
          <label className="note-keep" style={none ? { display: 'none' } : undefined} title="Also keep these words as a rule for every video: the AI reads your rules every time it works, on any project. The list is at the top of the Notes tab.">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => {
                setKeep(e.target.checked)
                noteBox.current?.focus() // (Enter must still save the note)
              }}
            />
            Remember for every video
          </label>
          <button className="primary" disabled={saving || (!text.trim() && !area)} onClick={saveNote}>
            Save note
          </button>
          <button onClick={() => setState({ noteMode: false })}>Cancel</button>
        </div>
      ) : (
        <div className="transport">
          <span className="tc">{formatTC(time, fps)}</span>
          <div className="transport-buttons">
            <button data-key={keyOf('markIn')} title={`Mark In at the playhead${keyTip('markIn')}`} className={inPoint !== null ? 'on' : ''} onClick={markIn}>
              {'{ In'}
            </button>
            <button data-key={keyOf('markOut')} title={`Mark Out at the playhead${keyTip('markOut')}`} className={outPoint !== null ? 'on' : ''} onClick={markOut}>
              {'Out }'}
            </button>
            <button title={`Clear In and Out${keyTip('clearRange')}`} disabled={inPoint === null && outPoint === null} onClick={clearRange}>
              ✕
            </button>
            <span className="gap" />
            <button title={`Previous cut${keyTip('prevCut')}`} onClick={() => jumpEdit(-1)}>|◀</button>
            <button title={`Back one frame${keyTip('stepBack')}`} onClick={() => stepFrames(-1)}>◀|</button>
            <button className="play" data-key={keyOf('play')} title={`Play / pause${keyTip('play')}`} onClick={() => engine.toggle()}>
              {playing ? '❚❚' : '▶'}
            </button>
            <button title={`Forward one frame${keyTip('stepForward')}`} onClick={() => stepFrames(1)}>|▶</button>
            <button title={`Next cut${keyTip('nextCut')}`} onClick={() => jumpEdit(1)}>▶|</button>
            <span className="gap" />
            <button data-key={keyOf('addNote')} title={`Circle something on this frame and leave a note${none ? ' for yourself: what to fix here' : ' for the AI'}${keyTip('addNote')}`} onClick={() => setState({ noteMode: true })}>
              ◯ Note
            </button>
            {/* (the reminder where notes are written: how many wait, and the way to hand them over) */}
            {!none && notesTo && waitingNotes > 0 && (
              <button
                className="note-send"
                title={`${waitingNotes === 1 ? 'One note is' : `${waitingNotes} notes are`} waiting. Hand ${waitingNotes === 1 ? 'it' : 'them'} to ${notesTo}${waitingNotes === 1 ? '' : ' together'}.`}
                onClick={() => {
                  try {
                    sendNotes({})
                  } catch (e) {
                    setState({ status: String((e as Error)?.message || e) })
                  }
                }}
              >
                Send {waitingNotes === 1 ? '1 note' : `${waitingNotes} notes`}
              </button>
            )}
          </div>
          <span className="tc muted" title={rangeLen ? 'Length of the In/Out range' : 'Sequence length'}>
            {rangeLen ? `In–Out ${formatTC(rangeLen, fps)}` : formatTC(duration, fps)}
          </span>
        </div>
      )}
    </div>
  )
}
