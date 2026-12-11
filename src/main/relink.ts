import fs from 'node:fs'
import path from 'node:path'
import { RelinkCandidate } from '../shared/project'

const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'windows', 'program files', 'program files (x86)', 'appdata'])

// Searches a folder (recursively) for files with the same name as missing media.
// Nothing is relinked here: the UI shows the matches and the user confirms.
export async function searchForMedia(
  root: string,
  wanted: { mediaId: string; name: string; size?: number }[]
): Promise<RelinkCandidate[]> {
  const byName = new Map<string, { mediaId: string; size?: number }[]>()
  for (const w of wanted) {
    const key = w.name.toLowerCase()
    byName.set(key, [...(byName.get(key) || []), w])
  }
  const found = new Map<string, RelinkCandidate>()
  let visited = 0

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 14 || visited > 300_000 || found.size === wanted.length) return
    let entries: fs.Dirent[]
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      visited++
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name.toLowerCase()) && !e.name.startsWith('.')) await walk(full, depth + 1)
        continue
      }
      const hits = byName.get(e.name.toLowerCase())
      if (!hits) continue
      let size: number | undefined
      try {
        size = (await fs.promises.stat(full)).size
      } catch {
        continue
      }
      for (const h of hits) {
        const sizeMatches = h.size === undefined || h.size === size
        const prev = found.get(h.mediaId)
        // keep the first exact-size match; otherwise keep a name-only match until a better one appears
        if (!prev || (!prev.sizeMatches && sizeMatches)) found.set(h.mediaId, { mediaId: h.mediaId, path: full, sizeMatches })
      }
    }
  }

  await walk(root, 0)
  return [...found.values()]
}
