// Lighter copies ("proxies") of heavy video for editing: see main/proxy.ts. What both sides share.
import type { MediaItem } from './project'

// What the editor found out about a video file, and whether it counts as heavy to edit with.
export interface MediaWeight {
  heavy: boolean
  why: string[] // in words: "4K", "HEVC (H.265)", "10-bit color" ...
  codec: string
  width: number // as it is shown (a file filmed upright counts upright)
  height: number
  fps: number
  bits: number // color depth
  mbps: number // data rate
  seconds: number
  // The file has SEE-THROUGH parts (a WebM saved with them, as title and caption tools write):
  // the name of the ffmpeg decoder that keeps them. ffmpeg's usual decoder for these files reads
  // the picture as solid, on black. Such a file never gets a lighter copy (that would be solid too).
  seeThrough?: string
  // The longest stretch without a key picture, in seconds, when that is what makes the file heavy:
  // every jump inside such a stretch is decoded from its start (video from AI generators, some phones).
  keyGap?: number
}
// a file that can have a lighter copy at all
export const canProxy = (m: MediaItem): boolean => m.kind === 'video' && m.hasVideo && !m.sequenceId
