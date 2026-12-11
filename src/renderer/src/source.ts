// The source monitor's player: one media file played by itself, before any of it is on the
// timeline. It is a plain <video> element (it plays sound-only files too); this object is how
// the keyboard and the commands reach it.
class SourcePlayer {
  private el: HTMLVideoElement | null = null
  private back = 0 // timer for playing backwards (the browser cannot do that by itself)
  private rate = 1
  fps = 30

  attach(el: HTMLVideoElement | null): void {
    this.stopBack()
    this.el = el
    this.rate = 1
  }
  get ready(): boolean {
    return !!this.el
  }
  get time(): number {
    return this.el?.currentTime || 0
  }
  get duration(): number {
    const d = this.el?.duration
    return d && isFinite(d) ? d : 0
  }
  get playing(): boolean {
    return (!!this.el && !this.el.paused) || !!this.back
  }
  // what the shuttle is doing: 0 = stopped, 2 = twice as fast forward, -1 = backwards
  get speed(): number {
    return this.back ? -this.rate : this.el && !this.el.paused ? this.rate : 0
  }
  private stopBack(): void {
    if (this.back) window.clearInterval(this.back)
    this.back = 0
  }
  pause(): void {
    this.stopBack()
    this.el?.pause()
  }
  play(rate = 1): void {
    if (!this.el) return
    this.stopBack()
    this.rate = rate
    this.el.playbackRate = rate
    if (this.el.currentTime >= this.duration - 0.02) this.el.currentTime = 0
    this.el.play().catch(() => {})
  }
  toggle(): void {
    if (this.playing) this.pause()
    else this.play(1)
  }
  seek(t: number): void {
    if (!this.el) return
    this.el.currentTime = Math.max(0, Math.min(this.duration || t, t))
  }
  step(frames: number): void {
    this.pause()
    this.seek(Math.round((this.time + frames / this.fps) * this.fps) / this.fps)
  }
  // J / K / L: backwards, stop, forwards; pressing J or L again goes faster (2x, 4x, 8x)
  shuttle(dir: -1 | 0 | 1): void {
    if (!this.el) return
    if (dir === 0) return this.pause()
    if (dir === 1) {
      const next = !this.back && !this.el.paused ? Math.min(8, this.rate * 2) : 1
      return this.play(next)
    }
    const next = this.back ? Math.min(8, this.rate * 2) : 1
    this.el.pause()
    this.stopBack()
    this.rate = next
    const el = this.el
    this.back = window.setInterval(() => {
      const t = el.currentTime - (next * 2) / this.fps
      if (t <= 0) {
        el.currentTime = 0
        this.stopBack()
      } else el.currentTime = t
    }, (2 / this.fps) * 1000)
  }
}

export const sourcePlayer = new SourcePlayer()
