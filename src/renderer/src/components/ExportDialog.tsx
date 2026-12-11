import { soloTracks } from '../../../shared/mixer'
import { useEffect, useRef, useState } from 'react'
import { LOUDNESS_TARGETS } from '../../../shared/audio'
import { encodedByText, EXPORT_PRESETS, ExportOutput, ExportPreset, FIT_MODES, FORMATS, FRAME_RATES, QUALITIES, resolveExport } from '../../../shared/export-presets'
import { MadeBy } from './MadeBy'
import { projectDuration, rangeOf } from '../../../shared/project'
import { renderNests, captionLayerFor, captionsBeside, deleteExportPreset, saveExportPreset, textImagesFor, withExportExt } from '../actions'
import { subtitleCues } from '../../../shared/subtitles'
import { engine } from '../engine'
import { getState, setState, useStore } from '../store'
import { formatTC } from '../time'
import { Modal } from './Dialogs'
import { ExportBatch } from './ExportBatch'
import { ExportTimeline } from './ExportTimeline'

// The Export window. Pick a preset (what the file is for), change anything about it, and export.
// A preset is only a starting point: every setting below it can be changed, and what you set up
// can be saved as a preset of your own.
const LAST = 'vedit-export-last'
const SIZES: { name: string; w: number; h: number }[] = [
  { name: '1080 × 1920  (9:16 vertical)', w: 1080, h: 1920 },
  { name: '1080 × 1350  (4:5 portrait)', w: 1080, h: 1350 },
  { name: '1080 × 1080  (1:1 square)', w: 1080, h: 1080 },
  { name: '1920 × 1080  (16:9 HD)', w: 1920, h: 1080 },
  { name: '1280 × 720  (16:9 small)', w: 1280, h: 720 },
  { name: '3840 × 2160  (16:9 4K)', w: 3840, h: 2160 }
]

// How the picture will sit in the exported frame: the frame at the playhead, fitted the way the export will.
function FitPreview({ out, seqW, seqH }: { out: ExportOutput; seqW: number; seqH: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const H = 150
    const W = Math.max(40, Math.round((H * out.width) / out.height))
    cv.width = W
    cv.height = H
    const c = cv.getContext('2d')!
    c.fillStyle = '#000'
    c.fillRect(0, 0, W, H)
    const src = engine.frameCanvas(640)
    const sw = src?.width || seqW
    const sh = src?.height || seqH
    const draw = (cover: boolean) => {
      const k = cover ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh)
      const w = sw * k
      const h = sh * k
      if (src) c.drawImage(src, (W - w) / 2, (H - h) / 2, w, h)
      else {
        c.fillStyle = '#364256'
        c.fillRect((W - w) / 2, (H - h) / 2, w, h)
      }
    }
    if (!out.reshape) draw(true)
    else if (out.fit === 'fill') draw(true)
    else if (out.fit === 'blur') {
      c.filter = 'blur(7px) brightness(0.9)'
      draw(true)
      c.filter = 'none'
      draw(false)
    } else draw(false)
  }, [out.width, out.height, out.fit, out.reshape, seqW, seqH])
  return <canvas ref={ref} className="export-preview" title="How the picture at the playhead will sit in the exported frame" />
}

export function ExportDialog() {
  const project = useStore((s) => s.project)
  const file = useStore((s) => s.file)
  const mine = useStore((s) => s.exportPresets)
  const [progress, setProgress] = useState<number | null>(null)
  const [done, setDone] = useState('')
  const [byDone, setByDone] = useState('') // who made the file, when that is worth a line (the graphics card; or it gave up)
  const [error, setError] = useState('')
  const [mix, setMix] = useState('')
  const [loudDone, setLoudDone] = useState('')
  const [saving, setSaving] = useState<string | null>(null) // the name being typed for "save as my preset"
  // also save the captions as a .srt file next to the video (remembered)
  const [withSrt, setWithSrtState] = useState(() => {
    try {
      return localStorage.getItem('vedit-export-srt') === '1'
    } catch {
      return false
    }
  })
  const setWithSrt = (on: boolean) => {
    setWithSrtState(on)
    try {
      localStorage.setItem('vedit-export-srt', on ? '1' : '0')
    } catch {
      /* not remembered, no harm */
    }
  }
  const [srtDone, setSrtDone] = useState('')
  // one file, or the same video once for each of several presets
  const [mode, setModeState] = useState<'one' | 'many' | 'other'>(() => {
    try {
      return localStorage.getItem('vedit-export-mode') === 'many' ? 'many' : 'one'
    } catch {
      return 'one'
    }
  })
  const setMode = (m: 'one' | 'many' | 'other') => {
    setModeState(m)
    try {
      if (m !== 'other') localStorage.setItem('vedit-export-mode', m) // "for another editor" is a visit, not the way this owner exports
    } catch {
      /* not remembered, no harm */
    }
  }
  // progress of THIS window's own single export only (a batch on the other side reports its own)
  const exporting = useRef(false)
  useEffect(() => window.api.onExportProgress((f) => exporting.current && setProgress(f)), [])
  const seq = project.settings
  const fps = seq.fps
  const range = rangeOf(project)
  const total = projectDuration(project)
  // Like Premiere and Resolve: when In/Out is marked, that range is what exports unless you say otherwise.
  const [what, setWhat] = useState<'inout' | 'all'>(range ? 'inout' : 'all')
  const useRange = what === 'inout' && range
  const all = [...EXPORT_PRESETS, ...mine]
  // the settings being edited: they start from the preset used last time
  const [cur, setCur] = useState<ExportPreset>(() => {
    try {
      const last = JSON.parse(localStorage.getItem(LAST) || 'null') as ExportPreset | null
      if (last && last.format) return last
    } catch {
      /* start from the first preset */
    }
    return EXPORT_PRESETS[0]
  })
  const set = (patch: Partial<ExportPreset>) => setCur((c) => ({ ...c, ...patch }))
  const basis = all.find((p) => p.id === cur.id)
  const changed = !basis || JSON.stringify({ ...basis, mine: 0, what: 0, group: 0 }) !== JSON.stringify({ ...cur, mine: 0, what: 0, group: 0 })
  const out = resolveExport(cur, seq)
  const format = FORMATS.find((f) => f.id === out.format)!
  const sameAsSeq = !(cur.width && cur.height)
  const sizeKey = sameAsSeq ? 'seq' : SIZES.find((s) => s.w === cur.width && s.h === cur.height) ? `${cur.width}x${cur.height}` : 'custom'
  const groups = [...new Set(EXPORT_PRESETS.map((p) => p.group || 'General'))]

  async function measure() {
    setMix('Measuring…')
    try {
      const m = await window.api.measureMix(getState().project, useRange ? range : null)
      setMix(m.lufs === null ? 'The mix is silent.' : `The mix is ${m.lufs.toFixed(1)} LUFS, peak ${m.peak === null ? '?' : m.peak.toFixed(1)} dB${m.peak !== null && m.peak > -0.5 ? ' (touching the ceiling)' : ''}.`)
    } catch (e) {
      setMix((e as Error).message)
    }
  }

  async function go() {
    const dir = file ? file.replace(/[\\/][^\\/]*$/, '') : ''
    const tag = cur.id === 'match' && !changed ? '' : ` - ${(basis?.mine ? basis.name : cur.id === 'match' ? `${out.width}x${out.height}` : (basis?.name || cur.name).split(' (')[0].split(' / ')[0]).replace(/[\\/:*?"<>|]/g, '')}`
    const suggested = `${dir ? dir + '\\Exports\\' : ''}${project.name}${tag}${useRange ? ' (In-Out)' : ''}.${out.ext}`
    const picked = await window.api.pickExportPath(suggested, out.ext)
    if (!picked) return
    const target = withExportExt(picked, out.ext)
    setError('')
    setDone('')
    setByDone('')
    setSrtDone('')
    setLoudDone('')
    exporting.current = true
    setProgress(0)
    try {
      localStorage.setItem(LAST, JSON.stringify(cur))
    } catch {
      /* not remembered, no harm */
    }
    try {
      const p = getState().project
      const r = await window.api.runExport(await renderNests(p), target, useRange ? range : null, out.video ? await textImagesFor(p, useRange ? range : null) : {}, out.video ? captionLayerFor(p, useRange ? range : null) : null, out.loudness, out)
      setDone(r.outputPath)
      setByDone(encodedByText(r.encoder))
      if (withSrt && hasCaptions) setSrtDone((await captionsBeside(r.outputPath, useRange ? range : null).catch(() => '')) || '')
      if (r.loudness) {
        const l = r.loudness
        setLoudDone(
          l.before === null
            ? 'The mix is silent, so its loudness was left alone.'
            : `Loudness: the mix was ${l.before.toFixed(1)} LUFS and was ${l.gain >= 0 ? 'raised' : 'lowered'} by ${Math.abs(l.gain).toFixed(1)} dB to reach ${out.loudness}${l.limited ? ', with the loudest peaks held under the ceiling' : ''}.`
        )
      }
    } catch (e) {
      setError((e as Error).message)
    }
    exporting.current = false
    setProgress(null)
  }

  const summary = out.video
    ? `${format.name} · ${out.width}×${out.height} · ${Math.round(out.fps * 1000) / 1000} fps${out.format === 'prores' ? '' : ` · ${QUALITIES.find((q) => q.crf === out.crf)?.name || ''} quality`}${out.loudness !== null ? ` · ${out.loudness} LUFS` : ''}`
    : `${format.name}${out.loudness !== null ? ` · ${out.loudness} LUFS` : ''}`

  const hasCaptions = subtitleCues(project, { range: useRange ? range : null }).length > 0
  const srtTick = hasCaptions ? (
    <label className="export-srt" title="A small text file with the captions and their times. Upload it with the video (YouTube, Facebook, LinkedIn) and viewers can switch captions on and off there. If you do that, you may want the captions in the picture off: the Show captions tick in the Captions tab.">
      <input type="checkbox" checked={withSrt} disabled={progress !== null} onChange={(e) => setWithSrt(e.target.checked)} /> Also save the captions as a file (.srt) next to the video
    </label>
  ) : null
  const rangeChoice = (
    <div className="export-what">
      <label>
        <input type="radio" checked={what === 'all'} onChange={() => setWhat('all')} /> Whole sequence
        <span className="muted"> · {formatTC(total, fps)}</span>
      </label>
      <label className={range ? '' : 'off'}>
        <input type="radio" disabled={!range} checked={what === 'inout'} onChange={() => setWhat('inout')} /> In to Out
        {range ? (
          <span className="muted">
            {' '}
            · {formatTC(range.start, fps)} to {formatTC(range.end - 1 / fps, fps)} · {formatTC(range.end - range.start, fps)} long
          </span>
        ) : (
          <span className="muted"> · no range marked (press I and O on the timeline)</span>
        )}
      </label>
    </div>
  )

  return (
    <Modal title="Export" onClose={() => setState({ dialog: null })}>
      <div className="export-mode">
        <button className={mode === 'one' ? 'on' : ''} disabled={progress !== null} onClick={() => setMode('one')} title="One file, with every setting in your hands">
          One file
        </button>
        <button className={mode === 'many' ? 'on' : ''} disabled={progress !== null} onClick={() => setMode('many')} title="The same video once for each preset you tick: Reels, the feed, YouTube ...">
          Several at once
        </button>
        <button className={mode === 'other' ? 'on' : ''} disabled={progress !== null} onClick={() => setMode('other')} title="The cut of this sequence as a file that Premiere Pro and DaVinci Resolve open, to carry on editing there">
          For another editor
        </button>
      </div>
      {mode !== 'other' && soloTracks(project.tracks).length > 0 && (
        <p className="warn small export-solo">
          Solo is on for {soloTracks(project.tracks).map((t) => t.name).join(', ')}: the other audio tracks will not be in this export. Switch Solo off first (the S button on the track) if you want them.
        </p>
      )}
      {mode === 'other' ? (
        <ExportTimeline />
      ) : mode === 'many' ? (
        <ExportBatch current={changed ? cur : null} range={useRange ? range : null} rangeChoice={rangeChoice} captionsFile={withSrt && hasCaptions} captionsTick={srtTick} />
      ) : (
        <>
      <div className="export-grid">
        <div className="export-form">
          <label className="export-row">
            <span>Preset</span>
            <select
              className="export-preset"
              value={changed ? '' : cur.id}
              onChange={(e) => {
                const p = all.find((x) => x.id === e.target.value)
                if (p) setCur({ ...p })
              }}
            >
              {changed && <option value="">{basis ? `${basis.name} (changed)` : 'Your own settings'}</option>}
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {EXPORT_PRESETS.filter((p) => (p.group || 'General') === g).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
              {mine.length > 0 && (
                <optgroup label="My presets">
                  {mine.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {basis?.what && !changed && <p className="muted small export-note">{basis.what}</p>}

          <label className="export-row">
            <span>Format</span>
            <select value={cur.format} onChange={(e) => set({ format: e.target.value as ExportPreset['format'] })} title={format.what}>
              {FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {out.video && (
            <>
              <label className="export-row">
                <span>Size</span>
                <select
                  value={sizeKey}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v === 'seq') set({ width: undefined, height: undefined })
                    else if (v === 'custom') set({ width: out.width, height: out.height })
                    else {
                      const s = SIZES.find((x) => `${x.w}x${x.h}` === v)!
                      set({ width: s.w, height: s.h })
                    }
                  }}
                >
                  <option value="seq">
                    Same as the sequence ({cur.id === 'review' ? `half: ${out.width} × ${out.height}` : `${seq.width} × ${seq.height}`})
                  </option>
                  {SIZES.map((s) => (
                    <option key={s.name} value={`${s.w}x${s.h}`}>
                      {s.name}
                    </option>
                  ))}
                  <option value="custom">Other…</option>
                </select>
              </label>
              {sizeKey === 'custom' && (
                <div className="export-row">
                  <span />
                  <span className="export-wh">
                    <input type="number" min={16} max={8192} step={2} value={cur.width || out.width} onChange={(e) => set({ width: Number(e.target.value) || out.width, height: cur.height || out.height })} /> ×{' '}
                    <input type="number" min={16} max={8192} step={2} value={cur.height || out.height} onChange={(e) => set({ height: Number(e.target.value) || out.height, width: cur.width || out.width })} /> pixels
                  </span>
                </div>
              )}
              {out.reshape && (
                <label className="export-row">
                  <span>Shape</span>
                  <select value={out.fit} onChange={(e) => set({ fit: e.target.value as ExportPreset['fit'] })} title={FIT_MODES.find((m) => m.id === out.fit)?.what}>
                    {FIT_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="export-row">
                <span>Frame rate</span>
                <select value={cur.fps ? String(cur.fps) : ''} onChange={(e) => set({ fps: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Same as the sequence ({Math.round(seq.fps * 1000) / 1000} fps)</option>
                  {FRAME_RATES.map((f) => (
                    <option key={f} value={f}>
                      {f} fps
                    </option>
                  ))}
                </select>
              </label>
              {out.format !== 'prores' && (
                <label className="export-row">
                  <span>Quality</span>
                  <select value={cur.quality || 'high'} onChange={(e) => set({ quality: e.target.value as ExportPreset['quality'] })} title={QUALITIES.find((q) => q.id === (cur.quality || 'high'))?.what}>
                    {QUALITIES.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}: {q.what}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <MadeBy formats={[out.format]} disabled={progress !== null} />
            </>
          )}
          <label className="export-row" title="LUFS is how loud the whole video sounds. Instagram, TikTok and YouTube turn everything to about -14, so a quieter video sounds weak next to others.">
            <span>Loudness</span>
            <select value={out.loudness === null ? '' : String(out.loudness)} onChange={(e) => set({ loudness: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Leave as mixed</option>
              {LOUDNESS_TARGETS.map((t) => (
                <option key={t.lufs} value={t.lufs}>
                  Bring to {t.name}
                </option>
              ))}
            </select>
            <button onClick={measure} title="Measure how loud the mix is now">
              Measure
            </button>
          </label>
          {mix && <p className="muted small export-note">{mix}</p>}
        </div>
        {out.video && (
          <div className="export-side">
            <FitPreview out={out} seqW={seq.width} seqH={seq.height} />
            <span className="muted small">
              {out.width} × {out.height}
              {out.reshape ? ' · another shape than your sequence' : out.resize ? ' · scaled' : ''}
            </span>
          </div>
        )}
      </div>

      {rangeChoice}
      {out.video && srtTick}
      <p className="export-summary">{summary}</p>
      {progress !== null && (
        <div className="progress">
          <div style={{ width: `${progress * 100}%` }} />
          <span>{Math.round(progress * 100)}%</span>
        </div>
      )}
      {done && (
        <p className="ok">
          Exported: <b>{done}</b> <button onClick={() => window.api.showItem(done)}>Show</button>
        </p>
      )}
      {done && byDone && <p className="muted small export-by">{byDone}</p>}
      {done && srtDone && (
        <p className="ok export-srt-done">
          Captions file: <b>{srtDone}</b>
        </p>
      )}
      {done && loudDone && <p className="muted small">{loudDone}</p>}
      {error && <pre className="warn small pre">{error}</pre>}
      <div className="modal-foot">
        {saving !== null ? (
          <span className="export-save">
            <input
              autoFocus
              placeholder="Name for your preset"
              value={saving}
              onChange={(e) => setSaving(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setSaving(null)}
            />
            <button
              disabled={!saving.trim()}
              onClick={async () => {
                try {
                  const r = await saveExportPreset({ ...cur, name: saving.trim() })
                  const saved = getState().exportPresets.find((p) => p.id === r.id)
                  if (saved) setCur({ ...saved })
                  setSaving(null)
                  setError('')
                } catch (e) {
                  setError((e as Error).message)
                }
              }}
            >
              Save
            </button>
            <button onClick={() => setSaving(null)}>Cancel</button>
          </span>
        ) : (
          <>
            {basis?.mine && !changed && (
              <button
                title="Remove this preset of yours"
                onClick={async () => {
                  await deleteExportPreset({ name: basis.name })
                  setCur({ ...EXPORT_PRESETS[0] })
                }}
              >
                Delete preset
              </button>
            )}
            <button title="Keep these settings as a preset of your own, for every project" onClick={() => setSaving(basis?.mine ? basis.name : '')}>
              Save as my preset…
            </button>
          </>
        )}
        <span className="grow" />
        {progress !== null ? (
          <button onClick={() => window.api.cancelExport()}>Cancel</button>
        ) : (
          <button className="primary" onClick={go}>
            Export…
          </button>
        )}
      </div>
        </>
      )}
    </Modal>
  )
}
