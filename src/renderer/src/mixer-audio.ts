// A track of the mixer as Web Audio nodes: EQ -> compressor -> volume -> pan, built from the same
// numbers the export turns into ffmpeg filters (shared/mixer.ts). The live preview uses it, and so
// does the test that renders a file through it to compare with the export.
import { compNumbers, compOn, eqBands, panGains, trackGain, trackPan } from '../../shared/mixer'
import type { Track } from '../../shared/project'
// (kept as a file of its own: the page's security rules only let it load programs from its own folder)
import workletUrl from './compressor.worklet.js?url&no-inline'

// The compressor runs as a small program on the audio thread; it has to be loaded once per context.
const loading = new WeakMap<BaseAudioContext, Promise<boolean>>()
export function loadCompressor(ctx: BaseAudioContext): Promise<boolean> {
  let p = loading.get(ctx)
  if (!p) {
    p = ctx.audioWorklet ? ctx.audioWorklet.addModule(workletUrl).then(() => true, () => false) : Promise.resolve(false)
    loading.set(ctx, p)
  }
  return p
}

export class TrackChain {
  readonly input: GainNode // the track's clips play into this
  readonly output: GainNode // what goes on to the master
  private filters: BiquadFilterNode[] = []
  private comp: AudioWorkletNode | null = null
  private vol: GainNode
  private sides: [GainNode, GainNode]
  private split: ChannelSplitterNode
  private squeezed = 1 // the gain the compressor last reported (1 = it is not turning anything down)
  private shape = '?' // which stages are wired in right now
  private sent = '' // the compressor settings it was last given

  // canCompress: false while the compressor program has not loaded (or cannot, on this computer)
  constructor(private ctx: BaseAudioContext, private canCompress: () => boolean) {
    const stereo = (n: AudioNode) => {
      // (a one-channel file plays from both speakers, as it does in the export)
      n.channelCount = 2
      n.channelCountMode = 'explicit'
      n.channelInterpretation = 'speakers'
    }
    this.input = ctx.createGain()
    stereo(this.input)
    this.vol = ctx.createGain()
    this.split = ctx.createChannelSplitter(2)
    this.sides = [ctx.createGain(), ctx.createGain()]
    const merge = ctx.createChannelMerger(2)
    this.output = ctx.createGain()
    this.vol.connect(this.split)
    this.split.connect(this.sides[0], 0)
    this.split.connect(this.sides[1], 1)
    this.sides[0].connect(merge, 0, 0)
    this.sides[1].connect(merge, 0, 1)
    merge.connect(this.output)
  }

  // Take the track's settings. heard: false = muted, or another track is on Solo.
  // glide: change the levels over a few milliseconds (no clicks while a slider moves); the test
  // renders with glide off so the very first sample is already right.
  set(track: Track, heard: boolean, glide = true): void {
    const ctx = this.ctx
    const bands = eqBands(track.eq)
    const squeeze = compOn(track.comp) && this.canCompress()
    const shape = `${bands.map((b) => b.type).join('+')}|${squeeze ? 'comp' : ''}`
    if (shape !== this.shape) {
      // the stages changed (a band or the compressor came or went): wire the chain again
      this.input.disconnect()
      for (const f of this.filters) f.disconnect()
      this.comp?.disconnect()
      this.filters = bands.map(() => ctx.createBiquadFilter())
      this.comp = squeeze ? new AudioWorkletNode(ctx, 'vedit-compressor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' }) : null
      this.sent = ''
      this.squeezed = 1
      if (this.comp) this.comp.port.onmessage = (e) => typeof e.data?.gain === 'number' && (this.squeezed = e.data.gain)
      let last: AudioNode = this.input
      for (const f of this.filters) {
        last.connect(f)
        last = f
      }
      if (this.comp) {
        last.connect(this.comp)
        last = this.comp
      }
      last.connect(this.vol)
      this.shape = shape
    }
    const put = (p: AudioParam, v: number) => {
      if (!glide) p.value = v
      else if (Math.abs(p.value - v) > 1e-6) p.setTargetAtTime(v, ctx.currentTime, 0.008)
    }
    bands.forEach((b, i) => {
      const f = this.filters[i]
      if (f.type !== b.type) f.type = b.type
      put(f.frequency, b.f)
      put(f.gain, b.g)
      // (Web Audio wants the Q of a high-pass in decibels, and ignores it for shelves)
      put(f.Q, b.type === 'highpass' ? 20 * Math.log10(b.q) : b.q)
    })
    if (this.comp && track.comp) {
      const numbers = compNumbers(track.comp)
      const key = JSON.stringify(numbers)
      if (key !== this.sent) {
        this.comp.port.postMessage(numbers)
        this.sent = key
      }
    }
    put(this.vol.gain, heard ? trackGain(track) : 0)
    const [l, r] = panGains(trackPan(track))
    put(this.sides[0].gain, l)
    put(this.sides[1].gain, r)
  }

  // how far the compressor is turning the sound down right now, as a gain (1 = not at all)
  squeeze(): number {
    return this.comp ? this.squeezed : 1
  }

  dispose(): void {
    for (const n of [this.input, ...this.filters, this.comp, this.vol, this.split, ...this.sides, this.output]) {
      try {
        n?.disconnect()
      } catch {
        /* already gone */
      }
    }
  }
}
