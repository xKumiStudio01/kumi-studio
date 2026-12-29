// Templates: a group of clips saved for reuse. A lower third (a bar, a title, their animation), an
// end card, a blur set up the way you like it. A template is kept with the EDITOR (user/templates.json,
// next to the saved styles), not in a project, so it is there in every project and travels with
// the editor on the USB drive.
//
// It is plain data: the clips as they were, timed from 0, each with the row it sat on (0 = the
// lowest of the template's video tracks, or the first of its audio tracks), so the stack keeps its
// order when it is put somewhere else. Everything about the clips stays editable after it is used.
import type { Clip, MediaItem } from './project'

export interface Template {
  id: string
  name: string
  made: string // when it was saved (ISO date)
  clips: Clip[] // start counted from 0; trackId is the track it came from (see rows / kinds)
  media: MediaItem[] // the files its clips use (none for titles, shapes and adjustment layers)
  kinds: Record<string, 'video' | 'audio'> // what kind of track each trackId was
  rows: Record<string, number> // the row of each trackId among the template's tracks of that kind
  length: number // seconds from its first clip's start to its last clip's end
  size?: { width: number; height: number } // the frame it was made in (for information)
}

// A tidy template from whatever was read from the file (null: not usable).
export function cleanTemplate(t: Partial<Template> | null | undefined): Template | null {
  if (!t || typeof t.name !== 'string' || !Array.isArray(t.clips) || !t.clips.length) return null
  const clips = t.clips.filter((c) => c && typeof c.id === 'string' && typeof c.trackId === 'string' && Number.isFinite(c.start) && Number.isFinite(c.duration) && c.duration > 0)
  if (!clips.length) return null
  const kinds: Record<string, 'video' | 'audio'> = {}
  const rows: Record<string, number> = {}
  for (const c of clips) {
    kinds[c.trackId] = t.kinds?.[c.trackId] === 'audio' ? 'audio' : 'video'
    rows[c.trackId] = Math.max(0, Math.round(Number(t.rows?.[c.trackId]) || 0))
  }
  return {
    id: typeof t.id === 'string' && t.id ? t.id : `tpl_${Math.random().toString(36).slice(2, 10)}`,
    name: t.name.trim().slice(0, 80) || 'Template',
    made: typeof t.made === 'string' ? t.made : '',
    clips,
    media: Array.isArray(t.media) ? t.media.filter((m) => m && typeof m.id === 'string' && typeof m.path === 'string') : [],
    kinds,
    rows,
    length: Number.isFinite(t.length) && t.length! > 0 ? t.length! : Math.max(...clips.map((c) => c.start + c.duration)),
    ...(t.size && Number.isFinite(t.size.width) && Number.isFinite(t.size.height) ? { size: { width: t.size.width, height: t.size.height } } : {})
  }
}
export const findTemplate = (list: Template[], ref?: string | null): Template | undefined => {
  if (!ref) return undefined
  const key = String(ref).toLowerCase()
  return list.find((t) => t.id === ref) || list.find((t) => t.name.toLowerCase() === key)
}
// what a template is made of, in a few words ("2 titles, 1 shape · 4.0 s")
export function templateSummary(t: Template): string {
  const sound = (c: Clip) => t.kinds[c.trackId] === 'audio'
  const count = (kind: string) => t.clips.filter((c) => !sound(c) && (c.kind || 'file') === kind).length
  const parts: string[] = []
  const say = (n: number, one: string, many: string) => n && parts.push(`${n} ${n === 1 ? one : many}`)
  say(count('text'), 'title', 'titles')
  say(count('shape'), 'shape', 'shapes')
  say(count('adjust'), 'adjustment layer', 'adjustment layers')
  say(count('scene'), '3D shot', '3D shots')
  say(count('file'), 'clip', 'clips')
  say(t.clips.filter(sound).length, 'sound', 'sounds')
  return `${parts.join(', ')} · ${t.length.toFixed(1)} s`
}
