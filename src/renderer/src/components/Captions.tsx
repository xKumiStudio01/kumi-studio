import { useEffect, useMemo, useRef, useState } from 'react'
import { captionCues, Cue } from '../../../shared/captions'
import { CAPTION_STYLES, CaptionStyle, Project, rangeOf } from '../../../shared/project'
import { SUBTITLE_FORMATS, SUBTITLE_LINES, subtitleCues, SubtitleFormat, SubtitleLines, suggestedLines } from '../../../shared/subtitles'
import { exportCaptions, joinCueWithNext, replaceInCaptions, setCaptions, setCueText, splitCue, transcribeMedia } from '../actions'
import { engine } from '../engine'
import { commit, getState, setLive, usePlayhead, useStore } from '../store'
import { formatTC } from '../time'
import { Looks } from './Looks'
import { SectionHead } from './Section'

function CueRow({ cue, fps, now, canJoin }: { cue: Cue; fps: number; now: boolean; canJoin: boolean }) {
  const text = cue.words.map((w) => w.w).join(' ')
  const [draft, setDraft] = useState(text)
  useEffect(() => setDraft(text), [text])
  const save = () => {
    if (draft.trim() !== text) setCueText(cue, draft)
  }
  return (
    <div className={`cue ${now ? 'now' : ''}`}>
      <span className="tc" title="Go to this caption" onClick={() => engine.seek(cue.start)}>
        {formatTC(cue.start, fps).slice(3)}
      </span>
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => engine.seek(cue.start)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            // split the caption where the cursor is
            const at = draft.slice(0, e.currentTarget.selectionStart ?? 0).trim().split(/\s+/).filter(Boolean).length
            if (draft.trim() !== text) save()
            else splitCue(cue, at)
          } else if (e.key === 'Enter') {
            save()
            e.currentTarget.blur()
          } else if (e.key === 'Escape') setDraft(text)
        }}
      />
      <button className="join" disabled={!canJoin} title="Join with the caption after this one" onClick={() => joinCueWithNext(cue)}>
        ⤵
      </button>
    </div>
  )
}

// The captions as a file of their own (.srt and the like), to upload with the video.
const remembered = (key: string) => {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* not remembered, no harm */
  }
}
function CaptionFile() {
  const project = useStore((s) => s.project)
  const file = useStore((s) => s.file)
  const range = rangeOf(project)
  const [format, setFormat] = useState<SubtitleFormat>(() => (SUBTITLE_FORMATS.find((f) => f.id === remembered('vedit-srt-format'))?.id || 'srt') as SubtitleFormat)
  const [lines, setLines] = useState<SubtitleLines | ''>(() => (SUBTITLE_LINES.find((l) => l.id === remembered('vedit-srt-lines'))?.id || '') as SubtitleLines | '')
  const [part, setPart] = useState<'all' | 'inout'>('all')
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const useLines = lines || suggestedLines(project)
  const useRange = part === 'inout' && range ? range : null
  const count = subtitleCues(project, { lines: useLines, range: useRange }).length

  async function go() {
    setError('')
    setDone('')
    const dir = file ? file.replace(/[\\/][^\\/]*$/, '') : ''
    const picked = await window.api.pickExportPath(`${dir ? dir + '\\Exports\\' : ''}${project.name}${useRange ? ' (In-Out)' : ''}.${format}`, format)
    if (!picked) return
    try {
      const r = await exportCaptions({ path: picked, format, lines: useLines, range: useRange ? 'inout' : 'all' })
      setDone(r.path)
    } catch (e) {
      setError(String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  return (
    <div className="cap-file">
      <div className="cap-row">
        <select
          value={format}
          title={SUBTITLE_FORMATS.find((f) => f.id === format)?.what}
          onChange={(e) => {
            setFormat(e.target.value as SubtitleFormat)
            remember('vedit-srt-format', e.target.value)
          }}
        >
          {SUBTITLE_FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} (.{f.id})
            </option>
          ))}
        </select>
        <select
          value={useLines}
          title={SUBTITLE_LINES.find((l) => l.id === useLines)?.what}
          onChange={(e) => {
            setLines(e.target.value as SubtitleLines)
            remember('vedit-srt-lines', e.target.value)
          }}
        >
          {SUBTITLE_LINES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      {range && (
        <div className="cap-row">
          <label>
            <input type="radio" checked={part === 'all'} onChange={() => setPart('all')} /> Whole sequence
          </label>
          <label title="Only the captions between In and Out, with their times counted from In: it fits a video exported from In to Out.">
            <input type="radio" checked={part === 'inout'} onChange={() => setPart('inout')} /> In to Out
          </label>
        </div>
      )}
      <div className="cap-row">
        <button className="cap-save" disabled={!count} onClick={go}>
          Save {count} caption{count === 1 ? '' : 's'} as a file…
        </button>
      </div>
      {done && (
        <p className="ok small cap-file-done">
          Saved: {done} <button onClick={() => window.api.showItem(done)}>Show</button>
        </p>
      )}
      {error && <p className="warn small">{error}</p>}
      <p className="muted small">
        Upload this file together with the video (YouTube, Facebook, LinkedIn) and viewers can switch the captions on and off there. Facebook wants its name to end in <b>.en_US.srt</b>. If you upload
        captions this way, untick <b>Show captions</b> above, or they show twice. The Export window can also save this file next to the video for you.
      </p>
    </div>
  )
}

// Captions: transcribe the audio on this PC, pick a style, fix words. Captions follow your cuts.
export function CaptionsPanel() {
  const project = useStore((s) => s.project)
  const speech = useStore((s) => s.speech)
  const { time } = usePlayhead()
  const [engineInfo, setEngineInfo] = useState<{ ok: boolean; model: string; folder: string } | null>(null)
  const [error, setError] = useState('')
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [found, setFound] = useState<number | null>(null)
  const before = useRef<Project | null>(null)

  useEffect(() => {
    window.api.speechEngine().then(setEngineInfo)
  }, [])

  const cues = useMemo(() => captionCues(project), [project])
  const cap = project.captions
  const style = cap?.style || CAPTION_STYLES[0]
  const fps = project.settings.fps
  const onTimeline = new Set(project.clips.map((c) => c.mediaId))
  const withSound = project.media.filter((m) => m.hasAudio && onTimeline.has(m.id))
  const missing = withSound.filter((m) => !project.transcripts?.[m.id])
  const hasAny = Object.keys(project.transcripts || {}).length > 0

  async function run(redo: boolean) {
    setError('')
    try {
      await transcribeMedia({ redo })
    } catch (e) {
      setError(String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  // live style changes: one undo step per drag
  const live = (patch: Partial<CaptionStyle>) => {
    if (!cap) return
    if (!before.current) before.current = getState().project
    const p = getState().project
    setLive({ ...p, captions: { ...p.captions!, style: { ...p.captions!.style, ...patch } } })
  }
  const finish = () => {
    const start = before.current
    before.current = null
    if (start && getState().project !== start) commit(getState().project, start)
  }
  const slider = (label: string, key: 'size' | 'y' | 'maxChars' | 'outline', min: number, max: number, step: number, show: string) => (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={style[key]}
        onChange={(e) => live({ [key]: Number(e.target.value) })}
        onPointerUp={(e) => {
          finish()
          e.currentTarget.blur()
        }}
        onBlur={finish}
      />
      <span className="val">{show}</span>
    </label>
  )

  if (engineInfo && !engineInfo.ok) {
    return (
      <div className="captions">
        <div className="empty">
          The speech engine is not in this copy of the editor. It is a folder named <b>whisper</b> that belongs here:
          <br />
          <b>{engineInfo.folder}</b>
          <br />
          Copy that folder from a copy of the editor where speech to text works, then open this tab again.
        </div>
      </div>
    )
  }

  return (
    <div className="captions">
      {speech ? (
        <>
          <div className="progress">
            <div style={{ width: `${speech.fraction * 100}%` }} />
            <span>
              Listening to {speech.name} ({speech.done + 1} of {speech.total}) · {Math.round(speech.fraction * 100)}%
            </span>
          </div>
          <button onClick={() => window.api.cancelTranscribe()}>Cancel</button>
        </>
      ) : (
        <>
          {withSound.length === 0 && <div className="empty">Put a clip with sound on the timeline, then come back here to caption it.</div>}
          {missing.length > 0 && (
            <button className="primary" onClick={() => run(false)}>
              {hasAny ? `Transcribe ${missing.length} new clip${missing.length > 1 ? 's' : ''}` : 'Make captions from the audio'}
            </button>
          )}
          {!hasAny && withSound.length > 0 && (
            <p className="muted small">
              Runs on this PC, nothing is uploaded. Usually takes well under the clip's length (longer for footage on a network drive). Captions then follow
              your cuts on their own.
            </p>
          )}
        </>
      )}
      {error && <p className="warn small">{error}</p>}

      <SectionHead>Names and words to get right</SectionHead>
      <div className="cap-row">
        <input
          type="text"
          defaultValue={cap?.vocab || ''}
          key={cap?.vocab || ''}
          placeholder="Northside Coffee, espresso, B-roll …"
          title="Product names, people and jargon. The speech engine uses these as a hint. Change it, then transcribe again."
          onBlur={(e) => {
            if (e.target.value !== (cap?.vocab || '')) setCaptions({ vocab: e.target.value, on: cap?.on ?? false })
          }}
        />
        {hasAny && !speech && (
          <button onClick={() => run(true)} title="Listen again to every clip on the timeline (your word fixes are replaced)">
            Redo
          </button>
        )}
      </div>

      {cap && hasAny && (
        <>
          <div className="cap-row">
            <label>
              <input type="checkbox" checked={cap.on} onChange={(e) => setCaptions({ on: e.target.checked })} /> Show captions
            </label>
          </div>
          <SectionHead id="caption styles">Styles</SectionHead>
          <Looks kind="captions" current={style.name} />
          {slider('Size', 'size', 1.5, 14, 0.1, style.size.toFixed(1))}
          {slider('Up / down', 'y', 0.05, 0.95, 0.005, `${Math.round(style.y * 100)}%`)}
          {slider('Length', 'maxChars', 1, 60, 1, style.maxChars <= 1 ? '1 word' : `${style.maxChars}`)}
          {slider('Outline', 'outline', 0, 30, 0.5, style.outline ? `${style.outline}` : 'off')}
          <div className="cap-row">
            <input type="color" value={style.color} title="Text color" onChange={(e) => live({ color: e.target.value })} onBlur={finish} />
            <label>
              <input type="checkbox" checked={style.highlight} onChange={(e) => setCaptions({ style: { highlight: e.target.checked } })} /> Highlight the
              spoken word
            </label>
            {style.highlight && (
              <input type="color" value={style.highlightColor} title="Highlight color" onChange={(e) => live({ highlightColor: e.target.value })} onBlur={finish} />
            )}
          </div>
          <div className="cap-row">
            <label>
              <input type="checkbox" checked={style.uppercase} onChange={(e) => setCaptions({ style: { uppercase: e.target.checked } })} /> ALL CAPS
            </label>
            <label>
              <input type="checkbox" checked={style.box} onChange={(e) => setCaptions({ style: { box: e.target.checked } })} /> Box
            </label>
            <label>
              <input type="checkbox" checked={style.shadow} onChange={(e) => setCaptions({ style: { shadow: e.target.checked } })} /> Shadow
            </label>
          </div>

          <SectionHead>Fix a word everywhere</SectionHead>
          <div className="cap-row">
            <input type="text" placeholder="heard as…" value={find} onChange={(e) => setFind(e.target.value)} />
            <input type="text" placeholder="should be…" value={replace} onChange={(e) => setReplace(e.target.value)} />
            <button disabled={!find.trim()} onClick={() => setFound(replaceInCaptions({ find, replace }))}>
              Replace
            </button>
          </div>
          {found !== null && <p className="muted small">{found ? `Replaced ${found} time${found > 1 ? 's' : ''}.` : 'Not found in the captions.'}</p>}

          <SectionHead>Captions as a file</SectionHead>
          <CaptionFile />

          <SectionHead id="captions on the timeline">Captions on the timeline ({cues.length})</SectionHead>
          {cues.length === 0 && <div className="empty">No spoken words on the timeline (or the audio track is muted).</div>}
          {cues.map((c, i) => (
            <CueRow
              key={`${c.words[0].mediaId}:${c.words[0].index}:${c.start.toFixed(3)}`}
              cue={c}
              fps={fps}
              now={time >= c.start && time < c.end}
              canJoin={cues[i + 1]?.clip === c.clip}
            />
          ))}
          <p className="muted small">
            Click a caption to jump to it and type to fix it; the caption keeps its timing. Ctrl+Enter splits it where the cursor is, ⤵ joins it with the next.
          </p>
          <p className="muted small">
            <b>Timing:</b> on the timeline's <b>CC</b> row, drag a caption to slide it, or drag its left or right edge to change when it starts or ends. Cut
            or move a clip and its captions move with it.
          </p>
        </>
      )}
    </div>
  )
}
