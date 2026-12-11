import { memo, useEffect, useRef } from 'react'
import type { Key, MediaItem } from '../../../shared/project'
import { valueAt } from '../../../shared/keys'
import { drawFilmstrip, drawWaveform, getVisuals, useVisualsVersion } from '../visuals'

// The picture on a timeline clip: a strip of thumbnails on video tracks, a waveform on audio
// tracks. Only the part that is on screen is drawn (a long clip zoomed in can be far wider than
// any canvas), and it redraws by itself when the timeline scrolls.
export const ClipArt = memo(function ClipArt(props: {
  media: MediaItem
  track: 'video' | 'audio'
  start: number
  clipIn: number
  duration: number
  volume: number
  volumeKeys?: Key[] // the waveform swells and shrinks with them
  zoom: number
  speed: number // source seconds per timeline second (0 = a freeze frame)
  mirror?: number // a clip that plays backwards: how long its file's mirror is (see shared/reverse.ts); 0 = plays forwards
  headerW: number
  scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { media, track, start, clipIn, duration, volume, volumeKeys, zoom, speed, headerW, scroller } = props
  const mirror = props.mirror || 0
  useVisualsVersion()
  const vis = getVisuals(media)
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = media.kind === 'image'

  useEffect(() => {
    const el = scroller.current
    const cv = canvas.current
    if (!el || !cv) return
    let raf = 0
    const draw = () => {
      raf = 0
      const clipW = duration * zoom
      const left = start * zoom
      const MARGIN = 300
      const x0 = Math.max(0, Math.floor(el.scrollLeft - MARGIN - left))
      const x1 = Math.min(clipW, Math.ceil(el.scrollLeft + el.clientWidth - headerW + MARGIN - left))
      const h = cv.parentElement?.clientHeight || 40
      if (!vis || x1 <= x0) {
        if (cv.width) cv.width = 0
        return
      }
      const w = Math.ceil(x1 - x0)
      cv.style.left = `${x0}px`
      cv.width = w
      cv.height = h
      const ctx = cv.getContext('2d')!
      // pixels per second of the SOURCE: a faster clip squeezes more footage into each pixel
      const srcZoom = speed > 0 ? zoom / speed : zoom
      if (track === 'video') drawFilmstrip(ctx, vis, w, h, still ? 0 : clipIn, srcZoom, x0, speed === 0, mirror)
      else drawWaveform(ctx, vis, w, h, clipIn, srcZoom, x0, volumeKeys?.length ? (px) => valueAt(volumeKeys, px / zoom, volume) : volume, mirror)
    }
    const later = () => {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    draw()
    el.addEventListener('scroll', later, { passive: true })
    window.addEventListener('resize', later)
    return () => {
      el.removeEventListener('scroll', later)
      window.removeEventListener('resize', later)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [vis, track, start, clipIn, duration, volume, volumeKeys, zoom, speed, headerW, scroller, still, mirror])

  return <canvas ref={canvas} className={`clip-art ${track}`} width={0} height={0} />
})
