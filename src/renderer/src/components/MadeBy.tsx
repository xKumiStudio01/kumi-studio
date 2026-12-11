import { useEffect, useState } from 'react'
import { CardKind, cardKind, ExportCards, ExportFormat, ExportUse } from '../../../shared/export-presets'

// "Made by" in the Export window: the graphics card or the processor, for the kind (or kinds)
// of MP4 about to be made.
// - Drawn only where a card on this computer really can make that kind (found by trying it:
//   main/encoders.ts). Someone without such a card never meets the row; neither does a ProRes
//   or a sound-only export, which the processor always makes.
// - The choice is the EDITOR's (main's settings.json), one per kind of file, and it works by
//   itself: an export that does not say who makes it is given the owner's setting in main.
//   So the windows that show this row do not have to pass anything on.
const HINT: Record<CardKind, string> = {
  h264: 'Your graphics card can make the video file several times faster than the processor. For the same quality the file comes out somewhat larger. If the card cannot finish an export, the processor takes over by itself.',
  hevc: 'Your graphics card can make this file several times faster than the processor, but H.265 is chosen for its small files and a graphics card gives much of that away: the file can come out a few times larger. So the processor makes it until you choose the card here.'
}
export function MadeBy(props: { formats: ExportFormat[]; disabled?: boolean }) {
  const [now, setNow] = useState<{ cards: ExportCards; use: ExportUse } | null>(null)
  useEffect(() => {
    let live = true
    window.api
      .exportCards()
      .then((s) => live && setNow(s))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  if (!now) return null
  const kinds = (['h264', 'hevc'] as CardKind[]).filter((k) => now.cards[k] && props.formats.some((f) => cardKind(f) === k))
  if (!kinds.length) return null
  return (
    <>
      {kinds.map((k) => (
        <label className="export-row made-by" key={k} data-kind={k} title={HINT[k]}>
          <span>{kinds.length > 1 ? (k === 'h264' ? 'H.264 by' : 'H.265 by') : 'Made by'}</span>
          <select value={now.use[k]} disabled={props.disabled} onChange={async (e) => setNow({ cards: now.cards, use: await window.api.setExportUse(k, e.target.value === 'cpu' ? 'cpu' : 'gpu') })}>
            <option value="gpu">Graphics card ({now.cards[k]}): faster, a larger file</option>
            <option value="cpu">Processor: slower, the smallest file</option>
          </select>
        </label>
      ))}
    </>
  )
}
