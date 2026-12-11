import type { Clip } from '../../../shared/project'
import { STABILIZE_CHOICES } from '../../../shared/stabilize'
import { setStabilize } from '../actions'
import { stableJob } from '../stable'
import { setState, useStore } from '../store'
import { SectionHead } from './Section'

// "Stabilize" in the Clip tab: takes the shake out of handheld footage (see shared/stabilize.ts).
// Only for clips of video files: a picture, a title and a sequence used as a clip have no shake
// of their own to take out.
export function StabilizeControls({ clip, ids }: { clip: Clip; ids: string[] }) {
  const media = useStore((s) => s.project.media.find((m) => m.id === clip.mediaId))
  useStore((s) => s.stableTick) // (drawn again whenever the work moves on)
  if (!media || media.kind !== 'video' || media.sequenceId) return null
  const level = clip.stabilize || 'off'
  const job = clip.stabilize ? stableJob(clip, media) : undefined
  const pick = (id: string) => {
    try {
      setStabilize({ ids, level: id })
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }
  return (
    <>
      <SectionHead>Stabilize</SectionHead>
      <div className="looks steady-choice">
        {STABILIZE_CHOICES.map((c) => (
          <button key={c.id} className={level === c.id ? 'on' : ''} disabled={!!clip.freeze && c.id !== 'off'} title={c.what} onClick={() => pick(c.id)}>
            {c.name}
          </button>
        ))}
      </div>
      {clip.freeze ? (
        <p className="muted small steady-line">A freeze frame is one picture: there is nothing to steady.</p>
      ) : !clip.stabilize ? (
        <p className="muted small steady-line">
          Takes the shake out of handheld footage. Start with <b>Medium</b>. The picture is enlarged a little so that its moving edges stay out of sight; the shakier the footage and the stronger the setting, the more.
        </p>
      ) : job?.status === 'ready' ? (
        <p className="small steady-line ready">
          Steadied. This is what you see now, and what is exported.
          {job.zoom && job.zoom >= 0.5 ? ` The picture is enlarged by ${job.zoom < 10 ? job.zoom.toFixed(1) : Math.round(job.zoom)}% to keep its moving edges out of sight.` : ''}
          {job.zoom && job.zoom > 14 ? ' That is a lot: this footage is very shaky for this setting. A lighter one keeps more of the picture and stays sharper.' : ''}
        </p>
      ) : job?.status === 'failed' ? (
        <p className="small steady-line warn">
          It could not be steadied: {job.error} <button onClick={() => pick(clip.stabilize!)}>Try again</button>
        </p>
      ) : (
        <p className="small steady-line working">
          Steadying the picture… {Math.round((job?.fraction || 0) * 100)}%. The editor looks at how the camera moved, then makes a steady copy to show. Until it is done you see the footage as it was shot; you can keep working.
        </p>
      )}
      {/* what this kind of stabilizing cannot do, said where it shows (a tester found it "wobbly"; measured on made-up
          handheld shots: a large thing moving in front leaves the background about twice as unsteady, whatever the settings) */}
      {clip.stabilize && !clip.freeze && job?.status === 'ready' && (
        <p className="muted small steady-tip">
          Still wobbly? The editor steadies the picture by its background. A person or thing moving close to the camera, or frames blurred by the shake itself, can leave a wobble. Try <b>Light</b>, or
          switch it off for that clip.
        </p>
      )}
    </>
  )
}
