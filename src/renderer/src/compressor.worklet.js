/*
 * This file is a port to JavaScript of the compressor in FFmpeg's
 * libavfilter/af_sidechaincompress.c (release 6.1), which carries these notices:
 *
 *   Copyright (C) 2001-2010 Krzysztof Foltman, Markus Schmidt, Thor Harald Johansen and others
 *   Copyright (c) 2015 Paul B Mahol
 *
 * FFmpeg's file is free software under the GNU Lesser General Public License, version 2.1 or
 * (at your option) any later version. As section 3 of that licence allows, this port is
 * distributed under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option) any later version,
 * like the rest of the editor (see LICENSE).
 *
 * It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even
 * the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details: <https://www.gnu.org/licenses/>.
 *
 * Keep this notice when the file is changed or copied.
 */
// The preview's compressor. It does, sample for sample, what ffmpeg's "acompressor" does in the
// export (downward, RMS detection, the two channels averaged, a soft knee), so a compressed track
// sounds the same before and after exporting. tests/mixer-test compares the two.
// It runs on the audio thread: plain JavaScript, no imports.
/* global AudioWorkletProcessor, registerProcessor, sampleRate */
function hermite(x, x0, x1, p0, p1, m0, m1) {
  const width = x1 - x0
  const t = (x - x0) / width
  m0 *= width
  m1 *= width
  const t2 = t * t
  const t3 = t2 * t
  const ct2 = -3 * p0 - 2 * m0 + 3 * p1 - m1
  const ct3 = 2 * p0 + m0 - 2 * p1 + m1
  return ct3 * t3 + ct2 * t2 + m0 * t + p0
}

class VeditCompressor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.level = 0 // the smoothed level the gain follows (ffmpeg's lin_slope)
    this.lowest = 1 // the lowest gain it applied since it last reported (for the meter in the Mixer)
    this.blocks = 0
    this.told = 1
    this.set({ threshold: 0.125, ratio: 2, attack: 20, release: 250, makeup: 1, knee: 2.82843 })
    this.port.onmessage = (e) => this.set(e.data)
  }
  set(p) {
    this.ratio = p.ratio
    this.makeup = p.makeup
    this.knee = p.knee
    this.thres = Math.log(p.threshold)
    const kneeStart = p.threshold / Math.sqrt(p.knee)
    const kneeStop = p.threshold * Math.sqrt(p.knee)
    this.adjKneeStart = kneeStart * kneeStart
    this.kneeStart = Math.log(kneeStart)
    this.kneeStop = Math.log(kneeStop)
    this.compKneeStop = (this.kneeStop - this.thres) / p.ratio + this.thres
    this.attackCoeff = Math.min(1, 1 / ((p.attack * sampleRate) / 4000))
    this.releaseCoeff = Math.min(1, 1 / ((p.release * sampleRate) / 4000))
  }
  gainFor(level) {
    const slope = Math.log(level) * 0.5 // (the level is squared: RMS)
    let gain = (slope - this.thres) / this.ratio + this.thres
    if (this.knee > 1 && slope < this.kneeStop) gain = hermite(slope, this.kneeStart, this.kneeStop, this.kneeStart, this.compKneeStop, 1, 1 / this.ratio)
    return Math.exp(gain - slope)
  }
  process(inputs, outputs) {
    const out = outputs[0]
    const left = inputs[0][0]
    const right = inputs[0][1] || left
    const n = out[0].length
    let gain = 1
    for (let i = 0; i < n; i++) {
      const l = left ? left[i] : 0
      const r = right ? right[i] : 0
      let a = (Math.abs(l) + Math.abs(r)) / 2
      a *= a
      this.level += (a - this.level) * (a > this.level ? this.attackCoeff : this.releaseCoeff)
      gain = this.level > 0 && this.level > this.adjKneeStart ? this.gainFor(this.level) : 1
      const g = gain * this.makeup
      out[0][i] = l * g
      if (out[1]) out[1][i] = r * g
      if (gain < this.lowest) this.lowest = gain
    }
    // about 45 times a second it says how far it turned the sound down (only when that changed)
    if (++this.blocks >= 8) {
      if (Math.abs(this.lowest - this.told) > 0.002) {
        this.port.postMessage({ gain: this.lowest })
        this.told = this.lowest
      }
      this.blocks = 0
      this.lowest = 1
    }
    return true
  }
}
registerProcessor('vedit-compressor', VeditCompressor)
