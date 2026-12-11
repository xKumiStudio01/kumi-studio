import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_FILLERS, fillerRanges, findPhrase, pauseRanges, scriptTokens, Token, tokenRange } from '../../../shared/transcript'
import { cutTime, removeFillers, tightenPauses, transcribeMedia } from '../actions'
import { engine } from '../engine'
import { getPlayhead, setState, usePlayhead, useStore } from '../store'
import { formatTC } from '../time'

// Marks the word being spoken. It works on the page directly so playback does not redraw every word.
function NowMarker({ tokens, box }: { tokens: Token[]; box: React.RefObject<HTMLDivElement | null> }) {
  const { time, playing } = usePlayhead()
  const last = useRef<Element | null>(null)
  useEffect(() => {
    let i = -1
    for (let k = 0; k < tokens.length; k++) {
      if (tokens[k].start > time) break
      if (time < tokens[k].end) i = k
    }
    const el = i >= 0 ? box.current?.querySelector(`[data-i="${i}"]`) || null : null
    if (el === last.current) return
    last.current?.classList.remove('now')
    el?.classList.add('now')
    last.current = el
    if (el && playing) el.scrollIntoView({ block: 'nearest' })
  }, [time, playing, tokens, box])
  return null
}

const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${s.toFixed(1)}s`)

// Editing by transcript: the words that are spoken on the timeline. Select words and press Delete
// to cut them out of the video; one click removes "um"s or tightens the pauses.
export function TranscriptPanel() {
  const project = useStore((s) => s.project)
  const speech = useStore((s) => s.speech)
  const clipSelection = useStore((s) => s.selection)
  const [engineInfo, setEngineInfo] = useState<{ ok: boolean; model: string; folder: string } | null>(null)
  const [error, setError] = useState('')
  const [sel, setSel] = useState<{ a: number; b: number } | null>(null)
  const [find, setFind] = useState('')
  const [hitAt, setHitAt] = useState(0)
  const [fillers, setFillers] = useState(DEFAULT_FILLERS.slice(0, 5).join(', '))
  const [longer, setLonger] = useState(0.75)
  const dragging = useRef(false)
  const box = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    window.api.speechEngine().then(setEngineInfo)
  }, [])

  const tokens = useMemo(() => scriptTokens(project), [project])
  const fps = project.settings.fps
  const onTimeline = new Set(project.clips.map((c) => c.mediaId))
  const withSound = project.media.filter((m) => m.hasAudio && onTimeline.has(m.id))
  const missing = withSound.filter((m) => !project.transcripts?.[m.id])
  const hasAny = Object.keys(project.transcripts || {}).length > 0
  const lockedTracks = project.tracks.filter((t) => t.locked).map((t) => t.name)

  // the picked words stop meaning anything once the timeline changes
  useEffect(() => setSel(null), [tokens])
  // picking clips on the timeline lets go of the picked words (so Delete is never ambiguous)
  useEffect(() => {
    if (clipSelection.length) setSel(null)
  }, [clipSelection])
  const range = sel ? tokenRange(tokens, sel.a, sel.b) : null
  useEffect(() => {
    setState({ cutPreview: range ? [range] : [] })
  }, [range?.start, range?.end])
  useEffect(() => () => setState({ cutPreview: [] }), [])
  useEffect(() => {
    const up = () => (dragging.current = false)
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [])

  const fillerList = fillers.split(',').map((f) => f.trim()).filter(Boolean)
  const fillerHits = useMemo(() => fillerRanges(tokens, fillerList.length ? fillerList : DEFAULT_FILLERS), [tokens, fillers])
  const pauses = useMemo(() => pauseRanges(tokens, longer, 0.35), [tokens, longer])
  const hits = useMemo(() => findPhrase(tokens, find), [tokens, find])
  const hitSet = useMemo(() => {
    const s = new Set<number>()
    for (const h of hits) for (let i = h.from; i <= h.to; i++) s.add(i)
    return s
  }, [hits])
  const lo = sel ? Math.min(sel.a, sel.b) : -1
  const hi = sel ? Math.max(sel.a, sel.b) : -1
  const pickedWords = sel ? tokens.slice(lo, hi + 1).filter((t) => t.kind === 'word').length : 0

  async function run() {
    setError('')
    try {
      await transcribeMedia({ captions: false })
    } catch (e) {
      setError(String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }
  function cutPicked() {
    if (!range) return
    cutTime([range], pickedWords ? `${pickedWords} word${pickedWords > 1 ? 's' : ''} removed` : 'Pause removed')
    setSel(null)
  }
  function down(e: React.MouseEvent, i: number) {
    e.preventDefault() // keep the browser's own text highlight out of it
    box.current?.focus()
    if (e.shiftKey && sel) setSel({ a: sel.a, b: i })
    else {
      setSel({ a: i, b: i })
      engine.pause()
      engine.seek(tokens[i].at)
    }
    dragging.current = true
    if (clipSelection.length) setState({ selection: [] })
  }
  function nextHit(dir: 1 | -1) {
    if (!hits.length) return
    const n = (hitAt + dir + hits.length) % hits.length
    setHitAt(n)
    const h = hits[n]
    setSel({ a: h.from, b: h.to })
    engine.seek(tokens[h.from].at)
    box.current?.querySelector(`[data-i="${h.from}"]`)?.scrollIntoView({ block: 'center' })
  }

  if (engineInfo && !engineInfo.ok) {
    return (
      <div className="script">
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

  // group the tokens into one block per clip
  const blocks: { clip: string; from: number; to: number }[] = []
  tokens.forEach((t, i) => {
    const b = blocks[blocks.length - 1]
    if (b && b.clip === t.clip) b.to = i
    else blocks.push({ clip: t.clip, from: i, to: i })
  })
  const mediaName = (clipId: string) => {
    const c = project.clips.find((x) => x.id === clipId)
    return project.media.find((m) => m.id === c?.mediaId)?.name || ''
  }

  return (
    <div className="script">
      <div className="script-tools">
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
            {withSound.length === 0 && <div className="empty">Put a clip with talking on the timeline, then come back here to edit it by its words.</div>}
            {missing.length > 0 && (
              <button className="primary" onClick={run}>
                {hasAny ? `Transcribe ${missing.length} new clip${missing.length > 1 ? 's' : ''}` : 'Transcribe the audio'}
              </button>
            )}
            {!hasAny && withSound.length > 0 && (
              <p className="muted small">
                The editor listens to the clips on the timeline (on this PC, nothing is uploaded) and writes out every word. Then you cut the video by deleting
                words.
              </p>
            )}
          </>
        )}
        {error && <p className="warn small">{error}</p>}

        {tokens.length > 0 && (
          <>
            <div className="cap-row">
              <button
                disabled={!fillerHits.ranges.length}
                onClick={() => removeFillers({ words: fillerList })}
                title={fillerHits.found.length ? `Found: ${fillerHits.found.join(', ')}` : 'None of these words are said on the timeline'}
              >
                Remove filler words ({fillerHits.found.length})
              </button>
              <input
                type="text"
                value={fillers}
                onChange={(e) => setFillers(e.target.value)}
                title="The words to take out, separated by commas. Phrases work too: you know, kind of"
              />
            </div>
            <div className="cap-row">
              <button disabled={!pauses.ranges.length} onClick={() => tightenPauses({ longerThan: longer })} title="Shortens every silent pause to about a third of a second">
                Tighten pauses ({pauses.ranges.length}
                {pauses.saved >= 0.05 ? `, saves ${fmt(pauses.saved)}` : ''})
              </button>
              <label className="muted small" title="Only pauses longer than this are shortened">
                longer than{' '}
                <select value={longer} onChange={(e) => setLonger(Number(e.target.value))}>
                  {[0.5, 0.75, 1, 1.5, 2, 3].map((v) => (
                    <option key={v} value={v}>
                      {v}s
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="cap-row">
              <input
                type="text"
                placeholder="Find words…"
                value={find}
                onChange={(e) => {
                  setFind(e.target.value)
                  setHitAt(-1)
                }}
                onKeyDown={(e) => e.key === 'Enter' && nextHit(e.shiftKey ? -1 : 1)}
              />
              {find.trim() && (
                <>
                  <span className="muted small">{hits.length ? `${Math.max(1, hitAt + 1)} of ${hits.length}` : 'not said'}</span>
                  <button disabled={!hits.length} onClick={() => nextHit(1)} title="Next (Enter)">
                    ↓
                  </button>
                </>
              )}
            </div>
            <div className={`script-pick ${sel ? 'on' : ''}`}>
              {sel && range ? (
                <>
                  <span>
                    {pickedWords ? `${pickedWords} word${pickedWords > 1 ? 's' : ''}` : 'Pause'} · {fmt(range.end - range.start)}
                  </span>
                  <button
                    onClick={() => {
                      engine.seek(Math.max(0, range.start))
                      engine.play()
                      const stop = () => {
                        if (getPlayhead().time >= range.end || !getPlayhead().playing) engine.pause()
                        else requestAnimationFrame(stop)
                      }
                      requestAnimationFrame(stop)
                    }}
                    title="Play just the part you picked"
                  >
                    ▶ Hear it
                  </button>
                  <button className="danger" onClick={cutPicked} title="Cut this out of the video (Delete)">
                    Cut it out
                  </button>
                </>
              ) : (
                <span className="muted small">Drag across words (or click, then Shift+click), then press Delete to cut them out of the video.</span>
              )}
            </div>
          </>
        )}
      </div>

      <div
        className="script-body"
        ref={box}
        tabIndex={0}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) setSel(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            // never let Delete fall through to the timeline's clips from here
            e.stopPropagation()
            e.nativeEvent.stopImmediatePropagation()
            e.preventDefault()
            cutPicked()
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            setSel(null)
          }
        }}
      >
        <NowMarker tokens={tokens} box={box} />
        {hasAny && tokens.length === 0 && !speech && <div className="empty">No spoken words on the timeline (or the audio track is muted).</div>}
        {blocks.map((b) => (
          <div className="script-block" key={`${b.clip}:${b.from}`}>
            <div className="script-head" onClick={() => engine.seek(tokens[b.from].at)} title="Go to this clip">
              <span className="tc">{formatTC(tokens[b.from].start, fps).slice(3)}</span> {mediaName(b.clip)}
            </div>
            <p>
              {tokens.slice(b.from, b.to + 1).map((t, k) => {
                const i = b.from + k
                const cls = `${t.kind === 'pause' ? `pause ${t.quiet ? '' : 'sound'}` : 'word'} ${i >= lo && i <= hi ? 'picked' : ''} ${hitSet.has(i) ? 'hit' : ''}`
                return (
                  <span
                    key={i}
                    data-i={i}
                    className={cls}
                    onMouseDown={(e) => down(e, i)}
                    onMouseEnter={() => dragging.current && sel && setSel({ a: sel.a, b: i })}
                    title={t.kind === 'pause' ? (t.quiet ? 'A silent pause' : 'No words here, but there is sound (music or action). Not touched by Tighten pauses.') : undefined}
                  >
                    {t.kind === 'pause' ? `${t.quiet ? '···' : '♪'} ${(t.end - t.start).toFixed(1)}s` : t.w}
                  </span>
                )
              })}
            </p>
          </div>
        ))}
        {tokens.length > 0 && (
          <p className="muted small">
            Cuts go through every track and close the gap. Lock a track (a music bed, for example) to keep it out of the cuts
            {lockedTracks.length ? ` — locked now: ${lockedTracks.join(', ')}` : ''}. Ctrl+Z undoes a cut.
          </p>
        )}
      </div>
    </div>
  )
}
