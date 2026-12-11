// Searching the Media tab. What is typed is cut into words, and a file shows when EVERY word
// fits it: as a piece of its name or of its folder's name, or as the start of one of the plain
// words that describe it ("video", "sound", "picture", "sequence", "offline", "unused" ...).
// So "drone unused" finds the drone shots that are not on a timeline yet.
import type { MediaItem } from './project'

export interface SearchFacts {
  folder?: string // the name of the folder it is filed in
  used: boolean // on a timeline
  offline: boolean // its file is missing
}

const KIND_WORDS: Record<string, string[]> = {
  video: ['video', 'footage', 'film'],
  audio: ['audio', 'sound', 'music'],
  image: ['image', 'picture', 'photo', 'still']
}

export const searchWords = (text: string): string[] => String(text || '').toLowerCase().split(/\s+/).filter(Boolean)

export function mediaMatches(m: MediaItem, words: string[], facts: SearchFacts): boolean {
  if (!words.length) return true
  const size = m.width && m.height ? `${m.width}x${m.height} ${m.width}×${m.height}` : ''
  const hay = `${m.name} ${facts.folder || ''} ${size}`.toLowerCase()
  const tags = [...(m.sequenceId ? ['sequence'] : KIND_WORDS[m.kind] || []), ...(facts.offline ? ['offline', 'missing'] : []), facts.used ? 'used' : 'unused']
  return words.every((w) => hay.includes(w) || (w.length >= 3 && tags.some((t) => t.startsWith(w))))
}

// (a template has only its name)
export const nameMatches = (name: string, words: string[]): boolean => words.every((w) => name.toLowerCase().includes(w) || (w.length >= 3 && 'template'.startsWith(w)))
