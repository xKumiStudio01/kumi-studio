// Playback + preview compositor. Draws the timeline at the playhead onto a canvas:
// video tracks bottom (V1) to top, each clip fit inside the frame (same rule as export).
import { shotFrame } from './scene3d'
import { monitorClip, recordingTick } from './camera-recording'
import { Clip, clipEnd, isDrawn, Project, projectDuration, sourceAt, speedAt, Track } from '../../shared/project'
import { audibleTracks, masterGain, trackGain } from '../../shared/mixer'
import { channelMatrix, ClipChannels, MONO_GAIN } from '../../shared/audio'
import { loadCompressor, TrackChain } from './mixer-audio'
import { cleanedCopy, cleanLost } from './clean'
import { proxyCopy, proxyLost } from './proxy'
import { drawShape } from './shapes'
import { drawTransition } from './transitions'
import { colorFilter, processed } from './fx'
import { lutPass } from './lut'
import { stableCopy, stableLost } from './stable'
import { reverseAsk, reversedCopy, reverseJob, reverseLost } from './reverse'
import { limitsEffects } from '../../shared/mask'
import { activeLuts } from '../../shared/project'
import { masked, maskPicture, changedInside } from './mask'
import { blendOf } from '../../shared/blend'
import { MAX_NEST, withOpenSequence } from '../../shared/sequences'
import { getPlayhead, getState, setPlayhead } from './store'
import { drawCaption, drawTextClip } from './text'
import { findPreset, motionFrame } from './motion-text'
import { activeWord, captionCues, Cue, cueAt } from '../../shared/captions'
import { Blend, clipBlends, fadeFactor, placement } from '../../shared/motion'
import { hasMaskKeys, maskAt, propAt, shapeAt, textAt, transformAt } from '../../shared/keys'

type El = HTMLVideoElement | HTMLAudioElement | HTMLImageElement

export const mediaUrl = (path: string) => `media://file/?p=${encodeURIComponent(path)}`

// The sound of the preview. Every audio clip plays through a gain of its own (so it can be louder
// than 100%, as it will be in the export) into the bus of its track: the track's EQ, compressor,
// volume and pan (mixer-audio.ts). The buses meet in one master that feeds the speakers and the
// level meters. A sequence used as a clip has buses of its own for its tracks; they meet in a gain
// that stands for that clip and plays into the bus of the track the clip is on.
// If the computer's audio cannot start, clips fall back to their plain volume: no boost above
// 100%, no EQ or compressor in the preview and no meters, but everything else works.
interface Bus {
  chain: TrackChain
  meter: AnalyserNode
  track: Track | null
  heard: boolean
  parent: string
  seen: number
}
class Sound {
  private ctx: AudioContext | null = null
  private failed = false
  private master: GainNode | null = null
  private meters: AnalyserNode[] = []
  private buf = new Float32Array(2048)
  private nodes = new Map<HTMLMediaElement, { src: MediaElementAudioSourceNode; gain: GainNode; bus: string; route: string; extra: AudioNode[] }>()
  private buses = new Map<string, Bus>()
  private nests = new Map<string, { gain: GainNode; parent: string; seen: number }>()
  private pass = 0
  private compressor = false // its program has loaded

  private start(): AudioContext | null {
    if (this.ctx || this.failed) return this.ctx
    try {
      const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
      const master = ctx.createGain()
      // one-channel files play from both speakers, as they do in the export
      master.channelCount = 2
      master.channelCountMode = 'explicit'
      master.channelInterpretation = 'speakers'
      master.connect(ctx.destination)
      const split = ctx.createChannelSplitter(2)
      master.connect(split)
      this.meters = [0, 1].map((ch) => {
        const a = ctx.createAnalyser()
        a.fftSize = 2048
        a.smoothingTimeConstant = 0
        split.connect(a, ch)
        return a
      })
      this.ctx = ctx
      this.master = master
      loadCompressor(ctx).then((ok) => {
        this.compressor = ok
        for (const b of this.buses.values()) b.track = null // (give every bus its settings again, now with the compressor)
      })
    } catch {
      this.failed = true
    }
    return this.ctx
  }

  // true when the meters show real sound
  get live(): boolean {
    return !!this.ctx && !this.failed
  }
  // false = this computer could not load the compressor: it is heard in the export only
  get canCompress(): boolean {
    return this.compressor
  }

  // ---- the mixer: called on every pass over the timeline ----
  begin(master: number): void {
    this.pass++
    const ctx = this.start()
    if (ctx && this.master && Math.abs(this.master.gain.value - master) > 1e-4) this.master.gain.setTargetAtTime(master, ctx.currentTime, 0.008)
  }
  private target(parent: string): AudioNode | null {
    return parent ? this.nests.get(parent)?.gain || null : this.master
  }
  // The bus of a track. parent: '' = the master, or the key of the nested clip it belongs to.
  bus(key: string, track: Track, heard: boolean, parent = ''): void {
    const ctx = this.start()
    if (!ctx) return
    let b = this.buses.get(key)
    if (!b) {
      const chain = new TrackChain(ctx, () => this.compressor)
      const meter = ctx.createAnalyser()
      meter.fftSize = 1024
      meter.smoothingTimeConstant = 0
      chain.output.connect(meter)
      b = { chain, meter, track: null, heard: true, parent: '?', seen: 0 }
      this.buses.set(key, b)
    }
    b.seen = this.pass
    if (b.parent !== parent) {
      const to = this.target(parent)
      if (to) {
        try {
          b.chain.output.disconnect()
        } catch {
          /* was not connected yet */
        }
        b.chain.output.connect(b.meter)
        b.chain.output.connect(to)
        b.parent = parent
      }
    }
    if (b.track !== track || b.heard !== heard) {
      b.chain.set(track, heard)
      b.track = track
      b.heard = heard
    }
  }
  // A sequence used as a clip: everything inside it plays through this gain (the clip's own
  // volume and fades, and that sequence's master) into the bus of the track the clip is on.
  nest(key: string, gain: number, parentBus: string): void {
    const ctx = this.start()
    if (!ctx) return
    let n = this.nests.get(key)
    if (!n) {
      n = { gain: ctx.createGain(), parent: '?', seen: 0 }
      n.gain.gain.value = gain
      this.nests.set(key, n)
    }
    n.seen = this.pass
    if (n.parent !== parentBus) {
      const to = this.buses.get(parentBus)?.chain.input
      if (to) {
        n.gain.disconnect()
        n.gain.connect(to)
        n.parent = parentBus
      }
    }
    if (Math.abs(n.gain.gain.value - gain) > 1e-4) n.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.008)
  }
  // the end of a pass: buses of tracks that are gone (or of a nested clip far from the playhead) are let go
  end(): void {
    for (const [key, b] of this.buses) {
      if (this.pass - b.seen < 300) continue
      b.chain.dispose()
      b.meter.disconnect()
      this.buses.delete(key)
    }
    for (const [key, n] of this.nests) {
      if (this.pass - n.seen < 300) continue
      n.gain.disconnect()
      this.nests.delete(key)
    }
  }

  // The way from a clip's player to its gain: straight, or through the four gains that say which
  // side of the recording plays from which speaker (shared/audio.ts channelMatrix).
  private wire(ctx: AudioContext, node: { src: MediaElementAudioSourceNode; gain: GainNode; route: string; extra: AudioNode[] }, route: string): void {
    try {
      node.src.disconnect()
      for (const n of node.extra) n.disconnect()
    } catch {
      /* nothing was connected yet */
    }
    node.extra = []
    node.route = route
    if (!route) {
      node.src.connect(node.gain)
      return
    }
    const both = ctx.createGain() // (a one-channel file first becomes two equal sides)
    both.channelCount = 2
    both.channelCountMode = 'explicit'
    both.channelInterpretation = 'speakers'
    const split = ctx.createChannelSplitter(2)
    const merge = ctx.createChannelMerger(2)
    node.src.connect(both)
    both.connect(split)
    node.extra.push(both, split, merge)
    channelMatrix(route as ClipChannels).forEach((v, i) => {
      if (!v) return
      const g = ctx.createGain()
      g.gain.value = v
      split.connect(g, i % 2) // from the left (0) or the right (1) side of the recording
      g.connect(merge, 0, i < 2 ? 0 : 1) // to the left or the right speaker
      node.extra.push(g)
    })
    merge.connect(node.gain)
  }

  // gain: the clip's own loudness, into the bus of its track. plain: the whole product down to the
  // speakers, used only when this computer's audio could not start. route: the clip's `channels`.
  setGain(el: HTMLMediaElement, gain: number, bus: string, plain: number, route = ''): void {
    const ctx = this.start()
    let node = this.nodes.get(el)
    const to = this.buses.get(bus)?.chain.input
    if (ctx && to && !node) {
      try {
        const src = ctx.createMediaElementSource(el)
        const g = ctx.createGain()
        g.gain.value = gain
        g.connect(to)
        node = { src, gain: g, bus, route: '?', extra: [] }
        this.wire(ctx, node, route)
        this.nodes.set(el, node)
      } catch {
        node = undefined
      }
    }
    if (!node || !ctx) {
      el.volume = Math.max(0, Math.min(1, plain))
      return
    }
    if (node.route !== route) this.wire(ctx, node, route)
    if (node.bus !== bus && to) {
      // the clip moved to another track
      node.gain.disconnect()
      node.gain.connect(to)
      node.bus = bus
    }
    if (el.volume !== 1) el.volume = 1
    // a very short glide, so a volume change never clicks
    if (Math.abs(node.gain.gain.value - gain) > 1e-4) node.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.008)
  }

  release(el: HTMLMediaElement): void {
    const node = this.nodes.get(el)
    if (!node) return
    try {
      node.src.disconnect()
      for (const n of node.extra) n.disconnect()
      node.gain.disconnect()
    } catch {
      /* already gone */
    }
    this.nodes.delete(el)
  }

  resume(): void {
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {})
  }

  private peakOf(a: AnalyserNode): number {
    const buf = a.fftSize === this.buf.length ? this.buf : this.buf.subarray(0, a.fftSize)
    a.getFloatTimeDomainData(buf)
    let peak = 0
    for (let k = 0; k < buf.length; k++) {
      const v = Math.abs(buf[k])
      if (v > peak) peak = v
    }
    return peak
  }
  // the highest sample of the last moment on the left and the right (1 = full scale)
  peaks(): [number, number] {
    const out: [number, number] = [0, 0]
    this.meters.forEach((a, i) => (out[i] = this.peakOf(a)))
    return out
  }
  // the same for each track of the open sequence (after its volume and pan)
  trackPeaks(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [key, b] of this.buses) if (!key.includes('/')) out[key] = this.peakOf(b.meter)
    return out
  }
  // how far each track's compressor is turning the sound down right now (1 = not at all)
  trackSqueeze(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [key, b] of this.buses) if (!key.includes('/')) out[key] = b.chain.squeeze()
    return out
  }
}

class Engine {
  private sound = new Sound()
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  // shift: a player that shows a steadied copy of a STRETCH of its file: the moment of the file its first frame is
  // (so the player's own time is the file's time less this)
  // back: the copy is a BACKWARDS copy (a clip that plays in reverse); its shift is a moment of the file's mirror
  private els = new Map<string, { el: El; src: string; light?: boolean; shift?: number; back?: boolean }>()
  private t0 = 0
  private base = 0
  private rate = 1 // playing speed: 2 = twice as fast, -1 = backwards (J / K / L)
  private raf = 0
  private cueProject: Project | null = null
  private cues: Cue[] = []
  private blendProject: Project | null = null
  private blendMap = new Map<string, Blend>()

  // cross dissolves of the project (worked out once per change)
  private blendCache = new WeakMap<Project, Map<string, Blend>>() // (sequences inside the open one have their own)
  private blends(project: Project): Map<string, Blend> {
    if (this.blendProject === project) return this.blendMap
    let b = this.blendCache.get(project)
    if (!b) this.blendCache.set(project, (b = clipBlends(project)))
    if (!project.sequence || !this.blendProject || this.blendProject.sequence?.id === project.sequence.id) {
      this.blendProject = project
      this.blendMap = b
    }
    return b
  }
  // A sequence used as a clip: the project as it is with THAT sequence open (so it can be drawn
  // and played like the open one), or null for an ordinary clip.
  private nestCache = new WeakMap<Project, Map<string, Project>>()
  private nestOf(project: Project, c: Clip): Project | null {
    const m = project.media.find((x) => x.id === c.mediaId)
    if (!m?.sequenceId) return null
    let views = this.nestCache.get(project)
    if (!views) this.nestCache.set(project, (views = new Map()))
    let v = views.get(m.sequenceId)
    if (!v) {
      v = withOpenSequence(project, m.sequenceId)
      if (v === project) return null
      views.set(m.sequenceId, v)
    }
    return v
  }
  private cueCache = new WeakMap<Project, Cue[]>()
  private cuesOf(project: Project): Cue[] {
    let c = this.cueCache.get(project)
    if (!c) this.cueCache.set(project, (c = captionCues(project)))
    return c
  }
  private nests: HTMLCanvasElement[] = [] // the picture of a sequence inside another, one canvas per depth
  private asked = new WeakMap<HTMLMediaElement, number>() // when each player was last sent to another spot
  private lastSpot = NaN // where the playhead was on the last pass
  private movedAt = 0 // when it last moved
  private resting = false // it has been still for a moment (stopped, not being dragged)
  private lagging = false // a clip on screen is still waiting to be sent to the playhead's spot
  private stale = false // the picture drawn last had a clip whose frame had not arrived yet
  // The last picture each video clip showed while stopped, kept small. While the next frame is
  // still being fetched (scrubbing), this is shown instead of a hole.
  private held = new Map<string, { cv: HTMLCanvasElement; at: number; when: number }>()
  // How each picture player is kept with the playhead WHILE PLAYING (see sync).
  // cost: how long its last jump took, in seconds. sent: when it was last sent somewhere while
  // playing (0 = that jump has arrived and was measured). wait: it is ahead of the playhead and
  // stands still until the playhead is there. lead: how far ahead it was last sent.
  // the moment of each picture player's frame that was last drawn, and the players whose newest frame is still to be drawn (see sync, stopped)
  private shown = new WeakMap<HTMLMediaElement, number>()
  private owed = new WeakSet<HTMLMediaElement>()
  private chase = new WeakMap<HTMLMediaElement, { cost: number; sent: number; wait: boolean; lead: number }>()
  private hold(key: string, v: HTMLVideoElement, every = 0): void {
    if (v.seeking) return
    let h = this.held.get(key)
    if (h && Math.abs(h.at - v.currentTime) < 1e-4) return // the same frame as last time
    const now = performance.now()
    if (h && every && now - h.when < every) return
    const k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight))
    const w = Math.max(2, Math.round(v.videoWidth * k))
    const hh = Math.max(2, Math.round(v.videoHeight * k))
    if (!h) this.held.set(key, (h = { cv: document.createElement('canvas'), at: -1, when: 0 }))
    h.when = now
    if (h.cv.width !== w || h.cv.height !== hh) {
      h.cv.width = w
      h.cv.height = hh
    }
    h.cv.getContext('2d')!.drawImage(v, 0, 0, w, hh)
    h.at = v.currentTime
  }

  attach(canvas: HTMLCanvasElement | null): void {
    this.canvas = canvas
    this.ctx = canvas?.getContext('2d') || null
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  play(): void {
    const { project } = getState()
    const end = projectDuration(project)
    let t = getPlayhead().time
    if (end <= 0) return
    if (t >= end - 1e-3) t = 0
    this.base = t
    this.t0 = performance.now()
    this.rate = 1
    this.sound.resume()
    setPlayhead({ time: t, playing: true })
  }

  // J / K / L: backwards, stop, forwards. Pressing J or L again goes faster (2x, 4x, 8x).
  // Backwards shows the picture only (a browser cannot play sound in reverse).
  shuttle(dir: -1 | 0 | 1): void {
    if (dir === 0) return this.pause()
    const { playing, time } = getPlayhead()
    const end = projectDuration(getState().project)
    if (end <= 0) return
    const same = playing && Math.sign(this.rate) === dir
    this.rate = same ? dir * Math.min(8, Math.abs(this.rate) * 2) : dir
    this.base = dir > 0 && time >= end - 1e-3 ? 0 : time
    this.t0 = performance.now()
    if (this.rate < 0) for (const { el } of this.els.values()) if (!(el instanceof HTMLImageElement)) el.pause()
    this.sound.resume()
    setPlayhead({ time: this.base, playing: true })
  }
  // how fast it is playing right now (0 = stopped)
  get speed(): number {
    return getPlayhead().playing ? this.rate : 0
  }

  // What the level meters show: the peaks of the sound playing right now, in dB below full scale
  // (0 = the ceiling; above 0 it will distort). live: false = this computer's audio did not start.
  levels(): { l: number; r: number; live: boolean } {
    const [l, r] = this.sound.peaks()
    const db = (v: number) => (v > 0.00001 ? 20 * Math.log10(v) : -100)
    return { l: db(l), r: db(r), live: this.sound.live }
  }
  // The same for each audio track of the open sequence, after its volume and pan (for the mixer).
  // compressor: false = this computer could not load the preview's compressor.
  // squeeze: how many dB each track's compressor is turning the sound down right now (0 = not at all).
  trackLevels(): { tracks: Record<string, number>; squeeze: Record<string, number>; live: boolean; compressor: boolean } {
    const peaks = this.sound.trackPeaks()
    const gains = this.sound.trackSqueeze()
    const tracks: Record<string, number> = {}
    const squeeze: Record<string, number> = {}
    for (const id of Object.keys(peaks)) {
      tracks[id] = peaks[id] > 0.00001 ? 20 * Math.log10(peaks[id]) : -100
      squeeze[id] = gains[id] > 0 && gains[id] < 1 ? -20 * Math.log10(gains[id]) : 0
    }
    return { tracks, squeeze, live: this.sound.live, compressor: this.sound.canCompress }
  }

  // How many channels each file's sound has, asked once per file. Until the answer is in, a file
  // counts as two-channel.
  private channelCount = new Map<string, number>()
  private monoGain(project: Project, c: Clip): number {
    const m = project.media.find((x) => x.id === c.mediaId)
    if (!m || m.sequenceId || !m.hasAudio) return 1
    const have = this.channelCount.get(m.path)
    if (have === undefined) {
      this.channelCount.set(m.path, 2)
      window.api.audioChannels(m.path).then((n) => n > 0 && this.channelCount.set(m.path, n)).catch(() => {})
      return 1
    }
    return have === 1 ? MONO_GAIN : 1
  }

  pause(): void {
    setPlayhead({ playing: false })
    for (const { el } of this.els.values()) if (!(el instanceof HTMLImageElement)) el.pause()
  }

  toggle(): void {
    if (getPlayhead().playing) this.pause()
    else this.play()
  }

  seek(t: number): void {
    const { project } = getState()
    const end = projectDuration(project)
    const fps = project.settings.fps
    t = Math.round(Math.max(0, Math.min(t, Math.max(end, 0))) * fps) / fps // land on a whole frame
    this.base = t
    this.t0 = performance.now()
    setPlayhead({ time: t })
  }

  // Resolves once the frame at the playhead is actually on the canvas (after a seek the
  // video elements need a moment). Used before taking a picture for the AI.
  settle(timeoutMs = 2500): Promise<void> {
    const started = performance.now()
    return new Promise((resolve) => {
      let frames = 0
      let done = false
      const finish = () => {
        if (done) return
        done = true
        resolve()
      }
      const check = () => {
        // (lagging: a player has not even been sent to the playhead's spot yet; see sync)
        // (stale: the last picture drawn used a stand-in for a frame that had not arrived)
        const busy = this.lagging || this.stale || [...this.els.values()].some(({ el }) => el instanceof HTMLVideoElement && (el.seeking || el.readyState < 2))
        if ((!busy && frames >= 3) || performance.now() - started > timeoutMs) return void requestAnimationFrame(finish)
        frames++
        requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
      window.setTimeout(finish, timeoutMs + 500) // the window may be hidden, where animation frames stop
    })
  }

  // For looking into playback problems: where every player is right now.
  // light: this player shows the lighter copy of a heavy file, not the original. width: the picture it has.
  // time: the moment of the FILE the player is at. steady: it shows a steadied (stabilized) copy.
  // back: it plays a backwards copy (a clip in reverse); time is then a moment of the file's MIRROR (see shared/reverse.ts).
  players(): { key: string; time: number; seeking: boolean; ready: number; paused: boolean; light: boolean; steady: boolean; back: boolean; width: number }[] {
    return [...this.els.entries()].filter(([, e]) => !(e.el instanceof HTMLImageElement)).map(([key, e]) => {
      const el = e.el as HTMLMediaElement
      return { key, time: Math.round((el.currentTime + (e.shift || 0)) * 1e4) / 1e4, seeking: el.seeking, ready: el.readyState, paused: el.paused, light: !!e.light, steady: e.shift !== undefined && !e.back, back: !!e.back, width: el instanceof HTMLVideoElement ? el.videoWidth : 0 }
    })
  }

  // A copy of the current program frame, scaled so its long edge is at most `max`.
  frameCanvas(max = 1280): HTMLCanvasElement | null {
    const cv = this.canvas
    if (!cv || !cv.width) return null
    const k = Math.min(1, max / Math.max(cv.width, cv.height))
    const out = document.createElement('canvas')
    out.width = Math.max(2, Math.round(cv.width * k))
    out.height = Math.max(2, Math.round(cv.height * k))
    out.getContext('2d')!.drawImage(cv, 0, 0, out.width, out.height)
    return out
  }

  frameDataUrl(max = 1280): string | null {
    return this.frameCanvas(max)?.toDataURL('image/jpeg', 0.85) ?? null
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick)
    const { project, offline } = getState()
    let { time, playing } = getPlayhead()
    if (playing) {
      time = this.base + ((performance.now() - this.t0) / 1000) * this.rate
      const end = projectDuration(project)
      if (time >= end) {
        time = end
        setPlayhead({ time })
        this.pause()
      } else if (time <= 0 && this.rate < 0) {
        time = 0
        setPlayhead({ time })
        this.pause()
      } else setPlayhead({ time })
    }
    recordingTick(time)
    // backwards is shown by stepping the picture, so the players themselves stay paused
    this.sync(project, time, getPlayhead().playing && this.rate > 0, new Set(offline))
    this.draw(project, time, new Set(offline))
  }

  private element(c: Clip, project: Project, key = c.id): El | null {
    const m = project.media.find((x) => x.id === c.mediaId)
    if (!m || m.sequenceId) return null
    const track = project.tracks.find((t) => t.id === c.trackId)
    // (a clip that plays backwards shows the backwards copy of the stretch it uses, picture or sound. Its file cannot
    // be played backwards as it is, so until that copy is made there is nothing to show and nothing to hear.)
    const turned = !!reverseAsk(c, m, track?.kind === 'audio')
    const back = turned ? reversedCopy(c, m, track?.kind === 'audio') : null
    if (turned && !back) return null
    // (a sound clip with noise reduction plays the cleaned copy of its file, once that is made)
    const copy = (!back && track?.kind === 'audio' && c.denoise && cleanedCopy(m.path, c.denoise)) || null
    // (the number on the end makes a copy that was made again a new address: the player remembers that the old one failed)
    // (a heavy video file shows its lighter copy, once that is made and unless the originals are asked for)
    // (a stabilized clip shows the steadied copy of the stretch it uses, once that is made)
    const steady = !back && track?.kind !== 'audio' && c.stabilize && !c.freeze ? stableCopy(c, m) : null
    const light = !back && !steady && track?.kind !== 'audio' && m.kind === 'video' && m.proxy && getState().useProxies ? proxyCopy(m.path) : null
    const src = back ? `${mediaUrl(back.path)}&v=${back.stamp}` : copy ? `${mediaUrl(copy.path)}&v=${copy.stamp}` : steady ? `${mediaUrl(steady.path)}&v=${steady.stamp}` : light ? `${mediaUrl(light.path)}&v=${light.stamp}` : mediaUrl(m.path)
    let entry = this.els.get(key)
    if (entry && entry.src !== src) {
      this.dispose(key)
      entry = undefined
    }
    if (!entry) {
      let el: El
      if (m.kind === 'image') el = new Image()
      else if (track?.kind === 'audio') el = new Audio()
      else {
        const v = document.createElement('video')
        v.muted = true // the clip's sound plays from its linked audio clip
        v.playsInline = true
        el = v
      }
      el.crossOrigin = 'anonymous'
      if (!(el instanceof HTMLImageElement)) el.preload = 'auto'
      // (a cleaned copy that will not play has gone from the cache: the recorded sound plays while it is made again)
      if (copy) el.addEventListener('error', () => cleanLost(copy.path), { once: true })
      if (light) el.addEventListener('error', () => proxyLost(light.path), { once: true })
      if (steady) el.addEventListener('error', () => stableLost(steady.path), { once: true })
      if (back) el.addEventListener('error', () => reverseLost(back.path), { once: true })
      el.src = src
      entry = { el, src, light: !!light, ...(steady ? { shift: steady.start } : back ? { shift: back.start, back: true } : {}) }
      this.els.set(key, entry)
    }
    return entry.el
  }

  private dispose(id: string): void {
    const e = this.els.get(id)
    if (!e) return
    if (!(e.el instanceof HTMLImageElement)) {
      this.sound.release(e.el)
      e.el.pause()
      e.el.removeAttribute('src')
      e.el.load()
    }
    this.els.delete(id)
    this.held.delete(id)
  }

  // n: set when this is a sequence INSIDE the open one (or deeper). prefix names its players apart,
  // gain and rate come from the clip that holds it, only = the kind of track that clip is on (its
  // picture clip runs the pictures, its sound clip the sounds), shown = that clip is on right now.
  private sync(
    project: Project,
    t: number,
    playing: boolean,
    offline: Set<string>,
    n: { live: Set<string>; prefix: string; plain: number; rate: number; only: 'video' | 'audio'; shown: boolean; depth: number } | null = null
  ): void {
    const live = n ? n.live : new Set<string>()
    if (!n) {
      this.lagging = false
      // has the playhead been still for a moment? (see the sound players below)
      const now = performance.now()
      if (t !== this.lastSpot) {
        this.lastSpot = t
        this.movedAt = now
      }
      this.resting = now - this.movedAt > 180
    }
    const tracks = new Map(project.tracks.map((tr) => [tr.id, tr]))
    const heard = audibleTracks(project.tracks)
    if (!n) {
      // the mixer: every audio track of the open sequence has its bus, kept up to date with its settings
      this.sound.begin(masterGain(project.settings))
      for (const tr of project.tracks) if (tr.kind === 'audio') this.sound.bus(tr.id, tr, heard.has(tr.id))
    }
    const blends = this.blends(project)
    for (const c of project.clips) {
      if (isDrawn(c) || offline.has(c.mediaId) || c.off) continue
      // during a cross dissolve a clip plays a little before its start and after its end
      const b = blends.get(c.id)
      const from = c.start - (b?.lead || 0)
      const end = clipEnd(c) + (b?.tail || 0)
      if (t < from - 3 || t > end + 1) continue
      const tr = tracks.get(c.trackId)
      if (n && tr?.kind !== n.only) continue
      // the clip's own loudness; its track's part (mute, Solo, volume) is done by the track's bus
      // (a one-channel file plays from both speakers a little lower, the way the export does it)
      const loud = Math.max(0, Math.min(4, propAt(c, 'volume', t))) * fadeFactor(c, b, t, true) * (tr?.kind === 'audio' ? this.monoGain(project, c) : 1)
      const busKey = (n ? n.prefix : '') + c.trackId
      const plain = (n ? n.plain : masterGain(project.settings)) * loud * (tr && heard.has(tr.id) ? trackGain(tr) : 0)
      const depth = n ? n.depth : 0
      const inner = depth < MAX_NEST ? this.nestOf(project, c) : null
      if (inner) {
        // a sequence as a clip: its own clips are played at the moment of it that is showing
        const sound = tr?.kind === 'audio'
        const prefix = `${n ? n.prefix : ''}${c.id}/`
        if (sound) {
          // its tracks get buses of their own, which meet in a gain that plays into this clip's track
          this.sound.nest(prefix, loud * masterGain(inner.settings), busKey)
          const on = audibleTracks(inner.tracks)
          for (const it of inner.tracks) if (it.kind === 'audio') this.sound.bus(prefix + it.id, it, on.has(it.id), prefix)
        }
        this.sync(inner, sourceAt(c, t), playing && !c.freeze, offline, {
          live,
          prefix,
          plain: sound ? plain * masterGain(inner.settings) : 0,
          rate: (n ? n.rate : 1) * speedAt(c, t - c.start),
          only: sound ? 'audio' : 'video',
          shown: t >= from && t < end && (n ? n.shown : true),
          depth: depth + 1
        })
        continue
      }
      const key = (n ? n.prefix : '') + c.id
      const el = this.element(c, project, key)
      if (!el) {
        // (a clip that plays backwards whose copy is still being made: a picture taken now would be without it)
        if (c.reverse && t >= from && t < end && (n ? n.shown : true) && reverseJob(c, project.media.find((x) => x.id === c.mediaId), tr?.kind === 'audio')?.status === 'working') this.lagging = true
        continue
      }
      live.add(key)
      if (el instanceof HTMLImageElement) continue
      if (el instanceof HTMLAudioElement && !(el instanceof HTMLVideoElement)) this.sound.setGain(el, loud, busKey, plain, c.channels || '')
      const active = t >= from && t < end && (n ? n.shown : true)
      // (where in the player that moment of the file is: a steadied copy starts part-way into the file)
      const shift = this.els.get(key)?.shift || 0
      const target = Math.max(0, sourceAt(c, t) - shift)
      // (the speed at this very moment: it may change along the clip)
      const rate = speedAt(c, t - c.start) * (n ? n.rate : 1) * (playing ? this.rate : 1)
      if (c.freeze) {
        // a freeze frame: park on its one picture
        if (!el.paused) el.pause()
        if (Math.abs(el.currentTime - c.in) > 0.5 / project.settings.fps) el.currentTime = c.in
        continue
      }
      // (while playing, a picture player that is a little behind runs faster for a moment: `speed` below)
      let speed = rate
      const setSpeed = () => {
        const want = Math.max(0.0625, Math.min(16, speed))
        if (el.playbackRate !== want) el.playbackRate = want
      }
      if (active && playing) {
        // PLAYING. The playhead runs by the clock; each player must stay with it.
        // What this must never do is send a player to a new spot while its last jump is still on
        // its way: a jump is decoded from the last key picture before it, and footage from AI
        // generators and phones often has ONE key picture for a whole clip, so a jump deep into a
        // clip takes longer than the quarter second that used to count as "too far behind". The
        // player arrived behind, was sent again, arrived behind again, and the picture stayed
        // black for as long as the clip lasted (playback-test).
        const now = performance.now()
        const picture = el instanceof HTMLVideoElement
        const st = this.chase.get(el) || { cost: 0.12, sent: 0, wait: false, lead: 0 }
        this.chase.set(el, st)
        const per = Math.max(0.0625, Math.abs(rate)) // seconds of the file per second of the clock
        const send = () => {
          // ahead of the playhead by as long as the last jump took, so that it ARRIVES where the
          // playhead then is (a little early: it waits there)
          st.lead = picture ? Math.min(3, Math.max(0.05, st.cost * 1.15 + 0.04)) : 0
          el.currentTime = target + st.lead * per
          st.sent = now
          st.wait = picture
          this.asked.set(el, now)
        }
        if (el.seeking) {
          if (!st.sent) st.sent = this.asked.get(el) || now // (a jump that was asked for while stopped)
          if (now - st.sent > 6000) send() // (a request that hangs is given up on after a while)
        } else {
          if (st.sent) {
            st.cost = Math.min(6, (now - st.sent) / 1000) // how long that jump took: the next one aims that far ahead
            st.sent = 0
          }
          const behind = (target - el.currentTime) / per // on the clock; negative = ahead
          if (!picture) {
            if (Math.abs(behind) > 0.25) send()
          } else if (behind > 2.5 || behind < -Math.max(0.6, st.lead + 0.5)) send()
          else {
            if (behind < -0.1) st.wait = true
            if (st.wait && behind > -0.02) st.wait = false
            // a little behind: catch up by running faster, which decodes only the frames in
            // between (a jump would decode everything from the key picture again, unseen)
            if (!st.wait && behind > 0.08) speed = rate * Math.min(4, 1 + Math.round(behind * 12) / 4)
          }
        }
        setSpeed()
        if (st.wait && !el.seeking) {
          if (!el.paused) el.pause()
        } else if (el.paused) el.play().catch(() => {})
        continue
      }
      setSpeed()
      const st = this.chase.get(el)
      if (st) {
        st.wait = false
        st.sent = 0
      }
      if (active) {
        if (!playing) {
          if (!el.paused) el.pause()
          // A sound player is not heard while stopped, so it does not follow the playhead around:
          // it is put in its place once the playhead rests (and Play starts it from there). Sending
          // it to every spot the playhead passed held the PICTURE back badly while scrubbing: the
          // sound reads the original file, which may be huge and on a network drive, and each of
          // those requests got in the way of the picture's. (Measured on 3K footage on a network
          // drive: under 3 fresh pictures a second with it, over 30 without.)
          if (el instanceof HTMLAudioElement && !(el instanceof HTMLVideoElement)) {
            if (this.resting && Math.abs(el.currentTime - target) > 0.5 / project.settings.fps && !el.seeking) el.currentTime = target
            continue
          }
          // Scrubbing: the playhead moves faster than a frame can be fetched. Asking for a new spot
          // while the last one is still being fetched throws that work away, and nothing ever shows.
          // So one request is left to finish (the picture shows it), then the newest spot is asked for.
          if (Math.abs(el.currentTime - target) > 0.5 / project.settings.fps) {
            if (active) this.lagging = true // the picture on screen is not the playhead's frame yet
            const now = performance.now()
            const since = this.asked.get(el) || 0
            // THE PICTURE THAT JUST ARRIVED IS DRAWN FIRST. This runs before the drawing in each pass: asking
            // for the next spot the moment the last request is done put the player back into "on its
            // way" before its picture was ever drawn or kept, so during a quick drag the screen showed
            // one or two pictures in a second and a half however fast they arrived (playback-test
            // counts what is drawn). So a picture that has not been drawn yet gets this one pass.
            if (!el.seeking && this.shown.get(el) !== el.currentTime && !this.owed.has(el)) {
              this.owed.add(el)
              continue
            }
            this.owed.delete(el)
            if (!el.seeking || now - since > 4000) { // (a request that hangs is given up on after a while)
              // (a hair past the frame's own start: a time that lands exactly on the line between two
              // frames is read by the browser as the earlier one on about every third frame, which
              // showed the frame BEFORE the playhead's. Half a millisecond in is safely inside it.)
              el.currentTime = target + 0.0005
              this.asked.set(el, now)
            }
          }
        }
      } else {
        if (!el.paused) el.pause()
        // pre-roll the next clip so the cut is clean
        const first = Math.max(0, c.in - shift - (b?.lead || 0) * rate)
        if (t < from && Math.abs(el.currentTime - first) > 0.05 && !(el.seeking && performance.now() - (this.asked.get(el) || 0) < 4000)) {
          el.currentTime = first
          this.asked.set(el, performance.now())
        }
      }
    }
    if (!n) {
      for (const id of [...this.els.keys()]) if (!live.has(id)) this.dispose(id)
      this.sound.end()
    }
  }

  // spare see-through sheets the size of the frame, for transitions
  // (one set per depth: a sequence inside another is drawn while the outer one is half way through its own)
  private spare: HTMLCanvasElement[][] = []
  private sheets(W: number, H: number, depth = 0): HTMLCanvasElement[] {
    const set = (this.spare[depth] ||= [])
    while (set.length < 8) set.push(document.createElement('canvas'))
    for (const s of set) {
      if (s.width !== W || s.height !== H) {
        s.width = W
        s.height = H
      }
    }
    return set
  }

  private draw(project: Project, t: number, offline: Set<string>): void {
    this.stale = false
    if (this.canvas && this.ctx) this.paint(this.canvas, this.ctx, project, t, offline, '', 0)
  }
  // One sequence's picture at time t, onto a canvas. prefix and depth are set when it is a
  // sequence inside another (its players are named with the prefix).
  private paint(cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, project: Project, t: number, offline: Set<string>, prefix: string, depth: number): void {
    const { width: W, height: H } = project.settings
    if (cv.width !== W || cv.height !== H) {
      cv.width = W
      cv.height = H
    }
    // A sequence inside another starts from nothing, so the outer one shows through wherever it
    // has no picture. The open sequence itself is shown on black.
    if (depth > 0) ctx.clearRect(0, 0, W, H)
    else {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
    }
    const blends = this.blends(project)
    for (const tr of project.tracks) {
      if (tr.kind !== 'video' || tr.hidden) continue
      // normally one clip; two while one dissolves into the next (the earlier one underneath)
      const here = project.clips
        .filter((x) => {
          if (x.trackId !== tr.id || x.off) return false
          const b = blends.get(x.id)
          return t >= x.start - (b?.lead || 0) && t < clipEnd(x) + (b?.tail || 0)
        })
        .sort((a, b) => a.start - b.start)
      // a transition other than a plain dissolve: each clip is drawn on a sheet of its own, then the two are joined
      if (here.length === 2) {
        const [A, B] = here
        const bb = blends.get(B.id)
        if (bb?.inKind && bb.inWith === A.id && bb.inLen && t >= bb.inFrom! && t < bb.inFrom! + bb.inLen) {
          const sheets = this.sheets(W, H, depth)
          for (const [sheet, c] of [
            [sheets[0], A],
            [sheets[1], B]
          ] as [HTMLCanvasElement, Clip][]) {
            const sc = sheet.getContext('2d')!
            sc.clearRect(0, 0, W, H)
            this.drawClip(sc, W, H, project, c, t, blends.get(c.id), offline, prefix, depth)
          }
          drawTransition(ctx, W, H, sheets[0], sheets[1], bb.inKind, (t - bb.inFrom!) / bb.inLen, [sheets[2], sheets[3], sheets[4]])
          continue
        }
      }
      for (const c of here) {
        const b = blends.get(c.id)
        // a blend mode: the clip is drawn on a sheet of its own, and the sheet is mixed with the picture so far
        // (not for a clip joined to its neighbour by a wipe, push, circle or zoom: those are laid as one)
        const mode = c.kind === 'adjust' || b?.inKind || b?.outWith ? null : blendOf(c)
        if (c.kind === 'adjust') this.drawAdjust(ctx, cv, W, H, c, t, b, depth)
        else if (mode) {
          const sheet = this.sheets(W, H, depth)[6]
          const sc = sheet.getContext('2d')!
          sc.clearRect(0, 0, W, H)
          this.drawClip(sc, W, H, project, c, t, b, offline, prefix, depth)
          ctx.globalCompositeOperation = mode.canvas as GlobalCompositeOperation
          ctx.drawImage(sheet, 0, 0)
          ctx.globalCompositeOperation = 'source-over'
        } else this.drawClip(ctx, W, H, project, c, t, b, offline, prefix, depth)
      }
    }
    // captions sit above every track
    if (project.captions?.on) {
      this.cueProject = project
      this.cues = this.cuesOf(project)
      const cue = cueAt(this.cues, t)
      if (cue) drawCaption(ctx, W, H, project.captions.style, cue, activeWord(cue, t))
    }
  }

  // An adjustment layer: the picture as it stands (the tracks under it) is copied, put through the
  // layer's colour and effects, and laid back over itself as strongly as the layer says.
  private drawAdjust(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, W: number, H: number, c: Clip, t: number, blend: Blend | undefined, depth = 0): void {
    const alpha = fadeFactor(c, blend, t, false) * Math.max(0, Math.min(1, c.adjust?.amount ?? 1))
    const filter = colorFilter(c.color)
    const looks = activeLuts(c.color) // LUT files: after sharpen / blur, before the colour controls
    if (alpha <= 0 || (!filter && !c.fx && !looks.length)) return
    const copy = this.sheets(W, H, depth)[5]
    const cc = copy.getContext('2d')!
    cc.clearRect(0, 0, W, H)
    cc.drawImage(cv, 0, 0)
    let src = processed(copy, 0, 0, W, H, c.fx, H, 10 + depth) || copy
    for (const l of looks) src = lutPass(src, 0, 0, W, H, l.name, l.amount, 10 + depth) || src
    const mask = maskAt(c, t) // (where the mask is at this moment, if it moves)
    ctx.save()
    ctx.globalAlpha = alpha
    if (mask) {
      // only part of the frame is changed: the changed copy is cut to the mask first
      const sheet = this.sheets(W, H, depth)[7]
      const sc = sheet.getContext('2d')!
      sc.clearRect(0, 0, W, H)
      if (filter) sc.filter = filter
      sc.drawImage(src, 0, 0, W, H)
      sc.filter = 'none'
      sc.globalCompositeOperation = 'destination-in'
      sc.drawImage(maskPicture(mask, W, H, hasMaskKeys(c)), 0, 0, W, H)
      sc.globalCompositeOperation = 'source-over'
      ctx.drawImage(sheet, 0, 0)
    } else {
      if (filter) ctx.filter = filter
      ctx.drawImage(src, 0, 0, W, H)
    }
    ctx.restore()
  }

  private drawClip(ctx: CanvasRenderingContext2D, W: number, H: number, project: Project, c: Clip, t: number, blend: Blend | undefined, offline: Set<string>, prefix = '', depth = 0): void {
    {
      // keyframes: where the clip is, how big and how solid at this very moment
      const place = isDrawn(c) ? null : transformAt(c, t)
      const alpha = fadeFactor(c, blend, t, false) * (place ? place.opacity : 1)
      if (alpha <= 0) return
      const mask = maskAt(c, t) // (where the mask is at this moment, if it moves)
      if (c.kind === 'shape' || c.kind === 'text' || c.kind === 'scene') {
        // with a mask (measured on the whole frame), a title or shape is drawn on a sheet of its own and cut to it
        const sheet = mask ? this.sheets(W, H, depth)[7] : null
        const to = sheet ? sheet.getContext('2d')! : ctx
        if (sheet) to.clearRect(0, 0, W, H)
        to.globalAlpha = alpha
        if (c.kind === 'scene') {
          // a 3D shot: drawn by three.js as it is at this moment, and laid on the picture like any other
          if (c.scene) to.drawImage(shotFrame(W, H, monitorClip(c), t, project.settings.fps), 0, 0, W, H)
        } else if (c.kind === 'shape') {
          if (c.shape) drawShape(to, W, H, c.keys ? shapeAt(c, t) : c.shape)
        } else if (c.text) {
          // an animated title is drawn on a see-through sheet of its own, then laid on the picture (as the export does)
          const text = c.keys ? textAt(c, t) : c.text
          if (c.anim && findPreset(c.anim.preset)) to.drawImage(motionFrame(W, H, text, c.anim, t - c.start, c.duration), 0, 0)
          else drawTextClip(to, W, H, text)
        }
        to.globalAlpha = 1
        if (sheet && mask) {
          to.globalCompositeOperation = 'destination-in'
          to.drawImage(maskPicture(mask, W, H, hasMaskKeys(c)), 0, 0, W, H)
          to.globalCompositeOperation = 'source-over'
          ctx.drawImage(sheet, 0, 0)
        }
        return
      }
      if (offline.has(c.mediaId)) {
        ctx.fillStyle = '#5a1418'
        ctx.fillRect(0, 0, W, H)
        ctx.fillStyle = '#fff'
        ctx.font = `${Math.round(H / 14)}px system-ui`
        ctx.textAlign = 'center'
        ctx.fillText('MEDIA OFFLINE', W / 2, H / 2)
        return
      }
      let el: CanvasImageSource
      let sw = 0
      let sh = 0
      const nest = depth < MAX_NEST ? this.nestOf(project, c) : null
      if (nest) {
        // a sequence inside this one: its picture at that moment, drawn on a canvas of its own,
        // which then is this clip's picture (so it can be sized, coloured, masked like any other)
        const inner = (this.nests[depth] ||= document.createElement('canvas'))
        this.paint(inner, inner.getContext('2d')!, nest, sourceAt(c, t), offline, `${prefix}${c.id}/`, depth + 1)
        el = inner
        sw = inner.width
        sh = inner.height
      } else {
        const got = this.els.get(prefix + c.id)?.el
        if (!got) return
        if (got instanceof HTMLImageElement) {
          if (!got.complete) return
          sw = got.naturalWidth
          sh = got.naturalHeight
          el = got
        } else if (got instanceof HTMLVideoElement) {
          const key = prefix + c.id
          if (got.readyState < 2) {
            // its frame is not there yet: the last one it showed stands in (nothing, if it never showed one)
            this.stale = true
            const h = this.held.get(key)
            if (!h) return
            // (while playing, only a picture from nearby in the file, or one that showed a moment ago (the playhead
            // was just put somewhere else): one from an earlier visit to this clip would be a wrong flash at a cut)
            if (getPlayhead().playing && Math.abs(h.at + (this.els.get(key)?.shift || 0) - sourceAt(c, t)) > 3 * Math.max(1, speedAt(c, t - c.start)) && performance.now() - h.when > 5000) return
            el = h.cv
            sw = h.cv.width
            sh = h.cv.height
          } else {
            sw = got.videoWidth
            sh = got.videoHeight
            el = got
            if (!got.seeking) this.shown.set(got, got.currentTime)
            // (while stopped: every picture. While playing: four a second, so that a player that falls
            // behind or is sent somewhere else leaves its last picture standing instead of a black frame)
            if (sw && sh) this.hold(key, got, getPlayhead().playing ? 250 : 0)
          }
        } else return
      }
      if (!sw || !sh) return
      const p = placement(W, H, sw, sh, place)
      let filter = colorFilter(c.color)
      const whole = { sx: p.sx, sy: p.sy, sw: p.sw, sh: p.sh } // the used part of the picture, before anything is done to it
      // sharpen / blur: done on the clip's own picture (the part that is used), before it is sized
      const soft = c.fx ? processed(el, p.sx, p.sy, p.sw, p.sh, c.fx, sh, depth * 2 + (ctx === this.ctx ? 0 : 1)) : null
      let from: CanvasImageSource = soft || el
      if (soft) {
        p.sx = 0
        p.sy = 0
        p.sw = soft.width
        p.sh = soft.height
      }
      // LUT files: the used part of the picture goes through each table in turn (after sharpen / blur, before the colour controls)
      for (const l of activeLuts(c.color)) {
        const look = lutPass(from, p.sx, p.sy, p.sw, p.sh, l.name, l.amount, depth * 2 + (ctx === this.ctx ? 0 : 1))
        if (!look) continue
        from = look
        p.sx = 0
        p.sy = 0
        p.sw = look.width
        p.sh = look.height
      }
      // (a mask that limits the effects and finds none to limit does nothing)
      const limits = !!mask && limitsEffects(mask)
      if (mask && !(limits && from === el && !filter)) {
        // a mask: the picture is cut to it at its own shape (no bigger than it will be shown), before it is placed
        const k = Math.min(1, Math.max(0.05, Math.abs(p.dw) / p.sw))
        const slot = depth * 2 + (ctx === this.ctx ? 0 : 1)
        let cut = masked(from, p.sx, p.sy, p.sw, p.sh, mask, p.sw * k, p.sh * k, slot, hasMaskKeys(c))
        if (limits) {
          // ... or, when the mask limits the EFFECTS: the whole picture untouched, with the changed
          // copy (sharpen / blur, LUTs, colour) laid over it inside the mask only
          cut = changedInside(el, whole.sx, whole.sy, whole.sw, whole.sh, cut, filter, slot)
          filter = ''
        }
        from = cut
        p.sx = 0
        p.sy = 0
        p.sw = cut.width
        p.sh = cut.height
      }
      if (filter) ctx.filter = filter
      ctx.globalAlpha = alpha
      const turn = place?.rotation || 0
      if (turn || place?.flipH || place?.flipV) {
        // turned or mirrored around the picture's own centre (the same centre the export uses)
        const cx = (place?.x ?? 0.5) * W
        const cy = (place?.y ?? 0.5) * H
        ctx.save()
        ctx.translate(cx, cy)
        if (turn) ctx.rotate((turn * Math.PI) / 180)
        ctx.scale(place?.flipH ? -1 : 1, place?.flipV ? -1 : 1)
        ctx.drawImage(from, p.sx, p.sy, p.sw, p.sh, p.dx - cx, p.dy - cy, p.dw, p.dh)
        ctx.restore()
      } else ctx.drawImage(from, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh)
      ctx.globalAlpha = 1
      if (filter) ctx.filter = 'none'
    }
  }
}

export const engine = new Engine()
