import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { setState, useStore } from '../store'

// The right-click menu (see menu.ts). It opens at the mouse, moves itself so it never hangs off
// the window, and closes on a click anywhere else, on Esc, on scrolling, or when the window loses focus.
export function ContextMenu() {
  const menu = useStore((s) => s.contextMenu)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!menu || !el) return setPos(null)
    setPos({
      x: Math.max(4, Math.min(menu.x, window.innerWidth - el.offsetWidth - 4)),
      y: Math.max(4, Math.min(menu.y, window.innerHeight - el.offsetHeight - 4))
    })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const close = () => setState({ contextMenu: null })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation() // (Esc closes the menu only: it must not also clear the selection)
      e.preventDefault()
      close()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    window.addEventListener('wheel', close, { passive: true })
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('wheel', close)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [menu])

  if (!menu) return null
  const at = pos || { x: menu.x, y: menu.y }
  return (
    <div ref={ref} className="ctx-menu" style={{ left: at.x, top: at.y, visibility: pos ? 'visible' : 'hidden' }} onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      {menu.items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="ctx-sep" />
        ) : 'title' in it ? (
          <div key={i} className="ctx-title">
            {it.title}
          </div>
        ) : (
          <button
            key={i}
            className={`ctx-item ${it.danger ? 'ctx-danger' : ''}`}
            disabled={it.disabled}
            title={it.why}
            onClick={() => {
              setState({ contextMenu: null })
              const fail = (e: unknown) => setState({ status: String((e as Error)?.message || e) })
              try {
                const r = it.run?.()
                if (r && typeof (r as Promise<unknown>).catch === 'function') (r as Promise<unknown>).catch(fail)
              } catch (e) {
                fail(e)
              }
            }}
          >
            <span className="ctx-check">{it.checked ? '✓' : ''}</span>
            <span className="ctx-label">{it.label}</span>
            {it.hint && <span className="ctx-key">{it.hint}</span>}
          </button>
        )
      )}
    </div>
  )
}
