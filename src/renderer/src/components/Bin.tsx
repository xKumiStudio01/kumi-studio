import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '../../../shared/project'
import { addBin, addMedia, deleteBin, importDropped, moveToBin, place, renameBin, openSource } from '../actions'
import { getPlayhead, getState, commit, useStore } from '../store'
import { formatDuration } from '../time'
import { getPoster, useVisualsVersion } from '../visuals'

const MOVE = 'application/x-vedit-media-list'
import { openSequence } from '../actions'
import { openInfo } from '../../../shared/sequences'
import { openMenu } from '../menu'
import { TemplateList } from './Templates'
import { canProxy } from '../../../shared/proxy'
import { proxyJob } from '../proxy'
import { setProxies } from '../actions'
import { place as placeOnTimeline, nestSequence as putSequenceIn, deleteSequence as removeSequence, closeSequence as closeTab } from '../actions'
import { getPlayhead as playheadNow } from '../store'
import { setState } from '../store'
import { mediaMatches, searchWords } from '../../../shared/media-search'

let lastFocus = 0 // the last "take the keyboard" request the search box answered (Ctrl+F)
let lastReveal = 0 // the last "Show in Media" request that was answered

function Thumb({ m, offline }: { m: MediaItem; offline: boolean }) {
  useVisualsVersion()
  const poster = getPoster(m, offline)
  if (m.sequenceId) return <span className="kind seq">SEQ</span>
  if (poster) return <span className="kind thumb" style={{ backgroundImage: `url("${poster}")` }} />
  return <span className={`kind ${m.kind}`}>{m.kind === 'video' ? 'VID' : m.kind === 'audio' ? 'AUD' : 'IMG'}</span>
}

// The Media tab: everything brought into the project, in folders if you like. Folders only
// organize this list; nothing moves on disk.
export function Bin() {
  const media = useStore((s) => s.project.media)
  const bins = useStore((s) => s.project.bins) || []
  const clips = useStore((s) => s.project.clips)
  const others = useStore((s) => s.project.sequences) // media used in another sequence is in use too
  const openSeq = useStore((s) => openInfo(s.project).id)
  // sequences whose tab is closed: they are kept, and this list is where they are opened again
  const away = useMemo(() => new Set((others || []).filter((x) => x.closed).map((x) => x.id)), [others])
  const tabsShown = (others || []).length + 1 - away.size
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (err) {
      setState({ status: String((err as Error).message || err) })
    }
  }
  const offline = useStore((s) => s.offline)
  const [over, setOver] = useState<string | null>(null) // '' = top level, else a folder id
  const [sel, setSel] = useState<string[]>([])
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [renaming, setRenaming] = useState<string | null>(null)
  const lastClicked = useRef<string | null>(null)
  // the search box: what is typed stays while you look at another tab
  const query = useStore((s) => s.mediaQuery)
  const focusTick = useStore((s) => s.mediaFocus)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focusTick || focusTick === lastFocus) return
    lastFocus = focusTick
    searchRef.current?.focus()
    searchRef.current?.select()
  }, [focusTick])
  const words = useMemo(() => searchWords(query), [query])
  const searching = words.length > 0
  const reveal = useStore((s) => s.mediaReveal)
  const [flash, setFlash] = useState<string | null>(null) // the file that was just looked up: lit for a moment
  const listRef = useRef<HTMLDivElement>(null)
  const used = useMemo(() => new Set([...clips, ...(others || []).flatMap((s) => s.clips)].map((c) => c.mediaId)), [clips, others])
  const off = useMemo(() => new Set(offline), [offline])
  const binIds = useMemo(() => new Set(bins.map((b) => b.id)), [bins])

  // the order things show in: each folder's media under it, then the loose media
  const ordered = useMemo(() => {
    const inBin = (id: string) => media.filter((m) => m.binId === id)
    const loose = media.filter((m) => !m.binId || !binIds.has(m.binId))
    return { inBin, loose, flat: [...bins.flatMap((b) => inBin(b.id)), ...loose] }
  }, [media, bins, binIds])
  // what the search finds, in the same order as the list (a folder's name counts for everything in it)
  const found = useMemo(() => {
    if (!searching) return []
    const folder = new Map(bins.map((b) => [b.id, b.name]))
    return ordered.flat.filter((m) => mediaMatches(m, words, { folder: m.binId ? folder.get(m.binId) : undefined, used: used.has(m.id), offline: off.has(m.id) }))
  }, [searching, words, ordered, bins, used, off])
  // "Show in Media" on a timeline clip: select its file, open the folder it is in, take away a
  // search that hides it, bring it into view and light it up for a moment.
  useEffect(() => {
    if (!reveal || reveal.tick === lastReveal) return
    lastReveal = reveal.tick
    const m = media.find((x) => x.id === reveal.id)
    if (!m) return
    setSel([m.id])
    lastClicked.current = m.id
    if (m.binId) setClosed((c) => (c.has(m.binId!) ? new Set([...c].filter((x) => x !== m.binId)) : c))
    if (searching && !found.some((x) => x.id === m.id)) setState({ mediaQuery: '' })
    setFlash(m.id)
    const show = window.setTimeout(() => listRef.current?.querySelector(`[data-media="${m.id}"]`)?.scrollIntoView({ block: 'center' }), 60)
    const unlight = window.setTimeout(() => setFlash(null), 2200)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(unlight)
    }
  }, [reveal])
  useEffect(() => {
    const have = new Set(media.map((m) => m.id))
    setSel((s) => (s.every((id) => have.has(id)) ? s : s.filter((id) => have.has(id))))
  }, [media])

  async function drop(e: React.DragEvent, binId: string | null) {
    e.preventDefault()
    e.stopPropagation()
    setOver(null)
    const moving = e.dataTransfer.getData(MOVE)
    if (moving) {
      moveToBin({ mediaIds: JSON.parse(moving), bin: binId })
      if (binId) setClosed((c) => new Set([...c].filter((x) => x !== binId)))
      return
    }
    const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
    if (paths.length) await importDropped(paths, binId || undefined)
  }
  const dragOver = (e: React.DragEvent, key: string) => {
    if (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes(MOVE)) return
    e.preventDefault()
    e.stopPropagation()
    setOver(key)
  }

  function click(e: React.MouseEvent, id: string) {
    if (e.shiftKey && lastClicked.current) {
      const ids = (searching ? found : ordered.flat).map((m) => m.id)
      const a = ids.indexOf(lastClicked.current)
      const b = ids.indexOf(id)
      if (a >= 0 && b >= 0) return setSel(ids.slice(Math.min(a, b), Math.max(a, b) + 1))
    }
    lastClicked.current = id
    if (e.ctrlKey || e.metaKey) setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
    else setSel([id])
  }
  function removeMedia(id: string) {
    const p = getState().project
    commit({ ...p, media: p.media.filter((m) => m.id !== id) })
  }
  function newFolder() {
    const id = addBin({ mediaIds: sel })
    setSel([])
    setRenaming(id)
  }
  const toggle = (id: string) =>
    setClosed((c) => {
      const n = new Set(c)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const item = (m: MediaItem, inside: boolean, where?: string) => (
    <div
      key={m.id}
      data-media={m.id}
      className={`bin-item ${flash === m.id ? 'reveal' : ''} ${m.sequenceId ? 'seq' : ''} ${m.sequenceId && m.sequenceId === openSeq ? 'current' : ''} ${m.sequenceId && away.has(m.sequenceId) ? 'away' : ''} ${off.has(m.id) ? 'offline' : ''} ${sel.includes(m.id) ? 'sel' : ''} ${inside ? 'inside' : ''}`}
      draggable={!m.sequenceId || m.sequenceId !== openSeq}
      onClick={(e) => click(e, m.id)}
      onContextMenu={(e) => {
        if (!sel.includes(m.id)) setSel([m.id])
        const mine = m.sequenceId === openSeq
        openMenu(
          e,
          m.sequenceId
            ? [
                { title: `Sequence: ${m.name}` },
                { label: away.has(m.sequenceId) ? 'Open it (its tab comes back)' : 'Open it', disabled: mine, run: () => tell(() => openSequence({ id: m.sequenceId! })) },
                { label: 'Put it in the open sequence at the playhead', disabled: mine, why: mine ? 'This is the open sequence' : undefined, run: () => tell(() => putSequenceIn({ sequence: m.sequenceId!, time: playheadNow().time })) },
                away.has(m.sequenceId)
                  ? null
                  : { label: 'Close its tab (it stays here)', disabled: tabsShown < 2, why: tabsShown < 2 ? 'This is the only tab left' : 'The sequence is kept. Double-click it here to open it again.', run: () => tell(() => closeTab({ id: m.sequenceId! })) },
                'sep',
                {
                  label: 'Delete this sequence…',
                  danger: true,
                  run: () => {
                    if (confirm(`Delete the sequence "${m.name}" for good? Its timeline is removed; the media files stay in the project.`)) tell(() => removeSequence({ id: m.sequenceId! }))
                  }
                }
              ]
            : [
                { title: m.name },
                { label: 'Open in the source monitor', run: () => openSource(m.id) },
                { label: 'Put it on the timeline at the playhead', disabled: off.has(m.id), run: () => placeOnTimeline(m.id, playheadNow().time, getState().targets.video, getState().targets.audio, 'none') },
                canProxy(m)
                  ? m.proxy
                    ? { label: 'Stop using a lighter copy of it', why: 'The preview shows the original file again', run: () => void setProxies({ media: [m.id], on: false }) }
                    : { label: 'Make a lighter copy to edit with', disabled: off.has(m.id), why: 'For a file that stutters: a small copy for the preview. The export still uses the original.', run: () => void setProxies({ media: [m.id] }) }
                  : null,
                'sep',
                { label: 'New folder', run: () => newFolder() },
                { label: 'Remove from the project', danger: true, disabled: used.has(m.id), why: used.has(m.id) ? 'It is used on a timeline' : undefined, run: () => removeMedia(m.id) }
              ]
        )
      }}
      onDragStart={(e) => {
        const ids = sel.includes(m.id) ? sel : [m.id]
        if (!sel.includes(m.id)) setSel([m.id])
        e.dataTransfer.setData('application/x-vedit-media', m.id)
        e.dataTransfer.setData(MOVE, JSON.stringify(ids))
      }}
      onDoubleClick={() => {
        if (!m.sequenceId) return void openSource(m.id)
        try {
          openSequence({ id: m.sequenceId })
        } catch (err) {
          setState({ status: String((err as Error).message || err) })
        }
      }}
      title={m.sequenceId ? (m.sequenceId === openSeq ? 'The sequence you are working in.' : away.has(m.sequenceId) ? 'A sequence whose tab is closed. Double-click to open it again, or drag it onto the timeline to use it inside the open sequence as one clip.' : 'A sequence. Drag it onto the timeline to use it inside the open sequence as one clip. Double-click to open it.') : `${m.path}\nDouble-click to open it in the source monitor (mark the part you want, then Insert or Overwrite), or drag it onto the timeline whole.\nDrag onto a folder to file it there.`}
    >
      <Thumb m={m} offline={off.has(m.id)} />
      <span className="bin-name">{m.name}</span>
      <span className="bin-meta">
        {off.has(m.id) ? 'OFFLINE' : m.kind === 'image' ? `${m.width}×${m.height}` : formatDuration(m.duration)}
        {m.kind === 'video' && m.width ? ` · ${m.width}×${m.height}` : ''}
        {m.fps ? ` · ${m.fps}fps` : ''}
        {m.sequenceId && away.has(m.sequenceId) ? <span className="bin-away"> · tab closed</span> : null}
        {m.proxy && !off.has(m.id) && <ProxyMark path={m.path} />}
        {where && <span className="bin-where"> · in {where}</span>}
      </span>
      {!used.has(m.id) && !m.sequenceId && (
        <button
          className="x"
          title="Remove from project"
          onClick={(e) => {
            e.stopPropagation()
            removeMedia(m.id)
          }}
        >
          ×
        </button>
      )}
    </div>
  )

  return (
    <div className={`panel bin ${over === '' ? 'drop' : ''}`} onDragOver={(e) => dragOver(e, '')} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, null)}>
      <div className="panel-head">
        <span>Project media</span>
        <span className="bin-buttons">
          <button onClick={newFolder} title={sel.length ? `Make a folder with the ${sel.length} selected file${sel.length > 1 ? 's' : ''} in it` : 'Make a folder to keep related media together'}>
            {sel.length > 1 ? `Folder from ${sel.length}` : 'New folder'}
          </button>
          <button title="Choose files to bring into the project. Double-clicking an empty part of the list below does the same." onClick={async () => addMedia(await window.api.importMedia())}>
            Import…
          </button>
        </span>
      </div>
      {(media.length > 0 || searching) && (
        <div className="bin-search">
          <input
            ref={searchRef}
            type="text"
            value={query}
            placeholder="Search media…"
            title={'Type part of a name, or of a folder\'s name. Plain words work too: video, sound, picture, sequence, offline, unused. Several words narrow it down ("drone unused"). Esc clears.'}
            onChange={(e) => setState({ mediaQuery: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              setState({ mediaQuery: '' })
              e.currentTarget.blur()
            }}
          />
          {searching && (
            <>
              <span className="muted small">
                {found.length} of {media.length}
              </span>
              <button title="Clear the search (Esc)" onClick={() => setState({ mediaQuery: '' })}>
                ×
              </button>
            </>
          )}
        </div>
      )}
      <div
        ref={listRef}
        className="bin-list"
        title={media.length ? 'Double-click an empty part of this list to import files.' : undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSel([])
        }}
        onDoubleClick={async (e) => {
          // a double-click on an empty part of the list opens the import window, as the Import button
          // does; in the empty part of a folder the files go into that folder. (A file, a folder's
          // name and the search have their own double-click.)
          const t = e.target as HTMLElement
          const empty = t === e.currentTarget || t.classList.contains('empty') || t.classList.contains('bin-folder') || t.classList.contains('bin-folder-empty')
          if (!empty) return
          const folder = (t.closest('.bin-folder') as HTMLElement | null)?.dataset.bin
          addMedia(await window.api.importMedia(), folder || undefined)
        }}
      >
        <TemplateList words={words} />
        {searching && found.length === 0 && <div className="empty">Nothing in this project fits “{query.trim()}”.</div>}
        {searching && found.map((m) => item(m, false, m.binId && binIds.has(m.binId) ? bins.find((b) => b.id === m.binId)?.name : undefined))}
        {media.length === 0 && bins.length === 0 && (
          <div className="empty">Drop video, audio or images here, double-click here, or click Import. Drop a whole folder and it comes in as a folder.</div>
        )}
        {!searching && bins.map((b) => {
          const inside = ordered.inBin(b.id)
          const open = !closed.has(b.id)
          return (
            <div key={b.id} data-bin={b.id} className={`bin-folder ${over === b.id ? 'drop' : ''}`} onDragOver={(e) => dragOver(e, b.id)} onDrop={(e) => drop(e, b.id)}>
              <div className="bin-folder-head" onClick={() => toggle(b.id)} title="Drop media or files here to put them in this folder. Double-click the name to rename.">
                <span className="tw">{open ? '▾' : '▸'}</span>
                {renaming === b.id ? (
                  <input
                    type="text"
                    autoFocus
                    defaultValue={b.name}
                    onClick={(e) => e.stopPropagation()}
                    onFocus={(e) => e.target.select()}
                    onBlur={(e) => {
                      renameBin({ bin: b.id, name: e.target.value })
                      setRenaming(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        renameBin({ bin: b.id, name: e.currentTarget.value })
                        setRenaming(null)
                      } else if (e.key === 'Escape') setRenaming(null)
                    }}
                  />
                ) : (
                  <span
                    className="bin-folder-name"
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setRenaming(b.id)
                    }}
                  >
                    {b.name}
                  </span>
                )}
                <span className="muted small">{inside.length}</span>
                <button
                  className="x"
                  title="Import files straight into this folder"
                  onClick={async (e) => {
                    e.stopPropagation()
                    addMedia(await window.api.importMedia(), b.id)
                  }}
                >
                  +
                </button>
                <button
                  className="x"
                  title="Remove this folder (its media stays in the project)"
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteBin({ bin: b.id })
                  }}
                >
                  ×
                </button>
              </div>
              {open && inside.map((m) => item(m, true))}
              {open && inside.length === 0 && <div className="bin-folder-empty">Empty. Drag media or files onto this folder, or double-click here to import into it.</div>}
            </div>
          )
        })}
        {!searching && ordered.loose.map((m) => item(m, false))}
      </div>
    </div>
  )
}

// Next to a file that uses a lighter copy: how far the copy is, or that it is in use.
function ProxyMark({ path }: { path: string }) {
  useStore((s) => s.proxyTick)
  const job = proxyJob(path)
  if (job?.status === 'ready') return <span className="proxy-mark ready" title="The preview shows a lighter copy of this file, so it plays smoothly. The export uses the original."> · lighter copy</span>
  if (job?.status === 'failed') return <span className="proxy-mark failed" title={job.error}> · lighter copy failed</span>
  return <span className="proxy-mark working" title="A lighter copy of this file is being made. Until it is ready the preview shows the original."> · lighter copy {Math.round((job?.fraction || 0) * 100)}%</span>
}
