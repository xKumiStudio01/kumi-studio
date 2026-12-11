import { useEffect, useMemo, useState } from 'react'
import { projectDuration, rangeOf, RelinkCandidate } from '../../../shared/project'
import { LOUDNESS_TARGETS } from '../../../shared/audio'
import { captionLayerFor, relinkMedia, textImagesFor } from '../actions'
import { commit, getState, setState, useStore } from '../store'
import { formatBytes, formatTC } from '../time'

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span>{title}</span>
          <button className="x" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

const close = () => setState({ dialog: null })

// ---------------- Relink (manual, only when asked) ----------------
export function RelinkDialog() {
  const project = useStore((s) => s.project)
  const offline = useStore((s) => s.offline)
  const missing = useMemo(() => project.media.filter((m) => offline.includes(m.id)), [project.media, offline])
  const [found, setFound] = useState<RelinkCandidate[]>([])
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')

  async function search() {
    const folder = await window.api.pickFolder('Pick a folder to search for the missing media')
    if (!folder) return
    setBusy(`Searching ${folder} …`)
    const res = await window.api.searchForMedia(
      folder,
      missing.map((m) => ({ mediaId: m.id, name: m.name, size: m.size }))
    )
    setFound(res)
    setChecked(new Set(res.filter((r) => r.sizeMatches).map((r) => r.mediaId)))
    setBusy(res.length ? '' : 'No matching file names found in that folder.')
  }

  async function locate(id: string, name: string) {
    const item = await window.api.locateFile(name)
    if (item) relinkMedia([{ mediaId: id, path: item.path, size: item.size }])
  }

  function apply() {
    relinkMedia(found.filter((f) => checked.has(f.mediaId)).map((f) => ({ mediaId: f.mediaId, path: f.path })))
    setFound([])
  }

  return (
    <Modal title="Find missing media" onClose={close}>
      {missing.length === 0 ? (
        <p>All media is online.</p>
      ) : (
        <>
          <p className="muted">
            Nothing is relinked until you confirm. Search a folder (a USB drive, a project folder) for files with the same names, or locate files one at
            a time.
          </p>
          <div className="row-gap">
            <button className="primary" onClick={search}>
              Search a folder…
            </button>
            {busy && <span className="muted">{busy}</span>}
          </div>
          <table className="list">
            <tbody>
              {missing.map((m) => {
                const f = found.find((x) => x.mediaId === m.id)
                return (
                  <tr key={m.id}>
                    <td>
                      {f && (
                        <input
                          type="checkbox"
                          checked={checked.has(m.id)}
                          onChange={(e) => {
                            const n = new Set(checked)
                            if (e.target.checked) n.add(m.id)
                            else n.delete(m.id)
                            setChecked(n)
                          }}
                        />
                      )}
                    </td>
                    <td>
                      <div>{m.name}</div>
                      <div className="muted small">was: {m.path}</div>
                      {f && (
                        <div className={f.sizeMatches ? 'ok small' : 'warn small'}>
                          found: {f.path} {f.sizeMatches ? '' : '(same name, different size)'}
                        </div>
                      )}
                    </td>
                    <td>
                      <button onClick={() => locate(m.id, m.name)}>Locate…</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {found.length > 0 && (
            <div className="modal-foot">
              <button className="primary" disabled={!checked.size} onClick={apply}>
                Relink {checked.size} selected
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}

// ---------------- Package Project (collect files) ----------------
export function PackageDialog() {
  const project = useStore((s) => s.project)
  const offline = useStore((s) => s.offline)
  const [includeUnused, setIncludeUnused] = useState(false)
  const [progress, setProgress] = useState<{ file: string; done: number; total: number } | null>(null)
  const [result, setResult] = useState<{ folder: string; projectFile: string; copied: number; bytes: number; skippedMissing: string[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => window.api.onPackageProgress(setProgress), [])

  const used = new Set(project.clips.map((c) => c.mediaId))
  const media = project.media.filter((m) => includeUnused || used.has(m.id))
  const total = media.filter((m) => !offline.includes(m.id)).reduce((s, m) => s + (m.size || 0), 0)

  async function go() {
    setError('')
    try {
      const r = await window.api.packageProject(getState().project, includeUnused, undefined, getState().file)
      if (r) setResult(r)
    } catch (e) {
      setError((e as Error).message)
    }
    setProgress(null)
  }

  return (
    <Modal title="Package project for another computer" onClose={close}>
      {result ? (
        <>
          <p className="ok">
            Copied {result.copied} files ({formatBytes(result.bytes)}).
          </p>
          <p>
            Project folder: <b>{result.folder}</b>
          </p>
          <p className="muted">Copy or move that whole folder. Open the .vedit file inside it on the other computer; nothing needs relinking.</p>
          {result.skippedMissing.length > 0 && <p className="warn">Skipped (offline): {result.skippedMissing.join(', ')}</p>}
          <div className="modal-foot">
            <button onClick={() => window.api.showItem(result.projectFile)}>Show in folder</button>
            <button className="primary" onClick={close}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Copies this project and every file it uses into one organized folder (Footage, Audio, Graphics, Captions, Exports) on the drive you pick.
          </p>
          <p>
            {media.length} files · about <b>{formatBytes(total)}</b>
          </p>
          <label className="row-gap">
            <input type="checkbox" checked={includeUnused} onChange={(e) => setIncludeUnused(e.target.checked)} /> Include media that is not on the
            timeline
          </label>
          {progress && (
            <div className="progress">
              <div style={{ width: `${(100 * progress.done) / Math.max(1, progress.total)}%` }} />
              <span>
                {progress.file} · {formatBytes(progress.done)} / {formatBytes(progress.total)}
              </span>
            </div>
          )}
          {error && <p className="warn">{error}</p>}
          <div className="modal-foot">
            <button className="primary" disabled={!!progress} onClick={go}>
              Choose destination and package…
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

// ---------------- Sequence settings ----------------
const PRESETS = [
  { label: '16:9 1080p (YouTube)', width: 1920, height: 1080 },
  { label: '16:9 4K', width: 3840, height: 2160 },
  { label: '9:16 1080×1920 (Reels, Shorts, TikTok)', width: 1080, height: 1920 },
  { label: '4:5 1080×1350 (Feed)', width: 1080, height: 1350 },
  { label: '1:1 1080×1080', width: 1080, height: 1080 }
]

export function SettingsDialog() {
  const settings = useStore((s) => s.project.settings)
  const name = useStore((s) => s.project.name)
  const [w, setW] = useState(settings.width)
  const [h, setH] = useState(settings.height)
  const [fps, setFps] = useState(settings.fps)
  const [n, setN] = useState(name)

  function apply() {
    const p = getState().project
    setState({ dialog: null })
    commit({ ...p, name: n, settings: { width: w, height: h, fps } })
  }

  return (
    <Modal title="Sequence settings" onClose={close}>
      <label className="field">
        Name <input value={n} onChange={(e) => setN(e.target.value)} />
      </label>
      <div className="presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            className={p.width === w && p.height === h ? 'on' : ''}
            onClick={() => {
              setW(p.width)
              setH(p.height)
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="row-gap">
        <label className="field">
          Width <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        </label>
        <label className="field">
          Height <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
        </label>
        <label className="field">
          FPS
          <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            {[...new Set([23.976, 24, 25, 29.97, 30, 50, 59.94, 60, settings.fps])].sort((a, b) => a - b).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted small seq-size-note">
        Changing the size keeps every clip as you framed it: a clip that fits the frame still fits, and what you moved or zoomed stays in the same place. Your files are not
        changed. A file bigger than the frame keeps its detail for zooming in (the Clip tab shows how much).
      </p>
      <div className="modal-foot">
        <button className="primary" onClick={apply}>
          Apply
        </button>
      </div>
    </Modal>
  )
}
