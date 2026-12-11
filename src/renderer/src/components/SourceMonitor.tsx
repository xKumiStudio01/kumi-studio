import { useEffect, useMemo, useRef, useState } from 'react'
import { proxyJob } from '../proxy'
import { insertFromSource, openSource, setSourceMarks } from '../actions'
import { mediaUrl } from '../engine'
import { sourcePlayer } from '../source'
import { setState, useStore } from '../store'
import { hintFor } from '../keymap'
import { formatTC } from '../time'

// The source monitor: one media file by itself, before any of it is on the timeline. Play it,
// mark the part you want with In and Out, then Insert or Overwrite it at the playhead (or drag
// the picture onto the timeline). It opens when you double-click a file in Media.
export function SourceMonitor() {
  const mediaId = useStore((s) => s.source)
  const media = useStore((s) => s.project.media.find((m) => m.id === s.source))
  const offline = useStore((s) => !!s.source && s.offline.includes(s.source))
  const active = useStore((s) => s.activeMonitor === 'source')
  const targets = useStore((s) => s.targets)
  const tracks = useStore((s) => s.project.tracks)
  const seqFps = useStore((s) => s.project.settings.fps)
  const userKeys = useStore((s) => s.keys)
  const k = (id: string) => (hintFor(id, userKeys) ? ` (${hintFor(id, userKeys)})` : '')
  const video = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [length, setLength] = useState(0)
  const [speed, setSpeed] = useState(0)
  const still = media?.kind === 'image'
  const fps = media?.fps || seqFps
  // A heavy file shows its lighter copy here too, when that is ready. It is decided once, when the
  // file is opened here, so the player does not start over in the middle of marking a piece.
  const useLight = useStore((s) => s.useProxies)
  const shown = useMemo(() => {
    if (!media) return ''
    const job = media.proxy && useLight ? proxyJob(media.path) : undefined
    return job?.status === 'ready' && job.path ? `${mediaUrl(job.path)}&v=${job.stamp || 0}` : mediaUrl(media.path)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media?.id, media?.path, media?.proxy, useLight])

  useEffect(() => {
    if (still) return
    const el = video.current
    sourcePlayer.attach(el)
    sourcePlayer.fps = fps
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      setT(sourcePlayer.time)
      setPlaying(sourcePlayer.playing)
      setSpeed(sourcePlayer.speed)
      if (sourcePlayer.duration) setLength(sourcePlayer.duration)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      sourcePlayer.attach(null)
    }
  }, [mediaId, still, fps])

  if (!media) return null
  const dur = still ? 5 : length || media.duration || 0
  const markIn = media.markIn ?? null
  const markOut = media.markOut ?? null
  const from = markIn ?? 0
  const to = markOut ?? dur
  const focus = () => setState({ activeMonitor: 'source' })
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }
  const scrub = (e: React.MouseEvent) => {
    focus()
    if (still || !dur) return
    sourcePlayer.pause()
    const at = (x: number) => {
      const r = bar.current!.getBoundingClientRect()
      sourcePlayer.seek(Math.max(0, Math.min(1, (x - r.left) / r.width)) * dur)
    }
    at(e.clientX)
    const mm = (ev: MouseEvent) => at(ev.clientX)
    const mu = () => {
      window.removeEventListener('mousemove', mm)
      window.removeEventListener('mouseup', mu)
    }
    window.addEventListener('mousemove', mm)
    window.addEventListener('mouseup', mu)
  }
  // dragging the picture (or one of the two small handles) onto the timeline puts the marked part there
  const dragStart = (part: 'both' | 'video' | 'audio') => (e: React.DragEvent) => {
    e.dataTransfer.setData('application/x-vedit-source', JSON.stringify({ mediaId: media.id, in: from, out: to, part }))
    e.dataTransfer.effectAllowed = 'copy'
  }
  const pct = (x: number) => `${dur ? Math.max(0, Math.min(100, (x / dur) * 100)) : 0}%`
  const trackName = (id: string) => tracks.find((x) => x.id === id)?.name || id

  return (
    <div className={`panel viewer source ${active ? 'active' : ''}`} onMouseDown={focus}>
      <div className="panel-head">
        <span className="src-title" title={media.path}>
          Source · {media.name}
        </span>
        <button className="chip" title="Close the source monitor" onClick={() => openSource(null)}>
          ✕
        </button>
      </div>
      <div className="viewer-stage" draggable={!offline} onDragStart={dragStart('both')} title="Drag onto the timeline to put the marked part there">
        {offline ? (
          <div className="empty">This file is offline. Relink it first.</div>
        ) : still ? (
          <img src={mediaUrl(media.path)} alt="" draggable={false} />
        ) : (
          <>
            <video ref={video} src={shown} preload="auto" playsInline onClick={() => sourcePlayer.toggle()} />
            {!media.hasVideo && <div className="src-sound">♪ sound only</div>}
          </>
        )}
      </div>
      {!still && (
        <div className="src-bar" ref={bar} onMouseDown={scrub} title="Click or drag to move through the file">
          <div className="src-range" style={{ left: pct(from), width: `calc(${pct(to)} - ${pct(from)})` }} />
          <div className="src-head" style={{ left: pct(t) }} />
        </div>
      )}
      <div className="transport">
        <span className="tc">{formatTC(t, fps)}</span>
        <div className="transport-buttons">
          {!still && (
            <>
              <button className={markIn !== null ? 'on' : ''} data-key={hintFor('markIn', userKeys) || undefined} title={`Mark In here${k('markIn')}. The part you take starts here.`} onClick={() => tell(() => setSourceMarks({ in: sourcePlayer.time }))}>
                {'{ In'}
              </button>
              <button className={markOut !== null ? 'on' : ''} data-key={hintFor('markOut', userKeys) || undefined} title={`Mark Out here${k('markOut')}. The part you take ends here.`} onClick={() => tell(() => setSourceMarks({ out: sourcePlayer.time + 1 / fps }))}>
                {'Out }'}
              </button>
              <button title="Clear In and Out (the whole file is used)" disabled={markIn === null && markOut === null} onClick={() => tell(() => setSourceMarks({ in: null, out: null }))}>
                ✕
              </button>
              <span className="gap" />
              <button title={`One frame back${k('stepBack')}`} onClick={() => sourcePlayer.step(-1)}>
                ◀|
              </button>
              <button className="play" title={`Play / pause${k('play')}. Backwards, stop, forwards:${k('shuttleBack')}${k('shuttleStop')}${k('shuttleForward')}.`} onClick={() => sourcePlayer.toggle()}>
                {playing ? (Math.abs(speed) > 1 || speed < 0 ? `${speed < 0 ? '◀' : '▶'} ${Math.abs(speed)}×` : '❚❚') : '▶'}
              </button>
              <button title={`One frame forward${k('stepForward')}`} onClick={() => sourcePlayer.step(1)}>
                |▶
              </button>
              <span className="gap" />
            </>
          )}
          <button className="primary" data-key={hintFor('insert', userKeys) || undefined} title={`Insert at the playhead${k('insert')}: everything after it moves later. Goes to ${trackName(targets.video)} and ${trackName(targets.audio)}.`} disabled={offline} onClick={() => tell(() => insertFromSource({ mode: 'insert' }))}>
            Insert
          </button>
          <button data-key={hintFor('overwrite', userKeys) || undefined} title={`Overwrite at the playhead${k('overwrite')}: replaces what is there. Goes to ${trackName(targets.video)} and ${trackName(targets.audio)}.`} disabled={offline} onClick={() => tell(() => insertFromSource({ mode: 'overwrite' }))}>
            Overwrite
          </button>
        </div>
        <span className="tc">
          {media.hasVideo && media.hasAudio && !offline && (
            <>
              <span className="src-part" draggable onDragStart={dragStart('video')} title="Drag onto the timeline: the picture only">
                ▣
              </span>
              <span className="src-part" draggable onDragStart={dragStart('audio')} title="Drag onto the timeline: the sound only">
                ♪
              </span>{' '}
            </>
          )}
          <span title="Length of the marked part">{formatTC(Math.max(0, to - from), fps)}</span>
        </span>
      </div>
    </div>
  )
}
