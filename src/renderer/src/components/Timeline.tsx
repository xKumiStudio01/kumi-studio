import { useEffect, useMemo, useRef, useState } from 'react'
import { Clip, clipEnd, Project, projectDuration, rangeOf, Track, clipSpeed } from '../../../shared/project'
import { engine } from '../engine'
import { editPoints, withKeysAt, withKeyTimeMoved, moveClips, trackOf, trimClip, withLinks, rippleTrim, rollEdit, slipClip, slideClip, splitAt, duplicateClips } from '../ops'
import { ClipArt } from './ClipArt'
import { hintFor } from '../keymap'
import { Marker, MARKER_COLORS } from '../../../shared/project'
import { VolumeLine } from './VolumeLine'
import { commit, getPlayhead, getState, setLive, setState, usePlayhead, useStore, TOOLS } from '../store'
import { captionCues } from '../../../shared/captions'
import { clipBlends } from '../../../shared/motion'
import { keyTimes } from '../../../shared/keys'
import { importDropped, place, placeEnd, setCueTiming, insertFromSource, addMarker, updateMarker, removeMarker, newTrack, deleteTrack, setSnap } from '../actions'
import { formatTC } from '../time'
import { clipMenu, laneMenu, openMenu } from '../menu'
import { insertTemplate as dropTemplate, setTrackMix } from '../actions'
import { hasMix } from './Mixer'
import { proxyJob } from '../proxy'
import { stableJob } from '../stable'
import { reverseJob } from '../reverse'
import { mirrorOf } from '../../../shared/reverse'
import { fitZoom, SLIDER_MAX, sliderOf, ZOOM_MAX, ZOOM_MIN, zoomIn, zoomOfSlider, zoomOut, zoomTo } from '../zoom'
import { setCaptions } from '../actions'
import { addScene } from '../actions'

const HEADER_W = 132
const RULER_H = 28
const CAP_H = 24 // the caption row, shown when there are captions (dimmed while they are hidden)
const MARK_H = 22 // the markers' row, above the ruler, shown once there is a marker
const rowH = (t: Track) => (t.kind === 'video' ? 58 : 46)
const SNAP_PX = 8
// Dragging towards an end of the timeline scrolls it along: within EDGE_PX of the end of the view
// (or past it) the timeline moves that way, faster the further the mouse goes, up to EDGE_MAX
// pixels a step (about sixty steps a second).
const EDGE_PX = 36
const EDGE_MAX = 40
const EDGE_STEP_MS = 16
const PLAYHEAD_SNAP_PX = 12 // how near (on screen) the playhead must come to a cut to click onto it, with Shift held
const WHEEL_NOTCH = Math.log(1.2) * 100 // the most one wheel event zooms: a step of 1.2

function displayRows(p: Project): Track[] {
  const v = p.tracks.filter((t) => t.kind === 'video').reverse()
  const a = p.tracks.filter((t) => t.kind === 'audio')
  return [...v, ...a]
}

export function Timeline() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const offline = useStore((s) => s.offline)
  const zoom = useStore((s) => s.zoom)
  const cutPreview = useStore((s) => s.cutPreview)
  const { time } = usePlayhead()
  const scrollRef = useRef<HTMLDivElement>(null)
  const lanesRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => displayRows(project), [project])
  const rowTops = useMemo(() => {
    const tops: number[] = []
    let y = 0
    for (const r of rows) {
      tops.push(y)
      y += rowH(r)
    }
    return { tops, total: y }
  }, [rows])
  const duration = projectDuration(project)
  const range = rangeOf(project)
  const notes = project.notes || []
  // the captions' row is there whenever there are captions, shown or hidden: its "CC" is the switch
  const cues = useMemo(() => captionCues(project), [project])
  const capsOn = !!project.captions?.on
  const blends = useMemo(() => clipBlends(project), [project])
  // linked clips that have drifted apart: how far this clip is from its partner (seconds; + = later)
  const outOfSync = useMemo(() => {
    const out = new Map<string, number>()
    const groups = new Map<string, Clip[]>()
    for (const c of project.clips) {
      if (!c.linkId || c.freeze) continue
      if (!groups.has(c.linkId)) groups.set(c.linkId, [])
      groups.get(c.linkId)!.push(c)
    }
    const origin = (c: Clip) => c.start - c.in / (clipSpeed(c) || 1) // where the start of the file would sit on the timeline
    for (const g of groups.values()) {
      if (g.length < 2 || g.some((c) => c.mediaId !== g[0].mediaId || clipSpeed(c) !== clipSpeed(g[0]) || !!c.keys?.speed?.length)) continue
      for (const c of g) {
        const other = g.find((x) => x !== c)!
        const d = origin(c) - origin(other)
        if (Math.abs(d) > 0.5 / project.settings.fps) out.set(c.id, d)
      }
    }
    return out
  }, [project])
  const [viewW, setViewW] = useState(1200)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  // where the clip or edge being dragged has just snapped to (a line is drawn there), or null
  const [snapLine, setSnapLine] = useState<number | null>(null)
  const snapPoint = useRef<number | null>(null)
  const tool = useStore((st) => st.tool)
  const snapOn = useStore((st) => st.snap)
  const curvesOn = useStore((st) => st.curves)
  const mixerOn = useStore((st) => st.mixer)
  const showLight = useStore((st) => st.useProxies) // the preview shows the lighter copies of heavy files
  useStore((st) => st.proxyTick) // (drawn again when a lighter copy becomes ready)
  useStore((st) => st.stableTick) // (... and when a clip has been steadied)
  useStore((st) => st.reverseTick) // (... and when a clip's backwards copy is ready)
  const userKeys = useStore((st) => st.keys)
  const keyHint = (id: string) => (hintFor(id, userKeys) ? ` (${hintFor(id, userKeys)})` : '')
  const targets = useStore((st) => st.targets)
  const markers = project.markers || []
  const markH = markers.length ? MARK_H : 0
  const [markerEdit, setMarkerEdit] = useState<{ id: string; x: number; y: number } | null>(null)
  const editing = markerEdit ? markers.find((m) => m.id === markerEdit.id) : undefined
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const contentW = Math.max((duration + 30) * zoom, viewW - HEADER_W)
  // a new or just-opened project starts at the beginning of the timeline
  useEffect(() => {
    const home = () => {
      if (scrollRef.current) scrollRef.current.scrollLeft = 0
    }
    window.addEventListener('vedit-timeline-home', home)
    return () => window.removeEventListener('vedit-timeline-home', home)
  }, [])
  const mediaById = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media])
  const offlineSet = useMemo(() => new Set(offline), [offline])
  const selSet = useMemo(() => new Set(selection), [selection])

  // keep the playhead in view while playing
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !getPlayhead().playing) return
    const x = time * zoom
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - HEADER_W - 40) el.scrollLeft = Math.max(0, x - 80)
  }, [time, zoom])

  const timeAtClientX = (clientX: number) => {
    const r = lanesRef.current!.getBoundingClientRect()
    return Math.max(0, (clientX - r.left) / zoom)
  }
  // A drag on the timeline that reaches an end of the view scrolls the timeline that way, and
  // the drag goes on over what comes into view: the selection box grows, the playhead and the
  // clip keep following the mouse. (The owner, zoomed in, could not select from the middle of an
  // edit to its end: the box stopped at the edge of the view.) `move` is the drag's own handler;
  // it is run again with the last mouse position each time the timeline has scrolled, so it must
  // work out where the mouse is on the TIMELINE (timeAtClientX, or the scroll added to a pixel
  // distance: see `scrolled`), never from screen pixels alone. Nothing scrolls before the mouse
  // has moved a little from where it was pressed, so a click near the edge stays a click.
  function edgeScroll(down: { clientX: number; clientY: number }, move: (ev: MouseEvent) => void, vertical = false) {
    let last: MouseEvent | null = null
    let timer = 0
    let armed = false
    const speed = (past: number) => Math.sign(past) * Math.min(EDGE_MAX, 3 + Math.abs(past) * 0.35)
    const tick = () => {
      const el = scrollRef.current
      const lanes = lanesRef.current
      if (!el || !lanes || !last) return
      const r = el.getBoundingClientRect()
      const left = r.left + HEADER_W // (the track names stay where they are)
      const right = r.left + el.clientWidth
      let vx = 0
      let vy = 0
      if (last.clientX > right - EDGE_PX) vx = speed(last.clientX - (right - EDGE_PX))
      else if (last.clientX < left + EDGE_PX) vx = speed(last.clientX - (left + EDGE_PX))
      if (vertical) {
        // (the ruler and the rows above the tracks stay where they are too)
        const top = r.top + (lanes.getBoundingClientRect().top - r.top + el.scrollTop)
        const bottom = r.top + el.clientHeight
        if (last.clientY > bottom - EDGE_PX / 2) vy = speed(last.clientY - (bottom - EDGE_PX / 2))
        else if (last.clientY < top + EDGE_PX / 2) vy = speed(last.clientY - (top + EDGE_PX / 2))
      }
      if (!vx && !vy) return
      const x0 = el.scrollLeft
      const y0 = el.scrollTop
      if (vx) el.scrollLeft = x0 + vx
      if (vy) el.scrollTop = y0 + vy
      if (el.scrollLeft !== x0 || el.scrollTop !== y0) move(last)
    }
    return {
      track(ev: MouseEvent) {
        last = ev
        if (!armed && Math.abs(ev.clientX - down.clientX) < 4 && Math.abs(ev.clientY - down.clientY) < 4) return
        armed = true
        if (!timer) timer = window.setInterval(tick, EDGE_STEP_MS)
      },
      stop() {
        window.clearInterval(timer)
        timer = 0
        last = null
      }
    }
  }
  // how far the timeline has scrolled sideways since a drag began (for drags that count in pixels from where they started)
  const scrolled = (from: number) => (scrollRef.current?.scrollLeft ?? from) - from
  const trackAtClientY = (clientY: number): Track | undefined => {
    const r = lanesRef.current!.getBoundingClientRect()
    const y = clientY - r.top
    for (let i = 0; i < rows.length; i++) if (y >= rowTops.tops[i] && y < rowTops.tops[i] + rowH(rows[i])) return rows[i]
    return undefined
  }

  function snapPoints(p: Project, exclude: Set<string>): number[] {
    const pts = [0, getPlayhead().time]
    for (const c of p.clips) if (!exclude.has(c.id)) pts.push(c.start, clipEnd(c))
    for (const m of p.markers || []) {
      pts.push(m.time)
      if (m.end !== undefined) pts.push(m.end)
    }
    return pts
  }
  // where the playhead stops when it is dragged with Shift held: every cut, both ends of every
  // marker, In and Out
  function playheadStops(p: Project): number[] {
    const pts = editPoints(p)
    for (const m of p.markers || []) {
      pts.push(m.time)
      if (m.end !== undefined) pts.push(m.end)
    }
    if (p.inPoint != null) pts.push(p.inPoint)
    if (p.outPoint != null) pts.push(p.outPoint)
    return pts
  }
  function snapDelta(edges: number[], pts: number[]): number {
    let best = 0
    let bestDist = SNAP_PX / zoom
    snapPoint.current = null
    for (const e of edges)
      for (const p of pts) {
        const d = Math.abs(p - e)
        if (d < bestDist) {
          bestDist = d
          best = p - e
          snapPoint.current = p // remembered, so the line can show where it snapped
        }
      }
    return best
  }

  function onClipDown(e: React.MouseEvent, c: Clip) {
    if (e.button !== 0) return
    e.stopPropagation()
    const before = getState().project
    let sel = getState().selection
    const tool = getState().tool
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const ox = e.clientX - rect.left
    const edgeGrab: 'move' | 'left' | 'right' = ox < 7 ? 'left' : rect.width - ox < 7 ? 'right' : 'move'
    // with the Select tool, Ctrl on an edge is a ripple trim (as in Premiere)
    const rippleKey = e.ctrlKey && !e.shiftKey && edgeGrab !== 'move' && tool === 'select'
    // Alt+click takes just this clip, without the clips linked to it (its sound, or its picture)
    const solo = e.altKey && !e.shiftKey && !e.ctrlKey
    // Ctrl on the body of a clip: a drag makes a copy, a plain click adds it to (or takes it out of) the selection
    const copyKey = e.ctrlKey && !e.shiftKey && !e.altKey && edgeGrab === 'move' && tool !== 'razor' && tool !== 'slip' && tool !== 'slide'
    const selBefore = sel
    if (solo) sel = [c.id]
    else if (copyKey) sel = sel.includes(c.id) ? sel : withLinks(before, [c.id])
    else if (e.shiftKey || (e.ctrlKey && !rippleKey)) {
      const group = withLinks(before, [c.id])
      sel = sel.includes(c.id) ? sel.filter((x) => !group.includes(x)) : withLinks(before, [...sel, c.id])
    } else if (!sel.includes(c.id)) sel = withLinks(before, [c.id])
    if (!copyKey) setState({ selection: sel })
    if (!sel.includes(c.id)) return

    if (tool === 'razor') {
      // cut this clip (and the clips linked to it) where it was clicked; near the playhead it cuts exactly there
      const fps = before.settings.fps
      let at = timeAtClientX(e.clientX)
      if (Math.abs(at - getPlayhead().time) < SNAP_PX / zoom) at = getPlayhead().time
      const next = splitAt(before, Math.round(at * fps) / fps, solo ? [] : [c.id])
      if (next.clips.length !== before.clips.length) commit(solo ? splitAt(before, Math.round(at * fps) / fps, [c.id]) : next)
      return
    }
    // Slip and Slide work on the whole clip wherever you grab it
    const mode: 'move' | 'left' | 'right' = tool === 'slip' || tool === 'slide' ? 'move' : edgeGrab
    const how = mode === 'move' ? (tool === 'slip' ? 'slip' : tool === 'slide' ? 'slide' : 'move') : tool === 'roll' ? 'roll' : tool === 'ripple' || rippleKey ? 'ripple' : 'trim'
    const say = (what: string, by: number) => setState({ status: `${what} ${by >= 0 ? '+' : '−'}${Math.abs(by).toFixed(2)}s` })
    const startX = e.clientX
    const startY = e.clientY
    const startScroll = scrollRef.current?.scrollLeft ?? 0
    const kind = trackOf(before, c.trackId)!.kind
    const kindTracks = before.tracks.filter((t) => t.kind === kind)
    const fromIdx = kindTracks.findIndex((t) => t.id === c.trackId)
    const moving = new Set(mode === 'move' ? sel : solo ? [c.id] : withLinks(before, [c.id]))
    const pts = snapPoints(before, moving)
    let moved = false
    let copied: string[] = []
    // snapping is on unless the Snap switch is off; holding Alt lets go of it for one drag
    const snapping = (ev: MouseEvent) => getState().snap && (!ev.altKey || solo)

    const mm = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3 && Math.abs(ev.clientY - startY) < 3) return
      moved = true
      snapPoint.current = null
      let dt = (ev.clientX - startX + (how === 'slip' ? 0 : scrolled(startScroll))) / zoom
      if (how === 'slip') {
        // dragging left pulls the footage left: the clip shows a later part
        setLive(slipClip(before, c.id, -dt, solo))
        const now = getState().project.clips.find((x) => x.id === c.id)
        say('Slip', ((now?.in ?? c.in) - c.in) / (clipSpeed(c) || 1))
      } else if (how === 'slide') {
        if (snapping(ev)) dt += snapDelta([c.start + dt, clipEnd(c) + dt], pts)
        setLive(slideClip(before, c.id, dt, solo))
        say('Slide', (getState().project.clips.find((x) => x.id === c.id)?.start ?? c.start) - c.start)
      } else if (mode === 'move') {
        const movingClips = before.clips.filter((x) => moving.has(x.id))
        if (snapping(ev)) dt += snapDelta(movingClips.flatMap((x) => [x.start + dt, clipEnd(x) + dt]), pts)
        const over = trackAtClientY(ev.clientY)
        let by = 0
        if (over && over.kind === kind) by = kindTracks.findIndex((t) => t.id === over.id) - fromIdx
        if (copyKey) {
          // the clips stay; copies of them follow the mouse
          const r = duplicateClips(before, sel, dt, by ? { kind, by } : null)
          copied = r.ids
          setLive(r.project)
        } else setLive(moveClips(before, sel, dt, by ? { kind, by } : null))
      } else {
        const edge = mode === 'left' ? c.start + dt : clipEnd(c) + dt
        if (snapping(ev)) dt += snapDelta([edge], pts)
        if (how === 'roll') {
          setLive(rollEdit(before, c.id, mode, dt, solo))
          const now = getState().project.clips.find((x) => x.id === c.id)!
          say('Roll', mode === 'left' ? now.start - c.start : clipEnd(now) - clipEnd(c))
        } else if (how === 'ripple') {
          setLive(rippleTrim(before, c.id, mode, dt, solo))
          say('Ripple trim', (getState().project.clips.find((x) => x.id === c.id)?.duration ?? c.duration) - c.duration)
        } else setLive(trimClip(before, c.id, mode, dt, solo))
      }
      // the snap line: only when an edge of what is being dragged really sits on that point now
      // (a trim can stop short of it, when the clip runs out of footage)
      const at = snapPoint.current
      if (at === null) setSnapLine(null)
      else {
        const watch = new Set(copyKey ? copied : mode === 'move' ? [...moving] : solo ? [c.id] : withLinks(before, [c.id]))
        const there = getState().project.clips.some((x) => watch.has(x.id) && (Math.abs(x.start - at) < 1e-3 || Math.abs(clipEnd(x) - at) < 1e-3))
        setSnapLine(there ? at : null)
      }
    }
    // (a slip changes what the clip shows, not where anything is: no reason to scroll)
    const auto = edgeScroll(e, mm, mode === 'move')
    const onMove = (ev: MouseEvent) => {
      mm(ev)
      if (how !== 'slip') auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', mu)
      setSnapLine(null)
      if (moved) {
        commit(getState().project, before)
        if (copyKey && copied.length) setState({ selection: copied })
      } else if (copyKey) {
        // a click, not a drag: add it to the selection, or take it out
        const group = withLinks(before, [c.id])
        setState({ selection: selBefore.includes(c.id) ? selBefore.filter((x) => !group.includes(x)) : withLinks(before, [...selBefore, c.id]) })
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', mu)
  }

  // A click or a drag in the ruler moves the playhead. With Shift held it clicks onto a cut, a
  // marker, In or Out when it comes near one (as in Premiere), and the white line shows that it
  // did. Shift is read on every move, so it can be pressed or let go in the middle of a drag.
  // Without Shift the playhead goes exactly where the mouse is.
  function onRulerDown(e: React.MouseEvent) {
    engine.pause()
    const go = (ev: { clientX: number; shiftKey: boolean }) => {
      let t = timeAtClientX(ev.clientX)
      let on: number | null = null
      if (ev.shiftKey) {
        let best = PLAYHEAD_SNAP_PX / getState().zoom
        for (const s of playheadStops(getState().project)) {
          const d = Math.abs(s - t)
          if (d < best) {
            best = d
            on = s
          }
        }
        if (on !== null) t = on
      }
      setSnapLine(on)
      engine.seek(t)
    }
    go(e)
    const auto = edgeScroll(e, go)
    const mm = (ev: MouseEvent) => {
      go(ev)
      auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      setSnapLine(null)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }

  // Drag on an empty part of the timeline to select every clip the box touches (Shift or Ctrl adds
  // to what is already selected). A plain click on empty space clears the selection.
  function onLanesDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    const r0 = lanesRef.current!.getBoundingClientRect()
    const sx = e.clientX - r0.left
    const sy = e.clientY - r0.top
    const base = e.shiftKey || e.ctrlKey ? getState().selection : []
    let moved = false
    const mm = (ev: MouseEvent) => {
      const r = lanesRef.current!.getBoundingClientRect()
      const x = ev.clientX - r.left
      const y = ev.clientY - r.top
      if (!moved && Math.abs(x - sx) < 4 && Math.abs(y - sy) < 4) return
      moved = true
      const box = { x: Math.min(sx, x), y: Math.min(sy, y), w: Math.abs(x - sx), h: Math.abs(y - sy) }
      setMarquee(box)
      const p = getState().project
      const t0 = box.x / zoom
      const t1 = (box.x + box.w) / zoom
      const hit = p.clips
        .filter((c) => {
          const i = rows.findIndex((t) => t.id === c.trackId)
          if (i < 0) return false
          const top = rowTops.tops[i]
          return c.start < t1 && clipEnd(c) > t0 && top < box.y + box.h && top + rowH(rows[i]) > box.y
        })
        .map((c) => c.id)
      setState({ selection: withLinks(p, [...new Set([...base, ...hit])]) })
    }
    // (the box is kept in the timeline's own coordinates, so it grows as the timeline scrolls under the mouse)
    const auto = edgeScroll(e, mm, true)
    const onMove = (ev: MouseEvent) => {
      mm(ev)
      auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', mu)
      setMarquee(null)
      if (!moved) setState({ selection: base })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', mu)
  }

  // Drag the In or Out marker on the ruler.
  // Captions on the timeline: drag one to slide it, drag an edge to change when it starts or ends.
  function onCueDown(e: React.MouseEvent, i: number) {
    e.stopPropagation()
    e.preventDefault()
    const before = getState().project
    const fps = before.settings.fps
    const cue = cues[i]
    const clip = before.clips.find((c) => c.id === cue.clip)
    if (!clip) return
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const mode = e.clientX - box.left < 6 ? 'start' : box.right - e.clientX < 6 ? 'end' : 'move'
    const prev = cues[i - 1]
    const next = cues[i + 1]
    const lower = Math.max(clip.start, prev ? prev.words[prev.words.length - 1].te : 0)
    const upper = Math.min(clipEnd(clip), next ? next.start : Infinity)
    const t0 = timeAtClientX(e.clientX)
    const snap = (t: number) => Math.round(t * fps) / fps
    let moved = false
    engine.pause()
    const mm = (ev: MouseEvent) => {
      const dt = timeAtClientX(ev.clientX) - t0
      if (!moved && Math.abs(dt * zoom) < 3) return
      moved = true
      let s = cue.start
      let en = cue.end
      if (mode === 'move') {
        const d = Math.max(lower - cue.start, Math.min(upper - cue.end, dt))
        s = snap(cue.start + d)
        en = snap(cue.end + d)
      } else if (mode === 'start') s = snap(Math.max(lower, Math.min(cue.end - 0.1, cue.start + dt)))
      else en = snap(Math.max(cue.start + 0.1, Math.min(upper, cue.end + dt)))
      setLive(before) // every step starts again from how it was when the drag began
      setCueTiming(cue, s, en, true)
      engine.seek(mode === 'end' ? Math.max(s, en - 1 / fps) : s)
    }
    const auto = edgeScroll(e, mm)
    const onMove = (ev: MouseEvent) => {
      mm(ev)
      auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', mu)
      if (moved && getState().project !== before) commit(getState().project, before)
      else if (!moved) {
        engine.seek(cue.start)
        setState({ sideTab: 'captions' })
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', mu)
  }

  function onRangeDown(e: React.MouseEvent, which: 'in' | 'out') {
    e.stopPropagation()
    e.preventDefault()
    const before = getState().project
    const fps = before.settings.fps
    // keep the marker under the same spot of the pointer it was grabbed at
    const grab = timeAtClientX(e.clientX) - ((which === 'in' ? before.inPoint : before.outPoint) ?? 0)
    const mm = (ev: MouseEvent) => {
      const p = getState().project
      let t = Math.round((timeAtClientX(ev.clientX) - grab) * fps) / fps
      if (which === 'in') {
        if (p.outPoint != null) t = Math.min(t, p.outPoint - 1 / fps)
        setLive({ ...p, inPoint: Math.max(0, t) })
      } else {
        t = Math.max(t, (p.inPoint ?? 0) + 1 / fps)
        setLive({ ...p, outPoint: t })
      }
    }
    const auto = edgeScroll(e, mm)
    const onMove = (ev: MouseEvent) => {
      mm(ev)
      auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', mu)
      if (getState().project !== before) commit(getState().project, before)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', mu)
  }

  async function onDrop(e: React.DragEvent, track: Track) {
    e.preventDefault()
    const t = timeAtClientX(e.clientX)
    const vTrack = track.kind === 'video' ? track.id : 'V1'
    const aTrack = track.kind === 'audio' ? track.id : 'A1'
    const template = e.dataTransfer.getData('application/x-vedit-template')
    if (template) {
      // a template from the Media tab: it lands at this moment, on free tracks from this one up
      try {
        dropTemplate({ template, time: Math.round(t * project.settings.fps) / project.settings.fps, track: track.kind === 'video' ? track.id : undefined })
      } catch (err) {
        setState({ status: String((err as Error).message || err) })
      }
      return
    }
    const fromSource = e.dataTransfer.getData('application/x-vedit-source')
    if (fromSource) {
      // the marked part of the file in the source monitor: it replaces what is there; hold Ctrl to push things later instead
      try {
        const d = JSON.parse(fromSource) as { mediaId: string; in: number; out: number; part: 'both' | 'video' | 'audio' }
        insertFromSource({ mediaId: d.mediaId, in: d.in, out: d.out, at: t, mode: e.ctrlKey ? 'insert' : 'overwrite', video: d.part === 'audio' ? null : vTrack, audio: d.part === 'video' ? null : aTrack, stay: true })
      } catch (err) {
        setState({ status: String((err as Error).message || err) })
      }
      return
    }
    const mediaId = e.dataTransfer.getData('application/x-vedit-media')
    if (mediaId) {
      try {
        place(mediaId, t, vTrack, aTrack, track.kind) // (only the track it was dropped on gives way)
      } catch (err) {
        setState({ status: String((err as Error).message || err) }) // (a sequence cannot go inside itself)
      }
      return
    }
    const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
    if (paths.length) {
      const items = await importDropped(paths)
      let at = t
      for (const m of items) at = placeEnd(place(m.id, at, vTrack, aTrack, track.kind), at)
    }
  }

  function onWheel(e: React.WheelEvent) {
    if (!e.ctrlKey) return
    const el = scrollRef.current!
    const tAt = timeAtClientX(e.clientX)
    // One notch of a mouse wheel is a step of 1.2, as it always was. A trackpad (two fingers
    // with Ctrl held, or a pinch, which arrives as Ctrl + wheel) sends many small moves instead:
    // each of those zooms by its own size, so the timeline follows the fingers and does not jump.
    const step = Math.max(-WHEEL_NOTCH, Math.min(WHEEL_NOTCH, e.deltaY))
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * Math.exp(-step / 100)))
    if (z === zoom) return
    setState({ zoom: z })
    requestAnimationFrame(() => {
      const r = lanesRef.current!.getBoundingClientRect()
      el.scrollLeft += tAt * z - (e.clientX - r.left)
    })
  }

  // a marker: click = go there and open its little editor; drag = move it
  // part: the marker itself (drag = move it; Alt+drag = stretch it over a section), the end of its
  // section (drag = make the section longer or shorter), or the bar of its section (drag = move it).
  function onMarkerDown(e: React.MouseEvent, m: Marker, part: 'point' | 'end' | 'bar' = 'point') {
    if (e.button !== 0) return
    e.stopPropagation()
    const before = getState().project
    const x0 = e.clientX
    const scroll0 = scrollRef.current?.scrollLeft ?? 0
    let moved = false
    engine.pause()
    engine.seek(part === 'end' && m.end !== undefined ? m.end : m.time)
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const stretch = part === 'end' || (part === 'point' && e.altKey)
    const mm = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return
      moved = true
      const fps = before.settings.fps
      const d = (ev.clientX - x0 + scrolled(scroll0)) / zoom
      const round = (x: number) => Math.round(x * fps) / fps
      let next: Marker
      if (stretch) {
        // the start stays; the end follows the mouse (back onto the start = a point again)
        const end = round(Math.max(m.time, (part === 'end' && m.end !== undefined ? m.end : m.time) + d))
        next = { ...m, end }
        if (end < m.time + 0.5 / fps) delete next.end
        engine.seek(end)
      } else {
        const t = round(Math.max(0, m.time + d))
        next = { ...m, time: t }
        if (m.end !== undefined) next.end = round(t + (m.end - m.time))
        engine.seek(t)
      }
      setLive({ ...before, markers: (before.markers || []).map((k) => (k.id === m.id ? next : k)).sort((a, b) => a.time - b.time) })
    }
    const auto = edgeScroll(e, mm)
    const onMove = (ev: MouseEvent) => {
      mm(ev)
      auto.track(ev)
    }
    const mu = () => {
      auto.stop()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', mu)
      if (moved) commit(getState().project, before)
      else setMarkerEdit((cur) => (cur?.id === m.id ? null : { id: m.id, x: box.left, y: box.bottom + 4 }))
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', mu)
  }

  // A keyframe's diamond on a clip: a click goes to it; dragging moves that moment in time (every
  // setting that has a keyframe there moves with it), on whole frames, inside the clip.
  function onKeyDotDown(e: React.MouseEvent, c: Clip, kt: number) {
    const before = getState().project
    const x0 = e.clientX
    const fps = before.settings.fps
    let moved = false
    engine.pause()
    setState({ selection: withLinks(before, [c.id]), sideTab: 'clip' })
    const mm = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return
      moved = true
      const at = Math.round((c.start + kt + (ev.clientX - x0) / zoom) * fps) / fps
      const t = Math.max(0, Math.min(c.duration, at - c.start))
      setLive(withKeyTimeMoved(before, c.id, kt, t))
      engine.seek(c.start + t)
    }
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
      if (moved && getState().project !== before) commit(getState().project, before)
      else if (!moved) engine.seek(c.start + kt)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }
  // the right-click menu of a marker (its point, the bar of its section, or the end of it)
  const markerItems = (m: Marker, x: number, y: number) => [
    { title: m.name || (m.end !== undefined ? 'Section' : 'Marker') },
    { label: 'Go to it', run: () => engine.seek(m.time) },
    { label: 'Open it: name, notes, colour…', run: () => setMarkerEdit({ id: m.id, x, y: y + 10 }) },
    m.end === undefined
      ? { label: 'Stretch it over a section', why: 'You can also Alt+drag the marker', run: () => updateMarker({ id: m.id, end: m.time + 2 }) }
      : { label: 'Back to a single point', run: () => updateMarker({ id: m.id, end: null }) },
    'sep' as const,
    { label: 'Delete this marker', danger: true, run: () => removeMarker({ id: m.id }) }
  ]
  // "Mark this clip as a section" opens the new marker straight away
  useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      const m = (getState().project.markers || []).find((k) => k.id === id)
      const lanes = lanesRef.current
      if (!m || !lanes) return
      const r = lanes.getBoundingClientRect()
      setMarkerEdit({ id, x: Math.max(r.left, r.left + m.time * zoom), y: r.top + 4 })
    }
    window.addEventListener('vedit-marker-open', open)
    return () => window.removeEventListener('vedit-marker-open', open)
  }, [zoom])
  function toggleTrack(t: Track, key: 'muted' | 'hidden' | 'locked') {
    const p = getState().project
    commit({ ...p, tracks: p.tracks.map((x) => (x.id === t.id ? { ...x, [key]: !x[key] } : x)) })
  }

  const ticks = useMemo(() => {
    // Ticks are counted in frames so labels land on whole timecode values, also at 23.976/29.97.
    const fps = project.settings.fps
    const base = Math.round(fps)
    const stepsInFrames = [1, 2, 6, base / 2, base, 2 * base, 5 * base, 10 * base, 15 * base, 30 * base, 60 * base, 120 * base, 300 * base, 600 * base, 1800 * base]
    const stepF = stepsInFrames.find((f) => (f / fps) * zoom >= 80) || 3600 * base
    const out: number[] = []
    for (let f = 0; (f / fps) * zoom <= contentW; f += stepF) out.push(f / fps)
    return out
  }, [zoom, contentW, project.settings.fps])

  return (
    <div className="timeline" onWheel={onWheel}>
      <div className="tl-tools">
        {TOOLS.map((x) => (
          <button key={x.id} data-key={hintFor(`tool.${x.id}`, userKeys) || undefined} className={tool === x.id ? 'tool on' : 'tool'} title={`${x.name} tool${hintFor(`tool.${x.id}`, userKeys) ? ` (${hintFor(`tool.${x.id}`, userKeys)})` : ''}. ${x.hint}`} onClick={() => setState({ tool: x.id })}>
            {x.name}
          </button>
        ))}
        <span className="sep" />
        <button className="tool" data-key={hintFor('addMarker', userKeys) || undefined} title={`Add a marker at the playhead${hintFor('addMarker', userKeys) ? ` (${hintFor('addMarker', userKeys)})` : ''}. Click a marker to name it; ${hintFor('nextMarker', userKeys) || 'Next marker'} and ${hintFor('prevMarker', userKeys) || 'Previous marker'} jump to the next and the one before.`} onClick={() => addMarker()}>
          + Marker
        </button>
        <button
          className="tool add-shot"
          title="Add a 3D shot at the playhead: a small scene with a camera and stand-ins, to work a shot out before it is filmed or generated. Export it and give the clip to a video model as the reference."
          onClick={() => {
            try {
              addScene({})
            } catch (e) {
              setState({ status: String((e as Error).message) })
            }
          }}
        >
          + 3D shot
        </button>
        <button className={snapOn ? 'tool on' : 'tool'} data-key={hintFor('snap', userKeys) || undefined} title={`Snapping${hintFor('snap', userKeys) ? ` (${hintFor('snap', userKeys)})` : ''}: while you drag, clips and edges click onto cuts, the playhead and markers. Hold Alt to let go of it for one drag.`} onClick={() => setSnap()}>
          Snap
        </button>
        <span className="sep" />
        <button className="tool" title="Add a video track on top" onClick={() => newTrack({ kind: 'video' })}>
          + V
        </button>
        <button className="tool" title="Add an audio track at the bottom" onClick={() => newTrack({ kind: 'audio' })}>
          + A
        </button>
        <span className="sep" />
        <button className={curvesOn ? 'tool on' : 'tool'} title="Curves: the animated settings of the selected clip as lines. Drag a keyframe sideways to change when, up or down to change how much, and choose how each move eases." onClick={() => setState({ curves: !curvesOn })}>
          Curves
        </button>
        <button
          className={mixerOn ? 'tool on' : project.tracks.some(hasMix) ? 'tool has' : 'tool'}
          title="Mixer: the volume, pan, Solo, EQ and compressor of each audio track, and the master volume. What you set there is heard in the preview and comes out the same in the export."
          onClick={() => setState({ mixer: !mixerOn })}
        >
          Mixer
        </button>
        <span className="tl-hint">{TOOLS.find((x) => x.id === tool)!.hint}</span>
        {/* how closely the timeline is looked at: the same commands as the keys, for a laptop without a mouse wheel */}
        <span className="tl-zoom">
          <button className="tool" disabled={zoom <= ZOOM_MIN} title={`Zoom the timeline out: see more of it${keyHint('zoomOut')}`} onClick={() => zoomOut()}>
            −
          </button>
          <input
            type="range"
            min={0}
            max={SLIDER_MAX}
            step={1}
            value={sliderOf(zoom)}
            title="Zoom the timeline: drag left to see more of it, right to look closer. Ctrl + mouse wheel (or two fingers on a trackpad with Ctrl held) zooms where the mouse is."
            onChange={(e) => zoomTo(zoomOfSlider(Number(e.target.value)))}
            // (a press on the knob that moves nothing sends no "change", so the slider would keep the keyboard)
            onPointerUp={(e) => e.currentTarget.blur()}
          />
          <button className="tool" disabled={zoom >= ZOOM_MAX} title={`Zoom the timeline in: look closer${keyHint('zoomIn')}`} onClick={() => zoomIn()}>
            +
          </button>
          <button className="tool" data-key={hintFor('fit', userKeys) || undefined} title={`Fit: the whole timeline in view${keyHint('fit')}`} onClick={() => fitZoom()}>
            Fit
          </button>
        </span>
      </div>
      {markerEdit && editing && (
        <div className="marker-edit" style={{ left: Math.max(8, Math.min(window.innerWidth - 350, markerEdit.x - 20)), top: Math.max(8, Math.min(markerEdit.y, window.innerHeight - 320)) }} onMouseDown={(e) => e.stopPropagation()}>
          <div className="marker-when">
            {editing.end !== undefined
              ? `Section · ${formatTC(editing.time, project.settings.fps)} to ${formatTC(editing.end, project.settings.fps)} · ${(editing.end - editing.time).toFixed(2)} s`
              : `Marker · ${formatTC(editing.time, project.settings.fps)}`}
          </div>
          <input
            autoFocus
            placeholder={editing.end !== undefined ? 'Name this section' : 'Name this marker'}
            value={editing.name || ''}
            onChange={(e) => updateMarker({ id: editing.id, name: e.target.value })}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && setMarkerEdit(null)}
          />
          <textarea
            className="marker-note"
            rows={5}
            placeholder="Notes: what this part is for, what still has to happen here…"
            value={editing.note || ''}
            onChange={(e) => updateMarker({ id: editing.id, note: e.target.value })}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') setMarkerEdit(null)
            }}
          />
          <div className="marker-colors">
            {MARKER_COLORS.map((col) => (
              <button key={col} className={(editing.color || MARKER_COLORS[0]) === col ? 'on' : ''} style={{ background: col }} title="Color" onClick={() => updateMarker({ id: editing.id, color: col })} />
            ))}
            <span className="grow" />
            {editing.end === undefined ? (
              <button onClick={() => updateMarker({ id: editing.id, end: editing.time + 2 })} title="Make it cover a stretch of the timeline (2 seconds to start with; drag its end to change that). You can also Alt+drag the marker.">
                Section
              </button>
            ) : (
              <button onClick={() => updateMarker({ id: editing.id, end: null })} title="Back to a single point">
                Point
              </button>
            )}
            <button
              onClick={() => {
                removeMarker({ id: editing.id })
                setMarkerEdit(null)
              }}
            >
              Delete
            </button>
            <button onClick={() => setMarkerEdit(null)}>Done</button>
          </div>
        </div>
      )}
      <div className="tl-scroll" ref={scrollRef}>
        <div className="tl-inner" style={{ width: HEADER_W + contentW }}>
          {/* The markers' own row, above the ruler (it is only there once the sequence has a marker).
              Everything about a marker is done here: click to open it, drag to move it, Alt+drag to
              stretch it over a section. The ruler below stays free for the playhead. */}
          {markers.length > 0 && (
            <div className="tl-markrow" style={{ height: MARK_H }}>
              <div className="tl-corner mark" style={{ width: HEADER_W }} title="Markers. Click one to open it (name, notes, colour), drag it to move it, Alt+drag it to stretch it over a section. Double-click an empty spot of this row to add one.">
                Markers
              </div>
              <div
                className="tl-marklane"
                style={{ width: contentW }}
                onDoubleClick={(e) => {
                  if (e.target === e.currentTarget) addMarker({ time: Math.round(timeAtClientX(e.clientX) * project.settings.fps) / project.settings.fps })
                }}
                onContextMenu={(e) => {
                  if (e.target !== e.currentTarget) return
                  const at = Math.round(timeAtClientX(e.clientX) * project.settings.fps) / project.settings.fps
                  openMenu(e, [{ title: `Markers at ${at.toFixed(2)}s` }, { label: 'Add a marker here', hint: hintFor('addMarker', userKeys), run: () => addMarker({ time: at }) }])
                }}
              >
                {markers
                  .filter((m) => m.end !== undefined)
                  .map((m) => (
                    <div
                      key={`${m.id}-span`}
                      className={`marker-span ${markerEdit?.id === m.id ? 'on' : ''}`}
                      style={{ left: m.time * zoom, width: Math.max(2, (m.end! - m.time) * zoom), background: m.color || MARKER_COLORS[0] }}
                      title={`${m.name || 'Section'} · ${formatTC(m.time, project.settings.fps)} to ${formatTC(m.end!, project.settings.fps)}${m.note ? ' · has notes' : ''}. Click to open it. Drag to move it; drag its end to make it longer or shorter.`}
                      onMouseDown={(e) => e.button === 0 && onMarkerDown(e, m, 'bar')}
                      onContextMenu={(e) => openMenu(e, markerItems(m, e.clientX, e.clientY))}
                    >
                      <span>{m.name || ''}</span>
                    </div>
                  ))}
                {markers
                  .filter((m) => m.end === undefined && m.name)
                  .map((m) => (
                    <div
                      key={`${m.id}-label`}
                      className="marker-label"
                      style={{ left: m.time * zoom + 9 }}
                      title={`${m.name} · ${formatTC(m.time, project.settings.fps)}${m.note ? ' · has notes' : ''}. Click to open it.`}
                      onMouseDown={(e) => e.button === 0 && onMarkerDown(e, m)}
                      onContextMenu={(e) => openMenu(e, markerItems(m, e.clientX, e.clientY))}
                    >
                      {m.name}
                    </div>
                  ))}
                {markers.map((m) => (
                  <div
                    key={m.id}
                    className={`marker ${markerEdit?.id === m.id ? 'on' : ''} ${m.note ? 'noted' : ''}`}
                    style={{ left: m.time * zoom, borderTopColor: m.color || MARKER_COLORS[0] }}
                    title={`${m.name || 'Marker'} · ${formatTC(m.time, project.settings.fps)}${m.note ? ' · has notes' : ''}. Click to open it (name, notes, colour). Drag to move it. Alt+drag to stretch it over a section.`}
                    onMouseDown={(e) => e.button === 0 && onMarkerDown(e, m)}
                    onContextMenu={(e) => {
                      const x = e.clientX
                      const y = e.clientY
                      openMenu(e, markerItems(m, x, y))
                    }}
                  />
                ))}
                {markers
                  .filter((m) => m.end !== undefined)
                  .map((m) => (
                    <div
                      key={`${m.id}-end`}
                      className="marker-end"
                      style={{ left: m.end! * zoom, background: m.color || MARKER_COLORS[0] }}
                      title="Drag to make the section longer or shorter"
                      onMouseDown={(e) => e.button === 0 && onMarkerDown(e, m, 'end')}
                      onContextMenu={(e) => openMenu(e, markerItems(m, e.clientX, e.clientY))}
                    />
                  ))}
                <div className="mark-playhead" style={{ left: time * zoom }} />
              </div>
            </div>
          )}
          <div className="tl-rulerrow" style={{ height: RULER_H, top: markH }}>
            <div className="tl-corner" style={{ width: HEADER_W }}>
              {formatTC(time, project.settings.fps)}
            </div>
            <div className="tl-ruler" style={{ width: contentW }} onMouseDown={onRulerDown}>
              {ticks.map((t) => (
                <div key={t} className="tick" style={{ left: t * zoom }}>
                  <span>{formatTC(t, project.settings.fps)}</span>
                </div>
              ))}
              {range && <div className="range-band" style={{ left: range.start * zoom, width: (range.end - range.start) * zoom }} />}
              {project.inPoint != null && (
                <div
                  className="range-handle in"
                  style={{ left: project.inPoint * zoom }}
                  title={`In ${formatTC(project.inPoint, project.settings.fps)} — drag to move`}
                  onMouseDown={(e) => onRangeDown(e, 'in')}
                />
              )}
              {project.outPoint != null && (
                <div
                  className="range-handle out"
                  style={{ left: project.outPoint * zoom }}
                  title={`Out ${formatTC(project.outPoint - 1 / project.settings.fps, project.settings.fps)} — drag to move`}
                  onMouseDown={(e) => onRangeDown(e, 'out')}
                />
              )}
              {notes.map((n, i) => (
                <div
                  key={n.id}
                  className={`note-pin ${n.resolved ? 'done' : ''}`}
                  style={{ left: n.time * zoom }}
                  title={`Note ${i + 1}: ${n.text}`}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    engine.pause()
                    engine.seek(n.time)
                    setState({ sideTab: 'notes' })
                  }}
                >
                  {i + 1}
                </div>
              ))}
              {/* the markers themselves live in their own row above; here only a fine line shows where each one is,
                  and it lets clicks through, so the ruler is always free for moving the playhead */}
              {markers.map((m) => (
                <div
                  key={m.id}
                  className={`marker-tick ${m.end !== undefined ? 'zone' : ''}`}
                  style={{ left: m.time * zoom, width: m.end !== undefined ? Math.max(2, (m.end - m.time) * zoom) : undefined, background: m.color || MARKER_COLORS[0] }}
                />
              ))}
              <div className="playhead-cap" style={{ left: time * zoom }} />
            </div>
          </div>
          {cues.length > 0 && (
            <div className={`tl-caprow ${capsOn ? '' : 'off'}`} style={{ height: CAP_H, top: RULER_H + markH }}>
              <div
                className={`tl-corner cap ${capsOn ? 'on' : 'off'}`}
                role="button"
                aria-pressed={capsOn}
                style={{ width: HEADER_W }}
                title={
                  capsOn
                    ? 'Captions are showing. Click to hide them: they leave the picture and the export, and stay here for when you want them back.\nDrag a caption to slide it, drag an edge to change when it starts or ends. Click one to fix its words.'
                    : 'Captions are hidden: they are not in the picture and not in the export. Click to show them again.'
                }
                onClick={() => setCaptions({ on: !capsOn })}
              >
                {capsOn ? 'CC' : 'CC off'}
              </div>
              <div className="tl-caplane" style={{ width: contentW }}>
                {cues.map((c, i) => (
                  <div
                    key={`${c.clip}:${c.words[0].index}`}
                    className={`cap-block ${time >= c.start && time < c.end ? 'now' : ''}`}
                    style={{ left: c.start * zoom, width: Math.max(4, (c.end - c.start) * zoom) }}
                    title={`${c.words.map((w) => w.w).join(' ')}\n${formatTC(c.start, project.settings.fps)} to ${formatTC(c.end, project.settings.fps)}\nDrag to slide, drag an edge to retime.`}
                    onMouseDown={(e) => onCueDown(e, i)}
                  >
                    {c.words.map((w) => w.w).join(' ')}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="tl-body">
          <div className="tl-heads" style={{ width: HEADER_W }}>
            {rows.map((t) => (
              <div
                key={t.id}
                className={`track-head ${t.kind}`}
                style={{ height: rowH(t) }}
                onContextMenu={(e) =>
                  openMenu(e, [
                    { title: `Track ${t.name}` },
                    { label: 'Add a video track', run: () => newTrack({ kind: 'video' }) },
                    { label: 'Add an audio track', run: () => newTrack({ kind: 'audio' }) },
                    'sep',
                    t.kind === 'video'
                      ? { label: t.hidden ? 'Show this track' : 'Hide this track', run: () => toggleTrack(t, 'hidden') }
                      : { label: t.muted ? 'Unmute this track' : 'Mute this track', run: () => toggleTrack(t, 'muted') },
                    t.kind === 'audio' ? { label: t.solo ? 'Solo off' : 'Solo: hear only this track', run: () => setTrackMix({ track: t.id, solo: !t.solo }) } : null,
                    t.kind === 'audio' ? { label: 'Show it in the Mixer', run: () => setState({ mixer: true, mixerTrack: t.id }) } : null,
                    { label: t.locked ? 'Unlock this track' : 'Lock this track', run: () => toggleTrack(t, 'locked') },
                    { label: `Select everything on ${t.name}`, run: () => setState({ selection: project.clips.filter((c) => c.trackId === t.id).map((c) => c.id) }) },
                    'sep',
                    {
                      label: `Remove ${t.name}`,
                      danger: true,
                      disabled: project.clips.some((c) => c.trackId === t.id) || rows.filter((x) => x.kind === t.kind).length < 2,
                      why: 'Only an empty track can be removed, and one of each kind stays',
                      run: () => deleteTrack({ track: t.id })
                    }
                  ])
                }
              >
                <span
                  className={`track-name ${targets[t.kind] === t.id ? 'target' : ''}`}
                  title={targets[t.kind] === t.id ? `Insert and Overwrite put the ${t.kind === 'video' ? 'picture' : 'sound'} on this track` : `Click to make this the track Insert and Overwrite put the ${t.kind === 'video' ? 'picture' : 'sound'} on`}
                  onClick={() => setState({ targets: { ...targets, [t.kind]: t.id } })}
                >
                  {t.name}
                </span>
                {t.kind === 'video' ? (
                  <button className={t.hidden ? 'chip on' : 'chip'} title="Hide track" onClick={() => toggleTrack(t, 'hidden')}>
                    Hide
                  </button>
                ) : (
                  <>
                    <button className={t.muted ? 'chip on' : 'chip'} title="Mute track" onClick={() => toggleTrack(t, 'muted')}>
                      M
                    </button>
                    <button className={t.solo ? 'chip solo on' : 'chip solo'} title="Solo: hear only this track (and any other track on Solo). The export follows it too, so switch it off when you are done listening." onClick={() => setTrackMix({ track: t.id, solo: !t.solo })}>
                      S
                    </button>
                  </>
                )}
                <button className={t.locked ? 'chip on' : 'chip'} title="Lock track" onClick={() => toggleTrack(t, 'locked')}>
                  Lock
                </button>
                {rows.filter((x) => x.kind === t.kind).length > 1 && !project.clips.some((c) => c.trackId === t.id) && (
                  <button
                    className="chip track-x"
                    title={`Remove ${t.name} (it is empty)`}
                    onClick={() => {
                      try {
                        deleteTrack({ track: t.id })
                      } catch (err) {
                        setState({ status: String((err as Error).message || err) })
                      }
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          <div
            className={`tl-lanes tool-${tool}`}
            ref={lanesRef}
            style={{ width: contentW, height: rowTops.total }}
            onMouseDown={(e) => e.button === 0 && onLanesDown(e)}
          >
            {rows.map((t, i) => (
              <div
                key={t.id}
                className={`lane ${t.kind} ${t.locked ? 'locked' : ''}`}
                style={{ top: rowTops.tops[i], height: rowH(t) }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDrop(e, t)}
                onContextMenu={(e) => openMenu(e, laneMenu(t.id, Math.round(timeAtClientX(e.clientX) * project.settings.fps) / project.settings.fps))}
              >
                {project.clips
                  .filter((c) => c.trackId === t.id)
                  .map((c) => {
                    const m = mediaById.get(c.mediaId)
                    const off = offlineSet.has(c.mediaId)
                    const bl = blends.get(c.id)
                    return (
                      <div
                        key={c.id}
                        className={`clip k-${c.kind || m?.kind || 'none'} t-${t.kind} ${selSet.has(c.id) ? 'sel' : ''} ${off ? 'offline' : ''} ${c.off ? 'off' : ''}`}
                        style={{ left: c.start * zoom, width: Math.max(2, c.duration * zoom) }}
                        title={`${c.kind === 'text' ? 'Text' : c.kind === 'shape' ? c.shape?.name || 'Shape' : c.kind === 'scene' ? `3D shot${c.scene?.subjects.length ? `: ${c.scene.subjects.length} in it` : ''}. Its export is the reference clip for a video model.` : c.kind === 'adjust' ? 'Adjustment layer: its color and effects go on everything under it' : m?.name || 'missing'}\nIn ${formatTC(c.in, project.settings.fps)}  Dur ${formatTC(c.duration, project.settings.fps)}${c.color ? '\nColor corrected (see the Clip tab)' : ''}`}
                        onDoubleClick={() => setState({ sideTab: 'clip' })}
                        onMouseDown={(e) => {
                          if (e.button === 0) onClipDown(e, c)
                          else e.stopPropagation()
                        }}
                        onContextMenu={(e) => {
                          // right-click: the clip is selected (with its sound) unless it already is, then its menu opens
                          const st = getState()
                          if (!st.selection.includes(c.id)) setState({ selection: st.linked ? withLinks(project, [c.id]) : [c.id] })
                          openMenu(e, clipMenu(c.id, Math.round(timeAtClientX(e.clientX) * project.settings.fps) / project.settings.fps))
                        }}
                      >
                        {!off && m && !c.kind && (t.kind === 'audio' ? m.hasAudio : m.hasVideo) && (
                          <ClipArt media={m} track={t.kind} start={c.start} clipIn={c.in} duration={c.duration} volume={c.volume} volumeKeys={t.kind === 'audio' ? c.keys?.volume : undefined} zoom={zoom} speed={clipSpeed(c)} mirror={c.reverse && !c.freeze ? mirrorOf(m) : 0} headerW={HEADER_W} scroller={scrollRef} />
                        )}
                        {t.kind === 'audio' && !off && m?.hasAudio && !c.freeze && <VolumeLine clip={c} zoom={zoom} locked={t.locked} />}
                        {!bl?.inLen && !!c.fadeIn && <span className="fade in" style={{ width: c.fadeIn * zoom }} />}
                        {!bl?.outLen && !!c.fadeOut && <span className="fade out" style={{ width: c.fadeOut * zoom }} />}
                        {!!bl?.inLen && <span className="dissolve in" style={{ width: (bl.inLen - bl.lead) * zoom }} />}
                        {!!bl?.outLen && <span className="dissolve out" style={{ width: (bl.outLen - bl.tail) * zoom }} />}
                        {/* sound clips show their keyframes as points on the volume line instead */}
                        {c.keys &&
                          t.kind !== 'audio' &&
                          keyTimes(c).map((kt) => (
                            <span
                              key={kt}
                              className="key-dot"
                              style={{ left: kt * zoom }}
                              title="Keyframe. Click to go to it, drag it to move it in time, right-click for more."
                              onMouseDown={(e) => {
                                e.stopPropagation()
                                if (e.button === 0) onKeyDotDown(e, c, kt)
                              }}
                              onContextMenu={(e) =>
                                openMenu(e, [
                                  { title: `Keyframe at ${formatTC(c.start + kt, project.settings.fps)}` },
                                  { label: 'Go to it', run: () => engine.seek(c.start + kt) },
                                  { label: 'Show its curves', run: () => setState({ selection: withLinks(project, [c.id]), curves: true }) },
                                  'sep',
                                  { label: 'Move evenly from here', run: () => commit(withKeysAt(getState().project, c.id, kt, { ease: 'linear' })) },
                                  { label: 'Ease in and out from here', run: () => commit(withKeysAt(getState().project, c.id, kt, { ease: 'inout' })) },
                                  { label: 'Strong ease in and out from here', run: () => commit(withKeysAt(getState().project, c.id, kt, { ease: 'inout3' })) },
                                  { label: 'Hold here, then jump', run: () => commit(withKeysAt(getState().project, c.id, kt, { ease: 'hold' })) },
                                  'sep',
                                  { label: 'Delete this keyframe', danger: true, run: () => commit(withKeysAt(getState().project, c.id, kt, { remove: true })) }
                                ])
                              }
                            />
                          ))}
                        {outOfSync.has(c.id) && (
                          <span className="sync-badge" title={`Out of sync with the clip it is linked to by ${Math.abs(outOfSync.get(c.id)!).toFixed(2)} seconds (${outOfSync.get(c.id)! > 0 ? 'this one is later' : 'this one is earlier'}). Undo, or drag it back.`}>
                            {outOfSync.get(c.id)! > 0 ? '+' : '−'}
                            {Math.abs(outOfSync.get(c.id)!).toFixed(2)}s
                          </span>
                        )}
                        <span className="clip-name">
                          {off ? 'OFFLINE  ' : ''}
                          {c.off ? '(off)  ' : ''}
                          {c.color && c.kind !== 'adjust' ? '◐ ' : ''}
                          {c.freeze ? '❄ still  ' : c.keys?.speed?.length ? '⤴ speed ramp  ' : c.speed ? `${Math.round(c.speed * 100)}%  ` : ''}
                          {c.reverse && !c.freeze && !c.kind ? (reverseJob(c, m, t.kind === 'audio')?.status === 'ready' ? '◀ backwards  ' : reverseJob(c, m, t.kind === 'audio')?.status === 'failed' ? '◀ not turned round  ' : '◀ turning round…  ') : ''}
                          {c.denoise && t.kind === 'audio' ? '✧ less noise  ' : ''}
                          {c.stabilize && t.kind === 'video' && !c.freeze ? (stableJob(c, m)?.status === 'ready' ? '≈ steadied  ' : stableJob(c, m)?.status === 'failed' ? '≈ not steadied  ' : '≈ steadying…  ') : ''}
                          {t.kind === 'video' && showLight && m?.proxy && proxyJob(m.path)?.status === 'ready' ? '▸ lighter copy  ' : ''}
                          {c.kind === 'text' ? `T  ${c.anim ? `▸${c.anim.preset}  ` : ''}${c.text?.text.split('\n').join(' ') || ''}` : c.kind === 'shape' ? `◼  ${c.shape?.name || 'Shape'}` : c.kind === 'scene' ? `◈  ${c.name || c.scene?.name || '3D shot'}` : c.kind === 'adjust' ? `◐  ${c.name || 'Adjustment layer'}` : `${m?.sequenceId ? '▣  ' : ''}${c.name || m?.name || ''}`}
                        </span>
                      </div>
                    )
                  })}
              </div>
            ))}
            {range && (
              <>
                <div className="range-shade" style={{ left: 0, width: range.start * zoom, height: rowTops.total }} />
                <div className="range-shade" style={{ left: range.end * zoom, right: 0, height: rowTops.total }} />
              </>
            )}
            {cutPreview.map((r, i) => (
              <div key={i} className="cut-shade" style={{ left: r.start * zoom, width: Math.max(2, (r.end - r.start) * zoom), height: rowTops.total }} />
            ))}
            {markers.map((m) => (
              <div
                key={m.id}
                className={`marker-line ${m.end !== undefined ? 'zone' : ''}`}
                style={{ left: m.time * zoom, width: m.end !== undefined ? Math.max(1, (m.end - m.time) * zoom) : undefined, height: rowTops.total, background: m.color || MARKER_COLORS[0] }}
              />
            ))}
            {snapLine !== null && <div className="snap-line" style={{ left: snapLine * zoom, height: rowTops.total }} />}
            {marquee && <div className="marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
            <div className="playhead" style={{ left: time * zoom, height: rowTops.total }} />
          </div>
          </div>
        </div>
      </div>
    </div>
  )
}
