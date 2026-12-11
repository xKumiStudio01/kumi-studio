import { useMemo, useState } from 'react'
import { timelineXml } from '../../../shared/timeline-xml'
import { exportTimeline } from '../actions'
import { useStore } from '../store'

// "For another editor" in the Export window: the cut of the open sequence as a small file that
// Premiere Pro and DaVinci Resolve open (shared/timeline-xml.ts). The window says BEFORE the file
// is made what will not go along, counted from this timeline, so nothing is found out later.
export function ExportTimeline() {
  const project = useStore((s) => s.project)
  const file = useStore((s) => s.file)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // what would be in the file, worked out from the timeline as it is now (channel counts do not change the words)
  const report = useMemo(() => timelineXml(project).report, [project])

  async function go() {
    const dir = file ? file.replace(/[\\/][^\\/]*$/, '') : ''
    const picked = await window.api.pickExportPath(`${dir ? dir + '\\Exports\\' : ''}${report.name.replace(/[\\/:*?"<>|]/g, '')}.xml`, 'xml')
    if (!picked) return
    setError('')
    setDone('')
    setBusy(true)
    try {
      setDone((await exportTimeline({ path: picked })).path)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="export-other">
      <p>
        Started an edit here and want to carry on in a bigger editor? This saves <b>the cut</b> of this sequence as a small file that <b>Premiere Pro</b> and <b>DaVinci Resolve</b> open. It points at the same video, sound and
        picture files you used here: nothing is copied, and your project stays as it is.
      </p>
      <div className="export-other-cols">
        <div>
          <h4>Goes along</h4>
          <ul>
            {report.kept.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4>Stays here{report.left.length ? '' : ': nothing on this timeline'}</h4>
          {report.left.length > 0 && (
            <ul className="export-other-left">
              {report.left.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="muted small">
        To open it: in Premiere Pro, File &gt; Import. In DaVinci Resolve, File &gt; Import &gt; Timeline. The other computer needs the same media files; if it asks where one is, point it to the file. CapCut cannot open a timeline
        from another editor: for CapCut, export the video itself. If pictures come in at another size in Resolve, set Project Settings &gt; Image Scaling &gt; Mismatched resolution files to "Center crop with no resizing" there and import
        again.
      </p>
      {done && (
        <p className="ok">
          Saved: <b>{done}</b> <button onClick={() => window.api.showItem(done)}>Show</button>
        </p>
      )}
      {error && <pre className="warn small pre">{error}</pre>}
      <div className="modal-foot">
        <span className="muted small export-other-count">
          {report.clips} {report.clips === 1 ? 'clip' : 'clips'} · {report.videoTracks + report.audioTracks} tracks{report.markers ? ` · ${report.markers} ${report.markers === 1 ? 'marker' : 'markers'}` : ''}
        </span>
        <span className="grow" />
        <button className="primary" disabled={busy || !report.clips} onClick={go} title={report.clips ? 'Pick where the file goes' : 'There is no clip of a video, sound or picture file on this timeline yet'}>
          Save the timeline…
        </button>
      </div>
    </div>
  )
}
