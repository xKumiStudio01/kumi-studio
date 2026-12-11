import type { Clip } from '../../../shared/project'
import { canReverse } from '../../../shared/reverse'
import { setReverse } from '../actions'
import { reverseJob } from '../reverse'
import { hintFor } from '../keymap'
import { setState, useStore } from '../store'

// "Play backwards" in the Speed section of the Clip tab (shared/reverse.ts has the idea). For
// footage and sound from a file. The speed set above still applies, backwards.
export function ReverseControls({ clips }: { clips: Clip[] }) {
  const project = useStore((s) => s.project)
  useStore((s) => s.reverseTick) // (drawn again whenever the backwards copy moves on)
  const hotkey = hintFor('reverse', useStore((s) => s.keys))
  const kind = (c: Clip) => project.tracks.find((t) => t.id === c.trackId)?.kind
  const mediaOf = (c: Clip) => project.media.find((m) => m.id === c.mediaId)
  const can = clips.filter((c) => canReverse(c, mediaOf(c), kind(c)))
  if (!can.length) return null
  const on = can.every((c) => c.reverse)
  const ids = can.map((c) => c.id)
  const set = (want: boolean) => {
    try {
      setReverse({ ids, on: want })
    } catch (e) {
      setState({ status: String((e as Error)?.message || e) })
    }
  }
  const jobs = can.filter((c) => c.reverse).map((c) => reverseJob(c, mediaOf(c), kind(c) === 'audio'))
  const failed = jobs.find((j) => j?.status === 'failed')
  const working = jobs.filter((j) => !j || j.status === 'working')
  const percent = working.length ? Math.round((working.reduce((s, j) => s + (j?.fraction || 0), 0) / working.length) * 100) : 100
  return (
    <>
      <div className="insp-row">
        <label title={`The clip plays from its end to its start. It keeps its place, its length and its speed; its own sound is turned round with it.${hotkey ? ` (${hotkey})` : ''}`}>
          <input type="checkbox" className="reverse-tick" checked={on} onChange={(e) => set(e.target.checked)} /> Play backwards
          {hotkey && <span className="muted small reverse-key"> {hotkey}</span>}
        </label>
      </div>
      {can.some((c) => c.reverse) &&
        (failed ? (
          <p className="small reverse-line warn">
            It could not be turned round: {failed.error} <button onClick={() => set(true)}>Try again</button>
          </p>
        ) : working.length ? (
          <p className="small reverse-line working">Making the backwards copy… {percent}%. Until it is done the clip shows nothing; you can keep working.</p>
        ) : (
          <p className="small reverse-line ready">Plays backwards. This is what you see now, and what is exported.</p>
        ))}
      {!on && can.some((c) => c.stabilize) && <p className="muted small reverse-line">Stabilize is on for this clip: switch it off first to play the clip backwards.</p>}
    </>
  )
}
