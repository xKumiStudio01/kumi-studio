// The user's saved looks for titles and captions. They are not part of any one project: they
// live in a small file inside the editor's own folder (user/styles.json), so they travel with
// the editor to another PC on the USB drive. (Where that folder is for a packaged or installed
// copy, and for a test copy: userDirs in paths.ts.)
import fs from 'node:fs'
import path from 'node:path'
import { userDirs } from './paths'
import { StyleLibrary } from '../shared/project'

const EMPTY: StyleLibrary = { text: [], captions: [] }

const inUserDirs = (name: string) => () => userDirs().map((d) => path.join(d, name))
const styleFiles = inUserDirs('styles.json')

export function readStyles(): StyleLibrary {
  for (const file of styleFiles()) {
    try {
      const s = JSON.parse(fs.readFileSync(file, 'utf8'))
      return { text: Array.isArray(s.text) ? s.text : [], captions: Array.isArray(s.captions) ? s.captions : [] }
    } catch {
      /* try the next place */
    }
  }
  return { ...EMPTY }
}

export function writeStyles(lib: StyleLibrary): string {
  const text = JSON.stringify({ text: lib.text || [], captions: lib.captions || [] }, null, 2)
  for (const file of styleFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('Could not save the styles file.')
}

// ---- the user's own keyboard shortcuts (only what differs from the defaults), in user/keys.json ----
const keysFiles = inUserDirs('keys.json')
export function readKeys(): Record<string, string[]> {
  for (const file of keysFiles()) {
    try {
      const k = JSON.parse(fs.readFileSync(file, 'utf8'))
      const out: Record<string, string[]> = {}
      for (const [id, list] of Object.entries(k || {})) if (Array.isArray(list)) out[id] = list.map(String)
      return out
    } catch {
      /* try the next place */
    }
  }
  return {}
}
export function writeKeys(keys: Record<string, string[]>): string {
  const text = JSON.stringify(keys || {}, null, 2)
  for (const file of keysFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('Could not save the shortcuts file.')
}

// ---- the user's own export presets, in user/export-presets.json ----
const presetFiles = inUserDirs('export-presets.json')
export function readExportPresets(): unknown[] {
  for (const file of presetFiles()) {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(list)) return list
    } catch {
      /* try the next place */
    }
  }
  return []
}
export function writeExportPresets(list: unknown[]): string {
  const text = JSON.stringify(Array.isArray(list) ? list : [], null, 2)
  for (const file of presetFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('Could not save the export presets file.')
}

// ---- the owner's rules for every video (what an AI should remember from one video to the next), in user/rules.json ----
const ruleFiles = inUserDirs('rules.json')
export function readRules(): unknown[] {
  for (const file of ruleFiles()) {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(list)) return list
    } catch {
      /* try the next place */
    }
  }
  return []
}
export function writeRules(list: unknown[]): string {
  const text = JSON.stringify(Array.isArray(list) ? list : [], null, 2)
  for (const file of ruleFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The rules could not be saved.')
}

// ---- the owner's own video styles (the look of a whole video as one package), in user/video-styles.json ----
const videoStyleFiles = inUserDirs('video-styles.json')
export function readVideoStyles(): unknown[] {
  for (const file of videoStyleFiles()) {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(list)) return list
    } catch {
      /* try the next place */
    }
  }
  return []
}
export function writeVideoStyles(list: unknown[]): string {
  const text = JSON.stringify(Array.isArray(list) ? list : [], null, 2)
  for (const file of videoStyleFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The styles could not be saved.')
}

// ---- the user's templates (groups of clips saved for reuse), in user/templates.json ----
const templateFiles = inUserDirs('templates.json')
export function readTemplates(): unknown[] {
  for (const file of templateFiles()) {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(list)) return list
    } catch {
      /* try the next place */
    }
  }
  return []
}
export function writeTemplates(list: unknown[]): string {
  const text = JSON.stringify(Array.isArray(list) ? list : [], null, 2)
  for (const file of templateFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The templates could not be saved.')
}

// ---- the user's own guides for the program monitor (see shared/guides.ts), in user/guides.json ----
const guideFiles = inUserDirs('guides.json')
export function readGuides(): unknown[] {
  for (const file of guideFiles()) {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(list)) return list
    } catch {
      /* try the next place */
    }
  }
  return []
}
export function writeGuides(list: unknown[]): string {
  const text = JSON.stringify(Array.isArray(list) ? list : [], null, 2)
  for (const file of guideFiles()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', text, 'utf8')
      fs.renameSync(file + '.tmp', file)
      return file
    } catch {
      /* the editor folder may be read-only: use the app data folder instead */
    }
  }
  throw new Error('The guides could not be saved.')
}
