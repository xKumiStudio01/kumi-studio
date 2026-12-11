import { useEffect, useState } from 'react'
import { compareVersion, deleteVersion, listVersions, renameVersion, restoreVersion, save, saveVersion } from '../actions'
import { setState, useStore } from '../store'
import { formatDuration } from '../time'
import { Modal } from './Dialogs'

// Versions: earlier states of this project, kept by the editor by itself (see main/history.ts).
// Click one to see what going back would change; "Go back to this" is one undo step.
type Row = Awaited<ReturnType<typeof listVersions>>['versions'][number]
const close = () => setState({ dialog: null })
const clean = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const dayOf = (at: number) => {
  const d = new Date(at)
  const today = new Date()
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000)
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
}
const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function VersionsDialog() {
  const file = useStore((s) => s.file)
  const [list, setList] = useState<Row[] | null>(null)
  const [folder, setFolder] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [diff, setDiff] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () =>
    listVersions()
      .then((r) => {
        setList(r.versions)
        setFolder(r.folder)
      })
      .catch((e) => setError(clean(e)))
  useEffect(() => {
    if (file) load()
  }, [file])

  const pick = (id: string) => {
    setSel(id)
    if (diff[id] === undefined)
      compareVersion({ id })
        .then((r) => setDiff((d) => ({ ...d, [id]: r.same ? 'This is the same as what you have now.' : `Going back to it would mean: ${r.text}.` })))
        .catch((e) => setDiff((d) => ({ ...d, [id]: clean(e) })))
  }
  const run = async (work: () => Promise<unknown>) => {
    setError('')
    setBusy(true)
    try {
      await work()
    } catch (e) {
      setError(clean(e))
    }
    setBusy(false)
  }
  const finishRename = (id: string) => {
    const next = text.trim()
    setRenaming(null)
    run(async () => {
      await renameVersion({ id, name: next })
      await load()
    })
  }

  if (!file)
    return (
      <Modal title="Versions of this project" onClose={close}>
        <p>This project has not been saved to a file yet. Versions are kept per project file, so save it first; from then on the editor keeps earlier versions by itself.</p>
        <div className="modal-foot">
          <button className="primary" onClick={() => save(false)}>
            Save…
          </button>
        </div>
      </Modal>
    )

  let day = ''
  return (
    <Modal title="Versions of this project" onClose={close}>
      <p className="muted">
        The editor keeps earlier versions of this project by itself while you work. Click one to see what going back would change. Going back is safe: what you have now is kept as a version first, and
        Ctrl+Z undoes it.
      </p>
      <div className="versions-top">
        <input
          type="text"
          value={name}
          placeholder="A name for how it is right now (optional), like “before the recut”"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && document.querySelector<HTMLButtonElement>('.versions-keep')?.click()}
        />
        <button
          className="versions-keep"
          disabled={busy}
          title="Keeps the project as it is right now. With a name, the version stays until you delete it."
          onClick={() =>
            run(async () => {
              await saveVersion({ name })
              setName('')
              setDiff({})
              await load()
            })
          }
        >
          Keep a version now
        </button>
      </div>
      {error && <p className="warn small">{error}</p>}
      {list && list.length === 0 && <p className="muted">No versions yet. The first one is kept within half a minute of the project being saved.</p>}
      {list && list.length > 0 && (
        <div className="versions-list">
          {list.map((v) => {
            const d = dayOf(v.at)
            const head = d !== day ? <div className="versions-day">{d}</div> : null
            day = d
            return (
              <div key={v.id}>
                {head}
                <div className={`version ${sel === v.id ? 'sel' : ''}`} data-version={v.id} onClick={() => pick(v.id)}>
                  <span className="v-time">{timeOf(v.at)}</span>
                  {renaming === v.id ? (
                    <input
                      autoFocus
                      className="v-rename"
                      type="text"
                      value={text}
                      placeholder="A name (empty = no name)"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setText(e.target.value)}
                      onBlur={() => finishRename(v.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                        else if (e.key === 'Escape') setRenaming(null)
                      }}
                    />
                  ) : (
                    <span className={v.name ? 'v-name' : ''}>{v.name || v.why[0].toUpperCase() + v.why.slice(1)}</span>
                  )}
                  <span className="v-buttons">
                    <button
                      className="primary"
                      disabled={busy}
                      title="Puts the project back the way it was then. What you have now is kept as a version first, and Ctrl+Z undoes it."
                      onClick={(e) => {
                        e.stopPropagation()
                        run(async () => {
                          await restoreVersion({ id: v.id })
                          close()
                        })
                      }}
                    >
                      Go back to this
                    </button>
                    <button
                      title={v.name ? 'Change its name (empty takes the name off)' : 'Give it a name: a named version stays until you delete it'}
                      onClick={(e) => {
                        e.stopPropagation()
                        setRenaming(v.id)
                        setText(v.name || '')
                      }}
                    >
                      {v.name ? 'Rename' : 'Name…'}
                    </button>
                    <button
                      className="x"
                      title="Delete this version"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (v.name && !confirm(`Delete the version “${v.name}”?`)) return
                        run(async () => {
                          await deleteVersion({ id: v.id })
                          await load()
                        })
                      }}
                    >
                      ×
                    </button>
                  </span>
                  <span className="v-what">
                    {v.clips} clip{v.clips === 1 ? '' : 's'} · {formatDuration(v.seconds)}
                    {v.sequences > 1 ? ` · ${v.sequences} sequences` : ''}
                    {v.name ? ` · ${v.why}` : ''}
                  </span>
                  {sel === v.id && <span className="v-diff">{diff[v.id] ?? 'Comparing…'}</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <p className="muted small">
        A version is kept when the project is opened, about every five minutes while it changes, and before a change made by the AI from outside is taken over. Versions with a name stay until you
        delete them; the others thin out as they get older (one an hour after two hours, one a day after two days). They are stored on this computer in the editor’s own data folder, not next to your
        project or footage.
      </p>
      <div className="modal-foot">
        {folder && list && list.length > 0 && <button onClick={() => window.api.showItem(folder)}>Show where they are kept</button>}
        <span className="grow" />
        <button onClick={close}>Close</button>
      </div>
    </Modal>
  )
}
