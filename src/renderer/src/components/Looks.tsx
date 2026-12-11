import { useState } from 'react'
import { applyStyle, deleteStyle, listStyles, saveStyle } from '../actions'
import { setState, useStore } from '../store'

// The row of looks in the Clip tab (titles) and the Captions tab: the ready-made ones, your saved
// ones (with a small × to remove them), and "Save this look". Saved looks are kept with the
// editor, not in the project, so they are there for the next video too.
export function Looks({ kind, current }: { kind: 'text' | 'captions'; current?: string }) {
  useStore((s) => s.styles) // redraw when a look is saved or removed
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const list = listStyles()[kind]
  const tell = (e: unknown) => setState({ status: String((e as Error)?.message || e) })

  async function save() {
    if (!name.trim()) return
    try {
      await saveStyle({ kind, name })
      setNaming(false)
      setName('')
    } catch (e) {
      tell(e)
    }
  }

  return (
    <>
      <div className="looks">
        {list.map((l) => (
          <span key={l.name} className={`look ${l.saved ? 'saved' : ''} ${current && current.toLowerCase() === l.name.toLowerCase() ? 'on' : ''}`}>
            <button
              title={l.saved ? 'Your saved style. Click to use it.' : 'A ready-made style. Click to use it.'}
              onClick={() => {
                try {
                  applyStyle({ kind, name: l.name })
                } catch (e) {
                  tell(e)
                }
              }}
            >
              {l.name}
            </button>
            {l.saved && (
              <button className="x" title="Remove this saved style (clips that use it keep how they look)" onClick={() => deleteStyle({ kind, name: l.name }).catch(tell)}>
                ×
              </button>
            )}
          </span>
        ))}
      </div>
      {!list.some((l) => l.saved) && !naming && (
        <p className="muted small">
          Your own saved styles show up in this row. Set {kind === 'text' ? 'the title' : 'the captions'} up the way you like, then click <b>Save as my style…</b>. It will be
          there in every video.
        </p>
      )}
      {naming ? (
        <div className="cap-row">
          <input
            type="text"
            autoFocus
            value={name}
            maxLength={40}
            placeholder="Name this style"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
              else if (e.key === 'Escape') setNaming(false)
            }}
          />
          <button className="primary" disabled={!name.trim()} onClick={save}>
            Save
          </button>
          <button onClick={() => setNaming(false)}>Cancel</button>
        </div>
      ) : (
        <div className="cap-row">
          <button onClick={() => setNaming(true)} title="Keep this style under a name, to use it in any video. Saving under a name that exists replaces it.">
            Save as my style…
          </button>
        </div>
      )}
    </>
  )
}
