import { useEffect, useState } from 'react'
import { EXPORT_PRESETS, ExportPreset, resolveExport } from '../../../shared/export-presets'
import { MadeBy } from './MadeBy'
import type { ExportRange } from '../../../shared/project'
import { BatchItem, exportBatch, planExportBatch } from '../actions'
import { useStore } from '../store'

// "Several at once" in the Export window: tick the presets you want, pick a folder, and the same
// video is exported once for each, one after the other. Every file is named after the project
// and its preset ("My video - Reels.mp4"), so they can all sit in one folder.
const PICKED = 'vedit-export-batch'
const CURRENT = '__current'
const fileOf = (p: string) => p.split(/[\\/]/).pop() || p

export function ExportBatch(props: { current: ExportPreset | null; range: ExportRange | null; rangeChoice: React.ReactNode; captionsFile?: boolean; captionsTick?: React.ReactNode }) {
  const project = useStore((s) => s.project)
  const file = useStore((s) => s.file)
  const mine = useStore((s) => s.exportPresets)
  const all = [...EXPORT_PRESETS, ...mine]
  const [picked, setPicked] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(PICKED) || 'null')
      if (Array.isArray(v) && v.length) return v.map(String)
    } catch {
      /* start with the usual three */
    }
    return ['reels', 'feed45', 'youtube']
  })
  const [folder, setFolder] = useState(() => (file ? `${file.replace(/[\\/][^\\/]*$/, '')}\\Exports` : ''))
  const [name, setName] = useState(project.name)
  const [replace, setReplace] = useState(false)
  const [plan, setPlan] = useState<BatchItem[]>([])
  const [items, setItems] = useState<BatchItem[] | null>(null) // the run, while it goes and after
  const [running, setRunning] = useState(false)
  const [fraction, setFraction] = useState(0)
  const [error, setError] = useState('')
  const [srtDone, setSrtDone] = useState('')
  useEffect(() => window.api.onExportProgress(setFraction), [])

  const chosen: (string | ExportPreset)[] = []
  for (const id of picked) {
    if (id === CURRENT) {
      if (props.current) chosen.push({ ...props.current, id: 'current', name: 'Current settings', mine: true })
    } else if (all.some((p) => p.id === id)) chosen.push(id)
  }
  const key = JSON.stringify([chosen, folder, name, replace, project.settings])
  // the names the files will get, worked out again whenever something changes
  useEffect(() => {
    if (running) return
    let stale = false
    if (!folder || !chosen.length) {
      setPlan([])
      return
    }
    planExportBatch({ folder, presets: chosen, name, replace })
      .then((p) => !stale && setPlan(p.items.map(({ use: _use, ...rest }) => rest)))
      .catch(() => !stale && setPlan([]))
    return () => {
      stale = true
    }
  }, [key, running])

  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]
    setPicked(next)
    setItems(null)
    try {
      localStorage.setItem(PICKED, JSON.stringify(next.filter((x) => x !== CURRENT)))
    } catch {
      /* not remembered, no harm */
    }
  }
  async function go() {
    setError('')
    setSrtDone('')
    setRunning(true)
    setFraction(0)
    try {
      const r = await exportBatch({ folder, presets: chosen, name, replace, range: props.range || 'all', captionsFile: !!props.captionsFile }, (list) => {
        setItems(list)
        setFraction(0)
      })
      setItems(r.files)
      setSrtDone(r.captionsFile || '')
    } catch (e) {
      setError(String((e as Error).message || e))
    }
    setRunning(false)
  }

  const groups = [...new Set(EXPORT_PRESETS.map((p) => p.group || 'General'))]
  const row = (p: ExportPreset, id = p.id) => {
    const o = resolveExport(p, project.settings)
    return (
      <label className="batch-pick" key={id} title={p.what}>
        <input type="checkbox" checked={picked.includes(id)} disabled={running} onChange={() => toggle(id)} />
        <span className="batch-name">{id === CURRENT ? 'The settings you just set up' : p.name}</span>
        <span className="muted small">{o.video ? `${o.width} × ${o.height}${o.reshape ? ` · ${o.fit === 'blur' ? 'blurred sides' : o.fit === 'fill' ? 'cropped' : 'bars'}` : ''}` : o.ext.toUpperCase()}</span>
      </label>
    )
  }
  const shown = items || plan
  const done = items ? items.filter((i) => i.state === 'done').length : 0
  const failed = items ? items.filter((i) => i.state === 'failed').length : 0
  const finished = !!items && !running

  return (
    <>
      <div className="batch-grid">
        <div className="batch-list">
          {props.current && row(props.current, CURRENT)}
          {groups.map((g) => (
            <div key={g}>
              <div className="insp-section">{g}</div>
              {EXPORT_PRESETS.filter((p) => (p.group || 'General') === g).map((p) => row(p))}
            </div>
          ))}
          {mine.length > 0 && (
            <div>
              <div className="insp-section">My presets</div>
              {mine.map((p) => row(p))}
            </div>
          )}
        </div>
        <div className="batch-side">
          <label className="export-row">
            <span>Folder</span>
            <input className="batch-folder" readOnly value={folder} placeholder="Choose where the files go" title={folder} />
            <button
              disabled={running}
              onClick={async () => {
                const f = await window.api.pickFolder('Folder to export into')
                if (f) {
                  setFolder(f)
                  setItems(null)
                }
              }}
            >
              Choose…
            </button>
          </label>
          <label className="export-row">
            <span>File names</span>
            <input
              className="batch-folder"
              value={name}
              disabled={running}
              onChange={(e) => {
                setName(e.target.value)
                setItems(null)
              }}
              title="Every file starts with this; each preset adds its own label"
            />
          </label>
          <label className="batch-replace" title="Off: a file that is already there is kept, and the new one gets a number. On: the old file is written over.">
            <input
              type="checkbox"
              checked={replace}
              disabled={running}
              onChange={(e) => {
                setReplace(e.target.checked)
                setItems(null)
              }}
            />{' '}
            Replace files with the same name
          </label>
          <MadeBy formats={chosen.map((c) => (typeof c === 'string' ? all.find((p) => p.id === c)?.format : c.format) || 'mp4')} disabled={running} />
          {props.rangeChoice}
          {props.captionsTick}
          <div className="batch-files">
            {!folder ? (
              <p className="muted small">Choose a folder first.</p>
            ) : !shown.length ? (
              <p className="muted small">Tick at least one preset on the left.</p>
            ) : (
              shown.map((i) => (
                <div className={`batch-file ${i.state}`} key={i.file}>
                  <span className="batch-state">{i.state === 'done' ? '✓' : i.state === 'failed' ? '✕' : i.state === 'running' ? '▸' : i.state === 'canceled' ? '–' : '·'}</span>
                  <span className="batch-fname" title={i.file}>
                    {fileOf(i.file)}
                  </span>
                  <span className="muted small">
                    {i.state === 'running'
                      ? `${Math.round(fraction * 100)}%`
                      : i.state === 'failed'
                        ? 'failed'
                        : i.state === 'canceled'
                          ? 'not made'
                          : i.state === 'done'
                            ? `${i.what}${i.note ? ' · made by the processor: the graphics card could not finish it' : i.madeBy && i.madeBy !== 'processor' ? ' · graphics card' : ''}`
                            : i.replaces
                              ? 'replaces the file that is there'
                              : i.what}
                  </span>
                  {i.state === 'done' && (
                    <button className="chip" onClick={() => window.api.showItem(i.file)}>
                      Show
                    </button>
                  )}
                  {i.state === 'running' && (
                    <span className="batch-bar">
                      <span style={{ width: `${fraction * 100}%` }} />
                    </span>
                  )}
                  {i.error && <span className="warn small batch-error">{i.error}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      {finished && (
        <p className={failed ? 'warn' : 'ok'}>
          {done} of {items!.length} file{items!.length === 1 ? '' : 's'} exported{failed ? `, ${failed} failed` : ''}
          {items!.some((i) => i.state === 'canceled') ? ' (stopped before the rest)' : ''}.
        </p>
      )}
      {finished && srtDone && (
        <p className="ok export-srt-done">
          Captions file: <b>{srtDone}</b>
        </p>
      )}
      {error && <pre className="warn small pre">{error}</pre>}
      <div className="modal-foot">
        <span className="grow" />
        {running ? (
          <button onClick={() => window.api.cancelExport()} title="Stops the file being made now and skips the rest">
            Stop
          </button>
        ) : (
          <button className="primary" disabled={!folder || !chosen.length} onClick={go}>
            Export {chosen.length || ''} file{chosen.length === 1 ? '' : 's'}
          </button>
        )}
      </div>
    </>
  )
}
