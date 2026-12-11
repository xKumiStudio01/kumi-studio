import { useEffect, useState } from 'react'
import { allGuides, AppArea, Guide, GUIDE_GROUPS, guideMisfit, guideShapes, Inset } from '../../../shared/guides'
import { deleteGuide, saveGuide, setGuides, toggleGuide } from '../actions'
import { setState, useStore } from '../store'

// Guides over the picture in the program monitor: title and action safe, thirds, the parts of an
// upright video that Reels, TikTok and Shorts cover with their own buttons, and what is cut off
// in another shape. They are only drawn here, on top of the picture: never exported.
const COLORS = ['#5fd0e6', '#ffd23f', '#ff7ab8', '#8fe0b8', '#c9a2ff', '#ffa25a']
const pct = (v: number) => `${Math.round(v * 100000) / 1000}%`
const tell = (work: () => unknown) => {
  try {
    const r = work()
    if (r instanceof Promise) r.catch((e) => setState({ status: String((e as Error).message || e) }))
  } catch (e) {
    setState({ status: String((e as Error).message || e) })
  }
}

// Drawn inside the <svg> that lies exactly over the picture (w, h: its size on screen, in pixels).
export function GuideLayer({ w, h }: { w: number; h: number }) {
  const on = useStore((s) => s.guidesOn)
  const chosen = useStore((s) => s.guides)
  const mine = useStore((s) => s.myGuides)
  const frame = useStore((s) => s.project.settings)
  if (!on) return null
  const showing = allGuides(mine).filter((g) => chosen.includes(g.id) && !guideMisfit(g, frame))
  if (!showing.length) return null
  const firstApp = showing.find((g) => g.app && guideShapes(g, frame).cover)
  return (
    <g className="guides-layer">
      {showing.map((g, n) => {
        const color = COLORS[n % COLORS.length]
        const { boxes, cover, lines, areas, sides } = guideShapes(g, frame)
        const labelsBefore = showing.slice(0, n).filter((x) => guideShapes(x, frame).cover).length
        return (
          <g key={g.id} data-guide={g.id} style={{ color }}>
            {cover && (
              <>
                {/* What is CUT OFF gets dark stripes. What an app only lies OVER is dimmed, with a sketch of the app's own buttons on it. */}
                {(!g.app || sides > 0) && (
                  <defs>
                    <pattern id={`guide-hatch-${g.id}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <line x1="0" y1="0" x2="0" y2="9" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.5" />
                    </pattern>
                  </defs>
                )}
                {/* An app whose layout was measured: only the parts it really covers are dimmed. Otherwise: the four edges. */}
                {(areas.length
                  ? areas.map((a) => [pct(a.x), pct(a.y), pct(a.w), pct(a.h)] as const)
                  : ([
                      ['0', '0', '100%', pct(cover[0])],
                      ['0', pct(1 - cover[2]), '100%', pct(cover[2])],
                      ['0', pct(cover[0]), pct(cover[3]), pct(1 - cover[0] - cover[2])],
                      [pct(1 - cover[1]), pct(cover[0]), pct(cover[1]), pct(1 - cover[0] - cover[2])]
                    ] as const)
                ).map(([x, y, bw, bh], i) => (
                  <g key={i}>
                    <rect className={g.app ? 'guide-shade guide-shade-app' : 'guide-shade'} x={x} y={y} width={bw} height={bh} />
                    {!g.app && <rect className="guide-hatch" x={x} y={y} width={bw} height={bh} fill={`url(#guide-hatch-${g.id})`} />}
                  </g>
                ))}
                {/* what a tall phone really cuts off at each side: striped, like every part that is cut */}
                {sides > 0 &&
                  [0, 1 - sides].map((x) => (
                    <g key={x}>
                      <rect className="guide-shade guide-cut" x={pct(x)} y="0" width={pct(sides)} height="100%" />
                      <rect className="guide-hatch" x={pct(x)} y="0" width={pct(sides)} height="100%" fill={`url(#guide-hatch-${g.id})`} />
                    </g>
                  ))}
                {g === firstApp && (areas.length ? <AreaSketch w={w} h={h} areas={areas} sides={sides} /> : <AppSketch w={w} h={h} cover={cover} />)}
                <rect className="guide-edge" x={pct(cover[3])} y={pct(cover[0])} width={pct(1 - cover[1] - cover[3])} height={pct(1 - cover[0] - cover[2])} />
                <text className="guide-name" x={pct(cover[3])} y={pct(1 - cover[2])} dx="5" dy={-6 - 13 * labelsBefore}>
                  {g.app ? (showing.filter((x) => x.app).length > 1 ? `Keep text in this box (${g.name.split(' (')[0]})` : 'Keep text in this box') : g.name}
                </text>
                {g.app && (
                  <text className="guide-name covered" x={pct(cover[3])} y={pct(1 - cover[2])} dx="5" dy={15 + 13 * showing.slice(0, n).filter((x) => x.app).length}>
                    {g.app}
                  </text>
                )}
              </>
            )}
            {boxes.map((b, i) => (
              <rect key={i} className="guide-edge solid" x={pct(b[3])} y={pct(b[0])} width={pct(1 - b[1] - b[3])} height={pct(1 - b[0] - b[2])} />
            ))}
            {lines.v.map((x) => (
              <line key={`v${x}`} className="guide-edge solid" x1={pct(x)} y1="0" x2={pct(x)} y2="100%" />
            ))}
            {lines.h.map((y) => (
              <line key={`h${y}`} className="guide-edge solid" x1="0" y1={pct(y)} x2="100%" y2={pct(y)} />
            ))}
          </g>
        )
      })}
    </g>
  )
}

// The same for an app whose layout was measured (Reels): each thing is sketched where it sits.
// The places are those of the screenshots the guide was measured on (see shared/guides.ts).
function AreaSketch({ w, h, areas, sides }: { w: number; h: number; areas: AppArea[]; sides: number }) {
  if (w < 60 || h < 100) return null
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const line = clamp(h * 0.009, 2.5, 6)
  const bar = (x: number, y: number, bw: number, key: string) => <rect key={key} className="guide-app" x={x} y={y - line / 2} width={Math.max(4, bw)} height={line} rx={line / 2} />
  const left = w * (sides + 0.035) // (text starts a little in from what the phone cuts off)
  return (
    <g className="guide-app-sketch">
      {areas.map((a) => {
        const top = a.y * h
        const ah = a.h * h
        if (a.part === 'top') {
          // the phone's own clock row takes the upper half; under it: back, two words, something to tap
          const y = top + ah * 0.8
          const r = clamp(ah * 0.14, 3, 8)
          return (
            <g key="top">
              {bar(left, y, w * 0.04, 'back')}
              {bar(w * 0.24, y, w * 0.14, 'w1')}
              {bar(w * 0.43, y, w * 0.2, 'w2')}
              <circle className="guide-app ring" cx={w * (1 - sides - 0.075)} cy={y} r={r} />
            </g>
          )
        }
        if (a.part === 'buttons') {
          // like, comment, share, send, save: five, each with its count under it
          const cx = (a.x + (a.w - sides) / 2) * w
          const r = clamp(Math.min(w * (a.w - sides) * 0.27, ah * 0.045), 3, 13)
          return (
            <g key="buttons">
              {[0, 1, 2, 3, 4].map((i) => {
                const cy = top + ah * (0.07 + i * 0.19)
                return (
                  <g key={i}>
                    <circle className="guide-app ring" cx={cx} cy={cy} r={r} />
                    {i < 4 && bar(cx - r * 0.9, cy + r + line * 1.6, r * 1.8, `n${i}`)}
                  </g>
                )
              })}
            </g>
          )
        }
        // the face, the name and Follow; under them the caption and one more line
        const face = clamp(ah * 0.14, 3.5, 12)
        const row = top + ah * 0.26
        const right = (a.x + a.w) * w - 6
        return (
          <g key="text">
            <circle className="guide-app" cx={left + face} cy={row} r={face} />
            {bar(left + face * 2 + 6, row, w * 0.2, 'name')}
            <rect className="guide-app ring" x={left + face * 2 + 12 + w * 0.2} y={row - face * 0.7} width={w * 0.13} height={face * 1.4} rx={face * 0.5} />
            {bar(left, top + ah * 0.6, Math.min(w * 0.6, right - left), 'c1')}
            {bar(left, top + ah * 0.82, Math.min(w * 0.42, right - left), 'c2')}
          </g>
        )
      })}
    </g>
  )
}

// A plain sketch of what a phone app lays over an upright video: a bar at the top, a column of
// round buttons down the right, and at the bottom a name, two lines of caption and the app's own
// row of buttons. Not any one app's real layout: it only shows WHY those parts are marked.
function AppSketch({ w, h, cover }: { w: number; h: number; cover: Inset }) {
  if (w < 60 || h < 100) return null
  const [t, r, b, l] = cover
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const line = clamp(h * 0.011, 2.5, 6) // how thick a "line of text" is drawn
  const dot = clamp(Math.min(w * r * 0.34, h * 0.024), 3, 13) // the round buttons
  const left = w * l + 4
  const top = h * (1 - b) // where the bottom part begins
  const bh = h * b
  const buttons = [0, 1, 2, 3].map((i) => top - dot * 1.6 - i * dot * 3.1).filter((y) => y > h * t + dot * 2)
  const face = clamp(bh * 0.075, 3.5, 11)
  const bar = (x: number, y: number, bw: number, key: string) => <rect key={key} className="guide-app" x={x} y={y - line / 2} width={Math.max(4, bw)} height={line} rx={line / 2} />
  const row = top + bh * 0.88
  return (
    <g className="guide-app-sketch">
      {/* the top bar: two words to switch between, something to search with */}
      {t > 0.03 && (
        <>
          {bar(w * 0.5 - w * 0.2, h * t * 0.58, w * 0.17, 't1')}
          {bar(w * 0.5 + w * 0.03, h * t * 0.58, w * 0.17, 't2')}
          <circle className="guide-app ring" cx={w * (1 - Math.max(r, 0.08) / 2)} cy={h * t * 0.58} r={clamp(h * t * 0.16, 3, 8)} />
        </>
      )}
      {/* like, comment, share ... down the right side */}
      {r > 0.03 && buttons.map((y, i) => <circle key={i} className="guide-app" cx={w * (1 - r / 2)} cy={y} r={dot} />)}
      {/* the name, the caption, and the app's own row of buttons */}
      {b > 0.08 && (
        <>
          <circle className="guide-app" cx={left + face} cy={top + bh * 0.42} r={face} />
          {bar(left + face * 2 + 5, top + bh * 0.42, w * 0.26, 'n')}
          {bar(left, top + bh * 0.57, w * 0.58, 'c1')}
          {bar(left, top + bh * 0.67, w * 0.4, 'c2')}
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} className="guide-app" x={w * (0.1 + i * 0.2) - face * 0.8} y={row - face * 0.8} width={face * 1.6} height={face * 1.6} rx={face * 0.4} />
          ))}
        </>
      )}
    </g>
  )
}

// The Guides button in the head of the program monitor: click to show or hide, the arrow to choose which.
export function GuideButton() {
  const on = useStore((s) => s.guidesOn)
  const chosen = useStore((s) => s.guides)
  const mine = useStore((s) => s.myGuides)
  const frame = useStore((s) => s.project.settings)
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', top: '10', right: '5', bottom: '20', left: '5' })
  useEffect(() => {
    if (!open) return
    const close = () => {
      setOpen(false)
      setAdding(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  const all = allGuides(mine)
  const names = on ? all.filter((g) => chosen.includes(g.id) && !guideMisfit(g, frame)).map((g) => g.name) : []
  const row = (g: Guide) => {
    const misfit = guideMisfit(g, frame)
    const picked = on && chosen.includes(g.id)
    return (
      <div className="guide-row" key={g.id}>
        <button className={picked ? 'picked' : ''} disabled={!!misfit} title={misfit ? `${misfit}\n${g.what}` : g.what} onClick={() => tell(() => toggleGuide(g.id))}>
          <span className="guide-tick">{picked ? '✓' : ''}</span>
          {g.name}
        </button>
        {g.mine && (
          <button className="x" title="Delete this guide of yours" onClick={() => tell(() => deleteGuide({ name: g.name }))}>
            ×
          </button>
        )}
      </div>
    )
  }
  return (
    <span className="split-button guide-button">
      <button
        className={`chip guide-toggle ${on ? 'lit' : ''}`}
        title={
          on
            ? `Showing: ${names.join(', ') || 'nothing that fits this picture'}. Click to hide the guides. They are only a help on screen: never in the export.`
            : 'Show guides over the picture: safe areas for titles, thirds, and the parts of an upright video that Reels, TikTok and Shorts cover with their own buttons. Only a help on screen: never in the export.'
        }
        onClick={() => tell(() => setGuides())}
      >
        Guides
      </button>
      <button className="chip arrow guide-arrow" title="Choose which guides to show" onMouseDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}>
        ▾
      </button>
      {open && (
        <div className="menu guide-menu" onMouseDown={(e) => e.stopPropagation()}>
          {GUIDE_GROUPS.map((group) => {
            const list = all.filter((g) => g.group === group)
            if (!list.length) return null
            return (
              <div key={group}>
                <div className="menu-head">{group === 'Phone apps' ? 'Phone apps: where their buttons go' : group}</div>
                {list.map(row)}
              </div>
            )
          })}
          <div className="menu-sep" />
          {adding ? (
            <div className="guide-form">
              <input autoFocus type="text" placeholder="Name of your guide" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <div className="guide-edges" title="How much of each edge is covered, in percent of the picture">
                {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <input type="number" min={0} max={45} step={1} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />%
                  </label>
                ))}
              </div>
              <div className="guide-form-foot">
                <button
                  className="primary"
                  disabled={!form.name.trim()}
                  onClick={() =>
                    tell(async () => {
                      await saveGuide({ name: form.name, top: Number(form.top), right: Number(form.right), bottom: Number(form.bottom), left: Number(form.left) })
                      setAdding(false)
                      setForm({ ...form, name: '' })
                    })
                  }
                >
                  Save
                </button>
                <button onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button title="A guide with your own measures: how much of each edge is covered. Kept with the editor, so it is there in every project." onClick={() => setAdding(true)}>
              Add my own…
            </button>
          )}
          {on && <button onClick={() => tell(() => setGuides({ on: false }))}>Hide the guides</button>}
          <div className="guide-note">Only a help on screen: guides are never in the export.</div>
        </div>
      )}
    </span>
  )
}
