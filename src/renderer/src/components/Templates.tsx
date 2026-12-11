import { useState } from 'react'
import { templateSummary } from '../../../shared/templates'
import { nameMatches } from '../../../shared/media-search'
import { deleteTemplate, insertTemplate, renameTemplate } from '../actions'
import { openMenu } from '../menu'
import { getPlayhead, setState, useStore } from '../store'

// The templates, at the top of the Media tab. A template is a group of clips saved for reuse (see
// shared/templates.ts): drag one onto the timeline, or double-click it to put it at the playhead.
export function TemplateList(props: { words?: string[] }) {
  const every = useStore((s) => s.templates)
  // (while the Media tab is being searched: only the templates whose name fits, always shown)
  const filtering = !!props.words?.length
  const templates = filtering ? every.filter((t) => nameMatches(t.name, props.words!)) : every
  const [isOpen, setOpen] = useState(true)
  const open = isOpen || filtering
  const [renaming, setRenaming] = useState<string | null>(null)
  const [text, setText] = useState('')
  if (!templates.length) return null
  const tell = (work: () => unknown) => {
    try {
      work()
    } catch (e) {
      setState({ status: String((e as Error).message || e) })
    }
  }
  const finish = (id: string) => {
    const name = text.trim()
    setRenaming(null)
    if (name) tell(() => renameTemplate({ template: id, name }))
  }
  return (
    <div className="tpl-block">
      <div className="bin-folder-head" onClick={() => setOpen(!isOpen)} title="Groups of clips you saved for reuse. They are kept with the editor, so they are here in every project.">
        <span className="tw">{open ? '▾' : '▸'}</span>
        <span className="bin-folder-name">Templates</span>
        <span className="muted small">{templates.length}</span>
      </div>
      {open &&
        templates.map((t) => (
          <div
            key={t.id}
            className="bin-item tpl inside"
            draggable={renaming !== t.id}
            onDragStart={(e) => e.dataTransfer.setData('application/x-vedit-template', t.id)}
            onDoubleClick={() => tell(() => insertTemplate({ template: t.id, time: getPlayhead().time }))}
            onContextMenu={(e) =>
              openMenu(e, [
                { title: `Template: ${t.name}` },
                { label: 'Put it at the playhead', run: () => insertTemplate({ template: t.id, time: getPlayhead().time }) },
                {
                  label: 'Rename…',
                  run: () => {
                    setRenaming(t.id)
                    setText(t.name)
                  }
                },
                'sep',
                { label: 'Delete this template', danger: true, run: () => deleteTemplate({ template: t.id }) }
              ])
            }
            title={`${t.name}: ${templateSummary(t)}\nDrag it onto the timeline, or double-click to put it at the playhead. It lands on free tracks, so nothing is covered. Right-click to rename or delete it.`}
          >
            <span className="kind tpl">TPL</span>
            {renaming === t.id ? (
              <input
                autoFocus
                className="bin-name"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={() => finish(t.id)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') finish(t.id)
                  else if (e.key === 'Escape') setRenaming(null)
                }}
              />
            ) : (
              <span className="bin-name">{t.name}</span>
            )}
            <span className="bin-meta">{templateSummary(t)}</span>
            <button
              className="x"
              title="Delete this template"
              onClick={(e) => {
                e.stopPropagation()
                if (confirm(`Delete the template "${t.name}"? Projects that already use it are not changed.`)) tell(() => deleteTemplate({ template: t.id }))
              }}
            >
              ×
            </button>
          </div>
        ))}
    </div>
  )
}
