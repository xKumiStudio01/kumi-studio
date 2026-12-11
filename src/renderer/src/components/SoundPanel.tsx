import { useEffect, useRef, useState } from 'react'
import type { DenoiseLevel } from '../../../shared/audio'
import { DENOISE_CHOICES } from '../../../shared/audio'
import { CHANNEL_CHOICES, dbLabel, DEFAULT_DUCK, DuckSettings, fromDb, LOUDNESS_TARGETS, oneSided, toDb, withDuck } from '../../../shared/audio'
import { propAt } from '../../../shared/keys'
import { clipSpeed, Project } from '../../../shared/project'
import { clearKeyframes, duck, matchLoudness, measureMix, setChannels, setDenoise, setKeyframe } from '../actions'
import { cleanJob } from '../clean'
import { fileIn } from '../../../shared/reverse'
import { withFades } from '../ops'
import { commit, getState, setLive, usePlayhead, useStore } from '../store'
import { KeyButtons, KeysBlock, Slider } from './Inspector'
import { SectionHead } from './Section'

// Everything about sound, on the right-hand side (next to "Working with AI"): the volume of the
// selected clip, how loud it is, ducking music under talking, and the loudness of the whole mix.
// The fades of a clip stay in the Clip tab, because a fade works on its picture and sound together.
export function SoundPanel() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const { time } = usePlayhead()
  const before = useRef<Project | null>(null) // the project when a live change started, for one undo step
  const [loud, setLoud] = useState<{ key: string; lufs: number | null; peak: number | null; sides?: [number | null, number | null] } | null>(null)
  const [target, setTarget] = useState(-14)
  const [msg, setMsg] = useState('')
  const [mix, setMix] = useState('')

  const begin = () => {
    if (!before.current) before.current = getState().project
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }

  const audioTracks = new Set(project.tracks.filter((t) => t.kind === 'audio').map((t) => t.id))
  const sounds = project.clips.filter((c) => selection.includes(c.id) && audioTracks.has(c.trackId) && !c.freeze)
  const soundIds = new Set(sounds.map((c) => c.id))
  const sound = sounds[0]
  const media = sound ? project.media.find((m) => m.id === sound.mediaId) : undefined
  // (a clip that plays backwards is measured over the stretch of the file it uses: as loud backwards as forwards)
  const loudKey = sound && media ? `${media.path}|${fileIn(sound, media).toFixed(3)}|${(sound.duration * (clipSpeed(sound) || 1)).toFixed(3)}|${sound.channels || ''}` : ''
  useEffect(() => {
    if (!loudKey) return
    let stale = false
    const [file, start, dur, sides] = loudKey.split('|')
    // a moment after the last change (a trim changes it many times a second)
    const timer = window.setTimeout(() => {
      window.api
        .measureFile(file, Number(start), Number(dur), sides || null)
        .then((r) => !stale && setLoud({ key: loudKey, lufs: r.lufs, peak: r.peak, sides: r.sides }))
        .catch(() => !stale && setLoud({ key: loudKey, lufs: null, peak: null }))
    }, 400)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [loudKey])
  useEffect(() => setMsg(''), [selection.join(',')])

  const say = async (work: () => string | Promise<string>) => {
    try {
      setMsg(await work())
    } catch (e) {
      setMsg(String((e as Error).message || e))
    }
  }
  const mixBlock = (
    <>
      <SectionHead>Whole video</SectionHead>
      <div className="insp-row">
        <button
          title="Measures everything that plays together, with volumes, fades and ducking: what the export would sound like"
          onClick={async () => {
            setMix('Measuring…')
            try {
              const m = await measureMix({})
              setMix(m.lufs === null ? 'The mix is silent.' : `The mix is ${m.lufs.toFixed(1)} LUFS, peak ${m.peak === null ? '?' : m.peak.toFixed(1)} dB. ${m.note}`)
            } catch (e) {
              setMix(String((e as Error).message || e))
            }
          }}
        >
          Measure the mix
        </button>
      </div>
      {mix && <p className="small">{mix}</p>}
      <p className="muted small">To export at a set loudness, pick it under Loudness in the Export window. The meters next to the timeline show the level while it plays.</p>
    </>
  )

  if (!sound) {
    return (
      <div className="inspector sound-panel">
        <div className="empty">Select a clip with sound on the timeline to set its volume, match its loudness, or duck it under talking.</div>
        {mixBlock}
      </div>
    )
  }

  const volNow = propAt(sound, 'volume', time)
  const volKeyed = !!sound.keys?.volume?.length
  const ducked = sound.duck
  const liveDuck = (patch: Partial<DuckSettings>) => {
    begin()
    setLive(withDuck(getState().project, soundIds, { ...(ducked || DEFAULT_DUCK), ...patch }).project)
  }
  const measured = loud && loud.key === loudKey ? loud : null
  const lonely = oneSided(measured?.sides) // the one side the recording's sound is on, if it is only on one
  const gainDb = sound.volume > 0 ? toDb(sound.volume) : null
  const ids = [...soundIds]
  return (
    <div className="inspector sound-panel">
      <div className="insp-title">
        {sound.name || media?.name || 'Sound'}
        {sounds.length > 1 ? ` and ${sounds.length - 1} more` : ''}
      </div>
      <SectionHead>Volume</SectionHead>
      <Slider
        label="Volume"
        min={-40}
        max={12}
        step={0.1}
        value={volNow > 0 ? Math.max(-40, Math.min(12, toDb(volNow))) : -40}
        show={dbLabel(volNow)}
        hint="How loud the clip plays, in decibels: 0 = as recorded, -6 = half, +6 = double. All the way left is silent. You can also drag the yellow line on the clip in the timeline. Double-click to reset."
        onLive={(d) => {
          begin()
          const v = d <= -39.95 ? 0 : Math.round(fromDb(d) * 10000) / 10000
          // an animated volume gets a keyframe at the playhead; a plain one just changes
          if (volKeyed) setKeyframe({ ids, prop: 'volume', value: v, live: true })
          else setLive(withFades(getState().project, soundIds, { volume: v }))
        }}
        onDone={finish}
        onReset={() => (volKeyed ? clearKeyframes({ ids, prop: 'volume' }) : commit(withFades(getState().project, soundIds, { volume: 1 })))}
        keys={<KeyButtons clip={sound} ids={ids} prop="volume" />}
      />
      <KeysBlock clip={sound} ids={ids} props={['volume']} />

      <SectionHead>Left and right</SectionHead>
      {lonely && !sound.channels && (
        <p className="small side-hint">
          This sound is only on the {lonely} side, so it plays from one speaker.{' '}
          <button title={`Plays its ${lonely} side from both speakers`} onClick={() => say(() => (setChannels({ ids, channels: lonely }), `Now it plays from both speakers.`))}>
            Put it on both sides
          </button>
        </p>
      )}
      <div className="insp-row side-choice">
        {CHANNEL_CHOICES.map((ch) => (
          <button key={ch.id} className={(sound.channels || 'stereo') === ch.id ? 'on' : ''} title={ch.what} onClick={() => say(() => (setChannels({ ids, channels: ch.id }), ''))}>
            {ch.name}
          </button>
        ))}
      </div>
      <p className="muted small">For a recording with the microphone on one side only, or two microphones on the two sides: choose which side plays from both speakers.</p>

      <SectionHead>Noise</SectionHead>
      <div className="insp-row noise-choice">
        {DENOISE_CHOICES.map((ch) => (
          <button key={ch.id} className={(sound.denoise || 'off') === ch.id ? 'on' : ''} title={ch.what} onClick={() => say(() => (setDenoise({ ids, level: ch.id }), ''))}>
            {ch.name}
          </button>
        ))}
      </div>
      {sound.denoise && media && <NoiseLine file={media.path} level={sound.denoise} retry={() => say(() => (setDenoise({ ids, level: sound.denoise! }), ''))} />}
      <p className="muted small">Takes a steady noise out from under the recording: hiss, hum, an air conditioner, room tone. It does not remove sudden sounds or echo. The editor learns the noise from the quietest moment of the recording.</p>

      <SectionHead>Loudness</SectionHead>
      <p className="muted small" title="LUFS is how loud it sounds overall, the number Instagram, TikTok and YouTube go by (they aim for about -14). Peak is its loudest instant: 0 is the ceiling.">
        {!measured
          ? 'Measuring…'
          : measured.lufs === null || gainDb === null
            ? 'Silent, or too short to measure'
            : `${(measured.lufs + gainDb).toFixed(1)} LUFS · peak ${((measured.peak ?? 0) + gainDb).toFixed(1)} dB${volKeyed ? ' (before its volume keyframes)' : ''}`}
      </p>
      <div className="insp-row loud-line">
        <select value={target} onChange={(e) => setTarget(Number(e.target.value))} title="The loudness to bring the clip to">
          {LOUDNESS_TARGETS.map((t) => (
            <option key={t.lufs} value={t.lufs}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          title="Sets the volume of the selected sound so it lands on this loudness. It never pushes a clip past the ceiling."
          onClick={() =>
            say(async () => {
              const r = await matchLoudness({ ids, target })
              const done = r.clips.filter((c) => !c.skipped)
              if (!done.length) return 'Nothing to match: the sound is silent or too short to measure.'
              const first = done[0]
              const limited = done.some((c) => c.limited)
              return done.length === 1
                ? `Now ${first.after} LUFS (volume ${first.db! > 0 ? '+' : ''}${first.db} dB)${limited ? '. That is as loud as it goes without distorting.' : '.'}`
                : `Matched ${done.length} clips to ${r.target} LUFS${limited ? '. Some could not go all the way without distorting.' : '.'}`
            })
          }
        >
          Match loudness
        </button>
      </div>

      <SectionHead>Ducking</SectionHead>
      {!ducked ? (
        <>
          <div className="insp-row">
            <button
              title="For music under a voice: the music drops while somebody talks and comes back in the pauses. It writes volume keyframes on this clip, which you can drag on the timeline afterwards."
              onClick={() =>
                say(() => {
                  const r = duck({ ids })
                  return `Ducked under ${r.stretches} stretch${r.stretches === 1 ? '' : 'es'} of talking, found from ${r.from}.`
                })
              }
            >
              Duck under talking
            </button>
          </div>
          <p className="muted small">Select the music, then click. The music drops while somebody talks on another track and comes back in the pauses.</p>
        </>
      ) : (
        <>
          <Slider label="Drop by" min={3} max={40} step={0.5} value={-ducked.amount} show={`${(-ducked.amount).toFixed(1)}dB`} hint="How far the music drops under the talking." onLive={(v) => liveDuck({ amount: -v })} onDone={finish} onReset={() => duck({ ids, amount: -DEFAULT_DUCK.amount })} />
          <Slider label="Fade" min={0.05} max={2} step={0.05} value={ducked.fade} show={`${ducked.fade.toFixed(2)}s`} hint="How long the music takes to drop, and to come back." onLive={(v) => liveDuck({ fade: v })} onDone={finish} onReset={() => duck({ ids, fade: DEFAULT_DUCK.fade })} />
          <Slider
            label="Ignore pauses"
            min={0}
            max={4}
            step={0.1}
            value={ducked.gap}
            show={`${ducked.gap.toFixed(1)}s`}
            hint="The music stays down through pauses in the talking shorter than this, and only comes back up in longer ones."
            onLive={(v) => liveDuck({ gap: v })}
            onDone={finish}
            onReset={() => duck({ ids, gap: DEFAULT_DUCK.gap })}
          />
          <div className="insp-row">
            <button
              title="Work the ducking out again, after the voice clips moved or were cut"
              onClick={() =>
                say(() => {
                  const r = duck({ ids })
                  return `Updated: ${r.stretches} stretch${r.stretches === 1 ? '' : 'es'} of talking, found from ${r.from}.`
                })
              }
            >
              Update
            </button>
            <button title="Back to one even volume" onClick={() => say(() => (duck({ ids, off: true }), 'Ducking removed.'))}>
              Remove ducking
            </button>
          </div>
          <p className="muted small">The drops are ordinary volume keyframes: drag the yellow points on the clip to adjust one by hand. Update works them out again from scratch.</p>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
      {mixBlock}
    </div>
  )
}

// How the noise reduction of the selected sound stands: being made, ready, or failed.
function NoiseLine({ file, level, retry }: { file: string; level: DenoiseLevel; retry: () => void }) {
  useStore((s) => s.cleanTick) // (drawn again whenever the cleaning moves on)
  const job = cleanJob(file, level)
  if (job?.status === 'ready') return <p className="small noise-line ready">Cleaned. This is what you hear now, and what is exported.</p>
  if (job?.status === 'failed')
    return (
      <p className="small noise-line warn">
        It could not be cleaned: {job.error}{' '}
        <button onClick={retry}>Try again</button>
      </p>
    )
  return (
    <p className="small noise-line working">
      Cleaning the sound… {Math.round((job?.fraction || 0) * 100)}%. Until it is done you hear it as recorded.
    </p>
  )
}
