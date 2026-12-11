import { ReactNode, useLayoutEffect, useRef } from 'react'
import { foldSections, sectionKey } from '../actions'
import { useStore } from '../store'

// The heading of a group of settings in a side panel (Place and size, Fades, Mask ...). A click
// folds the group away and brings it back; Alt + click does it for every group of that panel.
// What is folded is a habit of the person: it is remembered on this computer, not in a project.
//
// The settings of a group are NOT inside this heading: they are the elements that come after it,
// up to the next heading (the panels are flat lists, and tests and the sticky headings rely on
// that). So folding marks those elements (data-folded), and a watcher marks the ones a later
// change of the panel puts there. `id` is the name the fold is remembered under: give one when
// the words of the heading change ("On these 3 clips") or two panels use the same words.
// open: show the group whatever was folded (Help does, while its search box is in use).
export function SectionHead({ id, open, children }: { id?: string; open?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const key = sectionKey(id || (typeof children === 'string' ? children : ''))
  const folded = useStore((s) => !open && !!key && s.folded.includes(key))
  useLayoutEffect(() => {
    const head = ref.current
    const parent = head?.parentElement
    if (!head || !parent) return
    const mark = (on: boolean) => {
      let el = head.nextElementSibling
      for (; el && !el.classList.contains('insp-section'); el = el.nextElementSibling) {
        if (on) el.setAttribute('data-folded', '')
        else el.removeAttribute('data-folded')
      }
      // (the next heading moves up close: two folded groups are two lines, not two lines and a gap)
      if (el && on) el.setAttribute('data-after-fold', '')
      else el?.removeAttribute('data-after-fold')
    }
    mark(folded)
    const seen = new MutationObserver(() => mark(folded))
    seen.observe(parent, { childList: true })
    return () => {
      seen.disconnect()
      if (head.isConnected) mark(false)
    }
  }, [folded])
  return (
    <div
      ref={ref}
      className={`insp-section${key ? ' can-fold' : ''}${folded ? ' folded' : ''}`}
      data-fold={key || undefined}
      title={key ? (folded ? 'Click to show these settings again (Alt + click: every group here)' : 'Click to fold these settings away (Alt + click: every group here)') : undefined}
      onClick={(e) => {
        if (!key) return
        if (!e.altKey) return void foldSections({ sections: [key], fold: !folded })
        // every group of this panel: all folded, or all open again
        const panel = e.currentTarget.closest('.side, .rightcol') || e.currentTarget.parentElement
        const all = [...(panel?.querySelectorAll<HTMLElement>('.insp-section[data-fold]') || [])].map((h) => h.dataset.fold || '')
        foldSections({ sections: all, fold: !folded })
      }}
    >
      {children}
    </div>
  )
}
