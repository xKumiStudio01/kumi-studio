import { useEffect } from 'react'
import { canProxy } from '../../../shared/proxy'
import { neverOfferProxies, setProxies } from '../actions'
import { proxyCopy, proxyJob, weightOf } from '../proxy'
import { setState, useStore } from '../store'

// Heavy footage, in plain words. Nobody should have to know what a "proxy" is: when the editor
// sees video that is heavy to edit with, it says so and offers to make lighter copies itself.
// While the copies are being made, a second line shows how far they are.
export function ProxyBanner() {
  const project = useStore((s) => s.project)
  const hidden = useStore((s) => s.proxyOfferHidden)
  const offline = useStore((s) => s.offline)
  useStore((s) => s.proxyTick) // (drawn again whenever a copy moves on, or a file's weight is known)

  const videos = project.media.filter(canProxy).filter((m) => !offline.includes(m.id))
  const wanted = videos.filter((m) => m.proxy)
  // the copies of this project are asked for as soon as it is open (made again by themselves on another computer)
  const wantedKey = wanted.map((m) => m.path).join('|')
  useEffect(() => {
    for (const path of wantedKey ? wantedKey.split('|') : []) proxyCopy(path)
  }, [wantedKey])

  const heavy = videos.filter((m) => !m.proxy && weightOf(m.path)?.heavy)
  const working = wanted.filter((m) => (proxyJob(m.path)?.status || 'working') === 'working')
  const failed = wanted.filter((m) => proxyJob(m.path)?.status === 'failed')
  const offer = heavy.length > 0 && !hidden && project.proxyOffer !== 'no'
  if (!offer && !working.length && !failed.length) return null

  const reasons = [...new Set(heavy.flatMap((m) => weightOf(m.path)?.why || []))].slice(0, 3)
  const now = working[0]
  const pct = now ? Math.round((proxyJob(now.path)?.fraction || 0) * 100) : 0
  return (
    <>
      {offer && (
        <div className="banner info proxy-offer">
          <span>
            {heavy.length === 1 ? `“${heavy[0].name}” is` : `${heavy.length} of your video files are`} heavy to edit with ({reasons.join(', ')}), so playing and scrubbing may stutter. The editor can make {heavy.length === 1 ? 'a lighter copy' : 'lighter copies'} to work with. Your
            export still uses the original{heavy.length === 1 ? '' : 's'}, at full quality.
          </span>
          <button
            className="primary"
            title="Makes a small, easy-to-play copy of each heavy file in the background and shows that in the preview. Nothing is written next to your footage, and the export is not affected."
            onClick={() => setProxies({ media: heavy.map((m) => m.id) }).catch((e) => setState({ status: String((e as Error).message || e) }))}
          >
            Make {heavy.length === 1 ? 'a lighter copy' : 'lighter copies'}
          </button>
          <button title="Hides this until the editor is started again" onClick={() => setState({ proxyOfferHidden: true })}>
            Not now
          </button>
          <button title="Does not offer this again in this project. You can still do it from the right-click menu of a file in the Media tab." onClick={() => neverOfferProxies()}>
            Do not ask for this project
          </button>
        </div>
      )}
      {working.length > 0 && (
        <div className="banner info proxy-working">
          Making lighter copies to edit with: {wanted.length - working.length - failed.length} of {wanted.length} ready · {now.name} {pct}%. You can keep working; each file switches over when its copy is ready.
        </div>
      )}
      {failed.length > 0 && !working.length && (
        <div className="banner warn proxy-failed">
          A lighter copy could not be made of {failed.map((m) => m.name).join(', ')}: {proxyJob(failed[0].path)?.error}. The preview shows the original.
          <button onClick={() => setProxies({ media: failed.map((m) => m.id) }).catch(() => {})}>Try again</button>
        </div>
      )}
    </>
  )
}
