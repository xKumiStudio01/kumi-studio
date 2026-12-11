import { useEffect, useRef, useState } from 'react'
import { dbLabel, fromDb, toDb } from '../../../shared/audio'
import { audibleTracks, COMP_DEFAULT, COMP_PRESETS, compCurveDb, compOn, compPresetOf, EQ_DEFAULT, EQ_PRESETS, eqBands, eqDb, eqOn, eqPresetOf, masterGain, panLabel, soloTracks, TrackComp, TrackEq, trackGain, trackPan } from '../../../shared/mixer'
import type { Project, Track } from '../../../shared/project'
import { setMaster, setTrackMix } from '../actions'
import { engine } from '../engine'
import { commit, getPlayhead, getState, setState, useStore } from '../store'
import { Slider } from './Inspector'

// The Mixer, above the timeline: one strip for each audio track (Mute, Solo, a fader with its
// meter, pan) and one for the master, and next to them the EQ and the compressor of the track you
// clicked. Everything here is heard at once in the preview and comes out the same in the export.
const FLOOR = -60
const yOf = (db: number, h: number) => ((0 - Math.max(FLOOR, Math.min(0, db))) / (0 - FLOOR)) * h
const FADER_MIN = -40
const faderDb = (gain: number) => (gain > 0 ? Math.max(FADER_MIN, Math.min(12, toDb(gain))) : FADER_MIN)
const faderGain = (db: number) => (db <= FADER_MIN + 0.05 ? 0 : Math.round(fromDb(db) * 10000) / 10000)
const hz = (f: number) => (f >= 1000 ? `${Math.round(f / 100) / 10} kHz` : `${Math.round(f)} Hz`)
const signed = (db: number) => `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`

// The number under a fader. Click it to type the volume: "-4.5", "+3", or "off" for silent.
function DbBox({ gain, onSet, what }: { gain: number; onSet: (db: number | null) => void; what: string }) {
  const [text, setText] = useState<string | null>(null)
  const done = (keep: boolean) => {
    const raw = (text ?? '').trim().toLowerCase().replace(',', '.').replace(/\s*db$/, '').replace('−', '-')
    setText(null)
    if (!keep || raw === '') return
    if (/^(off|silent|mute|-inf|-∞|-oo)$/.test(raw)) return onSet(null)
    const v = Number(raw)
    if (isFinite(v)) onSet(Math.max(-100, Math.min(12, v)))
  }
  if (text === null) {
    return (
      <button className="mix-db" title={`${what} Click to type a number: -4.5, +3, or "off" for silent.`} onClick={() => setText(gain > 0 ? (Math.round(toDb(gain) * 10) / 10).toFixed(1) : 'off')}>
        {dbLabel(gain)}
      </button>
    )
  }
  return (
    <input
      className="mix-db typing"
      autoFocus
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => done(true)}
      onKeyDown={(e) => {
        e.stopPropagation() // (the timeline's shortcuts stay out of it while typing)
        if (e.key === 'Enter') done(true)
        else if (e.key === 'Escape') done(false)
      }}
    />
  )
}

export function Mixer() {
  const project = useStore((s) => s.project)
  const picked = useStore((s) => s.mixerTrack)
  const before = useRef<Project | null>(null) // the project when a live change started, for one undo step
  const cans = useRef(new Map<string, HTMLCanvasElement>())
  const shown = useRef(new Map<string, number>())
  const tags = useRef(new Map<string, HTMLElement>()) // the "Comp" tag of each strip: it lights up while that compressor works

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
      setState({ status: String((e as Error).message || e) })
    }
  }

  // the meters: one loop draws them all
  useEffect(() => {
    let raf = 0
    let last = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(0.25, (now - (last || now)) / 1000)
      last = now
      const playing = getPlayhead().playing
      const lv = engine.trackLevels()
      const whole = engine.levels()
      for (const [id, tag] of tags.current) tag.classList.toggle('working', playing && (lv.squeeze[id] || 0) > 0.5)
      for (const [id, cv] of cans.current) {
        const sides = id === 'master' ? [whole.l, whole.r] : [lv.tracks[id] ?? -100]
        const box = cv.getBoundingClientRect()
        const ratio = window.devicePixelRatio || 1
        const W = Math.max(4, Math.round(box.width * ratio))
        const H = Math.max(10, Math.round(box.height * ratio))
        if (cv.width !== W || cv.height !== H) {
          cv.width = W
          cv.height = H
        }
        const c = cv.getContext('2d')!
        c.setTransform(ratio, 0, 0, ratio, 0, 0)
        c.clearRect(0, 0, box.width, box.height)
        const barW = (box.width - (sides.length - 1) * 2) / sides.length
        sides.forEach((raw, i) => {
          const key = `${id}:${i}`
          // up at once, down at a steady pace (so the eye can follow it)
          const v = Math.max(playing ? raw : -100, (shown.current.get(key) ?? -100) - 36 * dt)
          shown.current.set(key, v)
          const x = i * (barW + 2)
          c.fillStyle = '#0b0f15'
          c.fillRect(x, 0, barW, box.height)
          if (v > FLOOR) {
            const g = c.createLinearGradient(0, 0, 0, box.height)
            g.addColorStop(0, '#e5484d')
            g.addColorStop(yOf(-6, 1), '#e8c14a')
            g.addColorStop(yOf(-18, 1), '#4cc38a')
            g.addColorStop(1, '#2d8f63')
            c.fillStyle = g
            const y = yOf(v, box.height)
            c.fillRect(x, y, barW, box.height - y)
          }
        })
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  const audio = project.tracks.filter((t) => t.kind === 'audio')
  const heard = audibleTracks(project.tracks)
  const solo = soloTracks(project.tracks)
  const chosen = audio.find((t) => t.id === picked) || audio[0]
  const meterRef = (id: string) => (el: HTMLCanvasElement | null) => {
    if (el) cans.current.set(id, el)
    else cans.current.delete(id)
  }
  const fader = (value: number, onLive: (db: number) => void, onReset: () => void, title: string) => (
    <input
      type="range"
      className="vfader"
      min={FADER_MIN}
      max={12}
      step={0.1}
      value={value}
      title={title}
      onChange={(e) => {
        begin()
        onLive(Number(e.target.value))
      }}
      onPointerUp={(e) => {
        finish()
        e.currentTarget.blur() // give the keyboard back to the timeline (Space, arrows)
      }}
      onBlur={finish}
      onDoubleClick={onReset}
    />
  )
  const master = masterGain(project.settings)

  return (
    <div className="mixer">
      <div className="curve-head">
        <span className="curve-title">Mixer</span>
        {solo.length > 0 && (
          <span className="mix-solo-note" title="Solo is for listening to one thing on its own. While it is on, the export has only those tracks too.">
            Solo is on for {solo.map((t) => t.name).join(', ')}: the other tracks are silent, in the export too.
            <button onClick={() => tell(() => setTrackMix({ track: 'all', solo: false }))}>Solo off</button>
          </span>
        )}
        <span className="grow" />
        <span className="muted small">Each track: its clips together, then EQ, compressor, volume and pan. Double-click a fader to reset it.</span>
        <button className="curve-close" title="Close the Mixer" onClick={() => setState({ mixer: false })}>
          ✕
        </button>
      </div>
      <div className="mix-body">
        <div className="mix-strips">
          {audio.map((t) => (
            <div key={t.id} className={`mix-strip ${chosen?.id === t.id ? 'chosen' : ''} ${heard.has(t.id) ? '' : 'quiet'}`} data-track={t.name} onMouseDown={() => picked !== t.id && setState({ mixerTrack: t.id })}>
              <div className="mix-name">{t.name}</div>
              <div className="mix-ms">
                <button className={t.muted ? 'chip on' : 'chip'} title="Mute: this track is silent, in the export too" onClick={() => tell(() => setTrackMix({ track: t.id, mute: !t.muted }))}>
                  M
                </button>
                <button className={t.solo ? 'chip solo on' : 'chip solo'} title="Solo: hear only this track (and any other track on Solo). The export follows it too, so switch it off when you are done listening." onClick={() => tell(() => setTrackMix({ track: t.id, solo: !t.solo }))}>
                  S
                </button>
              </div>
              <div className="mix-fader">
                <canvas className="mix-meter" ref={meterRef(t.id)} />
                {fader(
                  faderDb(trackGain(t)),
                  (db) => setTrackMix({ track: t.id, volume: faderGain(db), live: true }),
                  () => tell(() => setTrackMix({ track: t.id, db: 0 })),
                  `Volume of everything on ${t.name}, after its EQ and compressor. 0 dB = unchanged, -6 = half. All the way down is silent. Double-click to reset.`
                )}
              </div>
              <DbBox gain={trackGain(t)} what={`The volume of ${t.name}.`} onSet={(db) => tell(() => setTrackMix({ track: t.id, db }))} />
              <label className="mix-pan" title="Pan: where the track sits between the left and the right speaker. Double-click to put it back in the middle.">
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={Math.round(trackPan(t) * 100)}
                  onChange={(e) => {
                    begin()
                    const v = Number(e.target.value)
                    setTrackMix({ track: t.id, pan: Math.abs(v) < 4 ? 0 : v / 100, live: true }) // (it catches in the middle)
                  }}
                  onPointerUp={(e) => {
                    finish()
                    e.currentTarget.blur()
                  }}
                  onBlur={finish}
                  onDoubleClick={() => tell(() => setTrackMix({ track: t.id, pan: 0 }))}
                />
                <span>{panLabel(trackPan(t))}</span>
              </label>
              <div className="mix-fx">
                <span className={eqOn(t.eq) ? 'tag on' : t.eq ? 'tag off' : 'tag'} title={eqOn(t.eq) ? 'This track has an EQ' : t.eq ? 'This track has an EQ, switched off' : 'No EQ on this track'}>
                  EQ
                </span>
                <span
                  ref={(el) => {
                    if (el) tags.current.set(t.id, el)
                    else tags.current.delete(t.id)
                  }}
                  className={compOn(t.comp) ? 'tag on' : t.comp ? 'tag off' : 'tag'}
                  title={compOn(t.comp) ? 'This track has a compressor. It turns orange while the compressor is turning the sound down.' : t.comp ? 'This track has a compressor, switched off' : 'No compressor on this track'}
                >
                  Comp
                </span>
              </div>
            </div>
          ))}
          <div className="mix-strip master" data-track="Master">
            <div className="mix-name">Master</div>
            <div className="mix-ms muted small">everything</div>
            <div className="mix-fader">
              <canvas className="mix-meter wide" ref={meterRef('master')} />
              {fader(
                faderDb(master),
                (db) => setMaster({ volume: faderGain(db), live: true }),
                () => tell(() => setMaster({ db: 0 })),
                'Master volume: everything together, after all the tracks. 0 dB = unchanged. Double-click to reset.'
              )}
            </div>
            <DbBox gain={master} what="The master volume." onSet={(db) => tell(() => setMaster({ db }))} />
          </div>
        </div>
        {chosen && <TrackTools key={chosen.id} track={chosen} begin={begin} finish={finish} tell={tell} />}
      </div>
    </div>
  )
}

// The EQ and the compressor of one track.
function TrackTools({ track, begin, finish, tell }: { track: Track; begin: () => void; finish: () => void; tell: (work: () => unknown) => void }) {
  const eq: TrackEq = track.eq || {}
  const comp = track.comp
  const live = (patch: Partial<TrackEq>) => {
    begin()
    setTrackMix({ track: track.id, eq: patch, live: true })
  }
  const liveComp = (patch: Partial<TrackComp>) => {
    begin()
    setTrackMix({ track: track.id, comp: patch, live: true })
  }
  const set = (a: Omit<Parameters<typeof setTrackMix>[0], 'track'>) => tell(() => setTrackMix({ track: track.id, ...a }))
  const gain = (label: string, key: 'low' | 'mid' | 'high', hint: string) => (
    <Slider label={label} min={-18} max={18} step={0.5} value={eq[key] || 0} show={signed(eq[key] || 0)} hint={`${hint} Double-click to reset.`} onLive={(v) => live({ [key]: v })} onDone={finish} onReset={() => set({ eq: { [key]: 0 } })} />
  )
  const c = comp || COMP_DEFAULT
  const preview = engine.trackLevels()
  return (
    <div className="mix-tools">
      <div className="mix-tool">
        <div className="mix-tool-head">
          <b>EQ · {track.name}</b>
          <select
            value={eqPresetOf(track.eq) || ''}
            title="Ready-made EQ settings. Each one replaces what is set here. It reads Custom once you change a slider yourself."
            onChange={(e) => e.target.value && set({ eq: e.target.value })}
          >
            <option value="">{track.eq ? 'Custom' : 'Preset…'}</option>
            {EQ_PRESETS.map((p) => (
              <option key={p.name} value={p.name} title={p.what}>
                {p.name}
              </option>
            ))}
          </select>
          {track.eq && (
            <>
              <label className="check" title="Switch the EQ off for a moment to hear the difference. Its settings stay.">
                <input type="checkbox" checked={!eq.off} onChange={(e) => set({ eq: { off: !e.target.checked } })} /> On
              </label>
              <button title="Take the EQ off this track" onClick={() => set({ eq: null })}>
                Take off
              </button>
            </>
          )}
        </div>
        <EqCurve eq={eq} />
        <Slider
          label="Low cut"
          min={0}
          max={500}
          step={5}
          value={eq.lowCut || 0}
          show={eq.lowCut ? hz(eq.lowCut) : 'Off'}
          hint="Takes out everything below this: rumble, wind, bumps on the microphone. 80 Hz is safe for a voice. All the way left is off. Double-click to reset."
          onLive={(v) => live({ lowCut: v < 20 ? 0 : v })}
          onDone={finish}
          onReset={() => set({ eq: { lowCut: 0 } })}
        />
        {gain('Bass', 'low', `The low end, below about ${hz(eq.lowFreq ?? EQ_DEFAULT.lowFreq)}: warmth and weight. Too much sounds boomy.`)}
        {gain('Mid', 'mid', 'A lift or a dip around the "Mid at" frequency. Speech is clearest around 2 to 4 kHz.')}
        <Slider
          label="Mid at"
          min={Math.log10(150)}
          max={Math.log10(9000)}
          step={0.01}
          value={Math.log10(eq.midFreq ?? EQ_DEFAULT.midFreq)}
          show={hz(eq.midFreq ?? EQ_DEFAULT.midFreq)}
          typed={{ from: (v) => Math.round(Math.pow(10, v) / 10) * 10, to: (n) => Math.log10(n < 20 ? n * 1000 : n) }} // typed in Hz ("2.5" is read as kHz)
          hint="Where the Mid slider works. 200 to 400 Hz is boxiness, 2 to 4 kHz is clarity, 4 to 6 kHz is harshness. Double-click to reset."
          onLive={(v) => live({ midFreq: Math.round(Math.pow(10, v) / 10) * 10 })}
          onDone={finish}
          onReset={() => set({ eq: { midFreq: EQ_DEFAULT.midFreq } })}
          disabled={!eq.mid}
        />
        {gain('Treble', 'high', `The top end, above about ${hz(eq.highFreq ?? EQ_DEFAULT.highFreq)}: air and sparkle. Too much sounds hissy.`)}
      </div>
      <div className="mix-tool">
        <div className="mix-tool-head">
          <b>Compressor</b>
          <select value={compPresetOf(comp) || ''} title="Ready-made compressor settings. It reads Custom once you change a slider yourself." onChange={(e) => e.target.value && set({ comp: e.target.value })}>
            <option value="">{comp ? 'Custom' : 'Preset…'}</option>
            {COMP_PRESETS.map((p) => (
              <option key={p.name} value={p.name} title={p.what}>
                {p.name}
              </option>
            ))}
          </select>
          {comp ? (
            <>
              <label className="check" title="Switch the compressor off for a moment to hear the difference. Its settings stay.">
                <input type="checkbox" checked={!comp.off} onChange={(e) => set({ comp: { off: !e.target.checked } })} /> On
              </label>
              <button title="Take the compressor off this track" onClick={() => set({ comp: null })}>
                Take off
              </button>
            </>
          ) : (
            <button title="A compressor turns the loud moments down, so loud and quiet parts come closer together and the whole track can be raised." onClick={() => set({ comp: true })}>
              Add
            </button>
          )}
        </div>
        {!comp ? (
          <p className="muted small">A compressor turns the loudest moments down, so quiet words are easier to hear and nothing jumps out. Pick a preset, or press Add.</p>
        ) : (
          <>
            <Slider label="Threshold" min={-60} max={0} step={0.5} value={c.threshold} show={`${c.threshold.toFixed(1)} dB`} hint="Sound louder than this is turned down. Lower = more of the sound is squeezed. Double-click to reset." onLive={(v) => liveComp({ threshold: v })} onDone={finish} onReset={() => set({ comp: { threshold: COMP_DEFAULT.threshold } })} />
            <Slider label="Ratio" min={1} max={20} step={0.1} value={c.ratio} show={`${c.ratio.toFixed(1)} : 1`} hint="How hard it squeezes: at 4 : 1, what goes over the threshold comes out four times smaller. 2 to 4 is usual for a voice. Double-click to reset." onLive={(v) => liveComp({ ratio: v })} onDone={finish} onReset={() => set({ comp: { ratio: COMP_DEFAULT.ratio } })} />
            <Slider label="Attack" min={1} max={200} step={1} value={c.attack} show={`${Math.round(c.attack)} ms`} hint="How fast it reacts to a loud moment. Short catches everything, longer lets the first hit through. Double-click to reset." onLive={(v) => liveComp({ attack: v })} onDone={finish} onReset={() => set({ comp: { attack: COMP_DEFAULT.attack } })} />
            <Slider label="Release" min={10} max={2000} step={10} value={c.release} show={`${Math.round(c.release)} ms`} hint="How fast it lets go again afterwards. Double-click to reset." onLive={(v) => liveComp({ release: v })} onDone={finish} onReset={() => set({ comp: { release: COMP_DEFAULT.release } })} />
            <Slider label="Make-up" min={0} max={24} step={0.5} value={c.makeup} show={signed(c.makeup)} hint="Volume added afterwards, to bring the squeezed sound back up. Double-click to reset." onLive={(v) => liveComp({ makeup: v })} onDone={finish} onReset={() => set({ comp: { makeup: COMP_DEFAULT.makeup } })} />
            <p className="muted small">
              The loudest moments (0 dB) come down by {Math.abs(compCurveDb(c, 0)).toFixed(1)} dB, a normal voice (-18 dB) by {Math.abs(compCurveDb(c, -18)).toFixed(1)} dB{c.makeup ? `; then everything is raised ${c.makeup.toFixed(1)} dB` : ''}.
            </p>
            {preview.live && !preview.compressor ? <p className="warn small">This computer could not start the compressor for the preview: you will hear it in the export only.</p> : <Squeeze track={track} />}
          </>
        )}
      </div>
    </div>
  )
}

// What the EQ does to each pitch, from the lowest (left) to the highest (right).
function EqCurve({ eq }: { eq: TrackEq }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = JSON.stringify(eq)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const box = cv.getBoundingClientRect()
    const ratio = window.devicePixelRatio || 1
    cv.width = Math.max(10, Math.round(box.width * ratio))
    cv.height = Math.max(10, Math.round(box.height * ratio))
    const c = cv.getContext('2d')!
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    const w = box.width
    const h = box.height
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#0b0f15'
    c.fillRect(0, 0, w, h)
    const lo = Math.log10(20)
    const hi = Math.log10(20000)
    const xOf = (f: number) => ((Math.log10(f) - lo) / (hi - lo)) * w
    const yDb = (db: number) => h / 2 - (Math.max(-20, Math.min(20, db)) / 20) * (h / 2 - 3)
    c.font = '9px Consolas, monospace'
    c.textBaseline = 'bottom'
    for (const f of [100, 1000, 10000]) {
      c.fillStyle = '#2a3547'
      c.fillRect(Math.round(xOf(f)), 0, 1, h)
      c.fillStyle = '#7d8ca2'
      c.fillText(f >= 1000 ? `${f / 1000}k` : String(f), xOf(f) + 3, h - 1)
    }
    c.fillStyle = '#364256'
    c.fillRect(0, Math.round(h / 2), w, 1)
    const bands = eqBands({ ...eq, off: false })
    c.beginPath()
    for (let x = 0; x <= w; x += 2) {
      const f = Math.pow(10, lo + (x / w) * (hi - lo))
      const y = yDb(eqDb(bands, f))
      if (x === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.strokeStyle = eq.off ? '#66758a' : '#85b7eb'
    c.lineWidth = 2
    c.stroke()
  }, [key])
  return <canvas className="eq-curve" ref={ref} title="What the EQ does: left is the lowest pitch, right is the highest. Above the middle line is louder, below is quieter." />
}

// Is the compressor doing anything? A bar that grows while it turns the sound down, and a line
// that says so in words (a compressor on sound that never reaches its threshold does nothing).
function Squeeze({ track }: { track: Track }) {
  const bar = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLSpanElement>(null)
  const st = useRef({ show: 0, top: 0, topAt: 0, said: '' })
  const off = !!track.comp?.off
  useEffect(() => {
    let raf = 0
    let last = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(0.25, (now - (last || now)) / 1000)
      last = now
      const s = st.current
      const playing = getPlayhead().playing
      const lv = engine.trackLevels()
      const raw = playing && !off ? lv.squeeze[track.id] || 0 : 0
      s.show = Math.max(raw, s.show - 30 * dt)
      if (raw >= s.top || now - s.topAt > 2500) {
        s.top = raw
        s.topAt = now
      }
      if (bar.current) bar.current.style.width = `${Math.min(100, (s.show / 24) * 100)}%`
      const level = lv.tracks[track.id] ?? -100
      const say = off
        ? 'Switched off.'
        : !playing
          ? 'Play the video: this bar shows when the compressor is working.'
          : s.top > 0.5
            ? `Working: it is turning the loud moments down by up to ${s.top.toFixed(1)} dB.`
            : level < -90
              ? 'No sound on this track right now.'
              : 'Not working right now: the sound is not reaching the threshold. Lower Threshold until this bar moves.'
      if (words.current && say !== s.said) {
        words.current.textContent = say
        s.said = say
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [track.id, off])
  return (
    <div className="squeeze" title="How far the compressor is turning the sound down right now. If the bar never moves, the sound never gets louder than the threshold, and the compressor changes nothing.">
      <div className="squeeze-bar">
        <div ref={bar} />
      </div>
      <span ref={words} className="small" />
    </div>
  )
}

export const hasMix = (t: Track): boolean => trackGain(t) !== 1 || trackPan(t) !== 0 || !!t.eq || !!t.comp
