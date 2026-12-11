import { useMemo, useState } from 'react'
import { colorFilterCss } from '../../../shared/project'
import { allVideoStyles, partsOf, STYLE_PARTS, styleEffect, StyleEffect, StylePart, styleParts, VideoStyle } from '../../../shared/video-styles'
import { applyVideoStyle, deleteVideoStyle, saveVideoStyle } from '../actions'
import { setState, useStore } from '../store'
import { Modal } from './Dialogs'

// Styles: the look of a whole video as one package (shared/video-styles.ts). Pick one, see in words
// what it would change on THIS video, and put it on in one step; or save this video's look as a
// style of your own. Everything a style sets stays editable, and one undo takes it off.
const close = () => setState({ dialog: null })
const clean = (e: unknown) => String((e as Error)?.message || e)

// A small picture of a style: a stand-in scene with the style's color, a title and a caption in its
// looks. It is a sketch (drawn with the page's own text), not a frame of the video.
function Sample({ s }: { s: VideoStyle }) {
  const c = s.color
  const t = s.title
  const cap = s.captions
  const warm = c?.temperature || 0
  const stroke = (px: number, color: string) => (px > 0 ? { WebkitTextStroke: `${px}px ${color}`, paintOrder: 'stroke fill' as const } : {})
  const words = ['what', 'you', 'say']
  return (
    <div className="style-prev">
      <div className="style-scene" style={{ filter: colorFilterCss(c) || undefined }}>
        <span className="sun" />
        <span className="hill a" />
        <span className="hill b" />
        {warm !== 0 && <span className="warm" style={{ background: warm > 0 ? `rgba(255,150,40,${Math.min(0.5, warm * 1.6)})` : `rgba(60,140,255,${Math.min(0.5, -warm * 1.6)})` }} />}
      </div>
      {t && (
        <span
          className="style-title"
          style={{
            fontFamily: `"${t.font}", "Segoe UI", Arial, sans-serif`,
            color: t.color,
            fontWeight: t.bold ? 700 : 400,
            fontStyle: t.italic ? 'italic' : 'normal',
            textShadow: t.shadow ? '0 2px 4px #000c' : 'none',
            background: t.box ? `${t.boxColor}${Math.round(t.boxOpacity * 255).toString(16).padStart(2, '0')}` : 'transparent',
            ...stroke(t.outline ? Math.max(1, t.outline / 4) : 0, t.outlineColor)
          }}
        >
          Your title
        </span>
      )}
      {cap && (
        <span
          className="style-cap"
          style={{
            fontFamily: `"${cap.font}", "Segoe UI", Arial, sans-serif`,
            color: cap.color,
            fontSize: Math.max(9, Math.min(17, cap.size * 2.4)),
            fontWeight: cap.bold ? 700 : 400,
            fontStyle: cap.italic ? 'italic' : 'normal',
            textTransform: cap.uppercase ? 'uppercase' : 'none',
            textShadow: cap.shadow ? '0 1px 3px #000c' : 'none',
            background: cap.box ? `${cap.boxColor}${Math.round(cap.boxOpacity * 255).toString(16).padStart(2, '0')}` : 'transparent',
            ...stroke(cap.outline ? Math.max(1, cap.outline / 4) : 0, cap.outlineColor)
          }}
        >
          {cap.maxChars <= 1
            ? 'say'
            : words.map((w, i) => (
                <span key={w} style={cap.highlight && i === 1 ? { color: cap.highlightColor } : undefined}>
                  {w}{' '}
                </span>
              ))}
        </span>
      )}
    </div>
  )
}

// what one part would do on this video, in a few words
function onThisVideo(part: StylePart, e: StyleEffect, s: VideoStyle): string {
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  if (part === 'captions') return 'the look of the captions'
  if (part === 'titles') return e.titles ? n(e.titles, 'title') : 'no titles on the timeline yet'
  if (part === 'motion') return e.motion || e.motionLong ? `${n(e.motion, 'title')}${e.motionLong ? `, ${e.motionLong} too long for it` : ''}` : 'no titles on the timeline yet'
  if (part === 'transitions') return e.transitions ? n(e.transitions, 'transition') : 'no transitions yet (plain cuts stay plain cuts)'
  return e.color ? 'one layer over the whole video' : `no footage on the timeline yet${s.color ? '' : ''}`
}

export function StylesDialog() {
  const own = useStore((s) => s.videoStyles)
  const project = useStore((s) => s.project)
  const styles = useMemo(() => allVideoStyles(own), [own])
  const inUse = project.clips.find((c) => c.fromStyle)?.fromStyle
  const [sel, setSel] = useState<string>(() => inUse && styles.some((s) => s.name === inUse) ? inUse : styles[0].name)
  const [off, setOff] = useState<StylePart[]>([]) // the parts that were unticked
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const style = styles.find((s) => s.name === sel) || styles[0]
  const effect = useMemo(() => styleEffect(project, style), [project, style])
  const has = partsOf(style)
  const on = has.filter((p) => !off.includes(p))
  const taken = own.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
  const run = (f: () => void) => {
    setError('')
    setSaved('')
    try {
      f()
    } catch (e) {
      setError(clean(e))
    }
  }
  return (
    <Modal title="Styles: the look of the whole video" onClose={close}>
      <p className="muted small styles-why">
        A style sets the captions, the titles, how titles come in, the transitions and the color together. Everything it sets stays yours to change
        afterwards, and Ctrl+Z takes the whole style off again.
      </p>
      <div className="styles-grid">
        {styles.map((s) => (
          <button key={s.name} className={`style-card ${s.name === style.name ? 'on' : ''}`} data-style={s.name} onClick={() => (setSel(s.name), setOff([]), setError(''), setSaved(''))}>
            <Sample s={s} />
            <span className="style-name">
              {s.name}
              {!s.builtin && <span className="tag">yours</span>}
              {inUse === s.name && <span className="tag ok">on this video</span>}
            </span>
          </button>
        ))}
      </div>
      <div className="style-detail">
        <div className="style-what">
          <b>{style.name}.</b> {style.what || 'A style of your own.'}
        </div>
        {styleParts(style).map((p) => (
          <label key={p.part} className="style-part" data-part={p.part}>
            <input type="checkbox" checked={!off.includes(p.part)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== p.part) : [...off, p.part])} />
            <span className="part-name">{p.name}</span>
            <span className="part-what">{p.what}</span>
            <span className="part-here">{onThisVideo(p.part, effect, style)}</span>
          </label>
        ))}
        {has.length < STYLE_PARTS.length && (
          <div className="muted small">
            This style leaves alone: {STYLE_PARTS.filter((p) => !has.includes(p.id)).map((p) => p.name.toLowerCase()).join(', ')}.
          </div>
        )}
        {effect.titlesLocked > 0 && <div className="muted small">Titles on a locked track are left alone ({effect.titlesLocked}).</div>}
        <div className="modal-foot">
          {!style.builtin && (
            <button
              className="x"
              title="Delete this style of yours. Videos that use it stay as they are."
              onClick={() => {
                if (!confirm(`Delete your style “${style.name}”?`)) return
                run(() => {
                  deleteVideoStyle(style.name)
                  setSel(allVideoStyles(own.filter((x) => x.name !== style.name))[0].name)
                })
              }}
            >
              Delete this style
            </button>
          )}
          <span className="grow" />
          <button
            className="primary"
            disabled={!on.length}
            onClick={() =>
              run(() => {
                applyVideoStyle({ style: style.name, parts: on })
                close()
              })
            }
          >
            Use this style
          </button>
        </div>
      </div>
      <div className="style-save">
        <span>Save this video’s look as a style of your own:</span>
        <input
          value={name}
          placeholder="A name, like: My channel"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button
          disabled={!name.trim()}
          title="Takes the captions, the look most titles have, a title animation, a transition and the color as they are in this video now."
          onClick={() =>
            run(() => {
              if (taken && !confirm(`You already have a style called “${taken.name}”. Save over it?`)) return
              const r = saveVideoStyle({ name, replace: !!taken })
              setSaved(`Saved “${r.name}” with: ${r.parts.map((p) => p.name.toLowerCase()).join(', ')}.`)
              setSel(r.name)
              setOff([])
              setName('')
            })
          }
        >
          {taken ? 'Save over it' : 'Save'}
        </button>
      </div>
      {saved && <div className="style-saved">{saved}</div>}
      {error && <div className="error">{error}</div>}
      <p className="muted small">
        Your own styles are kept with the editor on this computer (the file video-styles.json in its user folder), so every video can use them. The
        color of a style goes on as one layer named “Style color” above the footage: delete that layer to take the color off, or change it like any
        adjustment layer.
      </p>
    </Modal>
  )
}
