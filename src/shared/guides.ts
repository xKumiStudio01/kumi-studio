// Guides: lines and shaded areas drawn OVER the picture in the program monitor, to help with
// framing. They are a view aid only: never part of the picture, never in an export, never in
// the pictures the AI is shown.
//
// Every guide is plain data, so more can be added here or made by the user (kept with the
// editor in user/guides.json). All measures are fractions of the picture (0.1 = 10%).
import type { ProjectSettings } from './project'

export type Inset = [top: number, right: number, bottom: number, left: number]
// One thing an app lays over the picture, where it really is: the bar at the top, the column of
// buttons, the name and caption. x, y: its top left corner; w, h: its size.
export interface AppArea {
  part: 'top' | 'buttons' | 'text'
  x: number
  y: number
  w: number
  h: number
}

export interface Guide {
  id: string
  name: string
  what: string // what it is for, in plain words
  group: string
  boxes?: Inset[] // outlines, each this far in from the four edges
  cover?: Inset // the part OUTSIDE this is shaded: an app's buttons and text cover it
  crop?: number // a shape (width / height): shaded is what gets cut off when the picture is cut to that shape around its middle
  lines?: { v?: number[]; h?: number[] } // straight lines, this far across (v) or down (h)
  tall?: true // only means something on an upright picture
  app?: string // a phone app lays its own buttons and text over the covered part (nothing is cut off): what to write there
  areas?: AppArea[] // for an app whose layout was measured: the parts it really covers. Then only these are dimmed, and `cover` is the box to keep text in
  sides?: number // this much of each side is really CUT OFF on a tall phone (the video is made to fill the screen)
  mine?: true // made by the user
}

export const GUIDE_GROUPS = ['Framing', 'Phone apps', 'Cut to another shape', 'My own']

// The phone-app areas are where each app puts its own buttons, name and caption over an upright
// video.
// Instagram / Facebook Reels: MEASURED (2026-12-10) on four screenshots of real Reels on the
// owner's phone, two from each app (a tall screen, 924 x 2000 points as sent; the video is shown
// 1800 to 1815 high and made to fill that height, so it is about 1015 wide and 4.5% of it is off
// the screen at each side). In fractions of the VIDEO:
//   the bar at the top (clock, "Reels / Friends", "For you / Series") ends at 11.5 to 12%;
//   the buttons (like, comment, share, save ...) and their counts begin 84% across; they start
//     46% down on Instagram at the earliest, 58% on Facebook, and run to the bottom;
//   the name, Follow and the caption begin 89% down, or 83.5% when Instagram adds a line
//     ("Followed by ..."), and reach 79 to 80% across.
// The comment box is BELOW the video, not on it. Meta's own published guidance (14% top, 35%
// bottom, 6% each side) is far more careful at the bottom: it leaves room for a caption that
// has been opened up. The guide shows what is covered as a Reel plays; say so if asked.
// YouTube Shorts: Google's safe-zone template (288 / 672 / 48 / 192 pixels of 1080×1920).
// TikTok publishes no exact numbers; these are the common measured ones. Apps change their
// layout now and then, so treat all of them as "about", and make your own guide if one is off.
export const GUIDES: Guide[] = [
  { id: 'safe', name: 'Title and action safe', what: 'Two boxes, as in Premiere: keep the action inside the outer one (5% from the edges) and text inside the inner one (10%).', group: 'Framing', boxes: [[0.05, 0.05, 0.05, 0.05], [0.1, 0.1, 0.1, 0.1]] },
  { id: 'center', name: 'Centre', what: 'A cross through the middle of the picture.', group: 'Framing', lines: { v: [0.5], h: [0.5] } },
  { id: 'thirds', name: 'Thirds', what: 'The picture in three by three. Faces and horizons sit well on these lines.', group: 'Framing', lines: { v: [1 / 3, 2 / 3], h: [1 / 3, 2 / 3] } },
  { id: 'reels', name: 'Reels (Instagram, Facebook)', what: 'Measured on real Reels on a phone. Instagram and Facebook lay a bar over the top, a column of buttons down the right and your name and the caption over the bottom left: the darker parts, with a sketch of what sits there. A tall phone also makes the video fill the screen, which cuts a thin strip off each side (striped). Keep titles and captions inside the box; the corner above the buttons is free as well.', group: 'Phone apps', cover: [0.12, 0.16, 0.17, 0.05], areas: [{ part: 'top', x: 0, y: 0, w: 1, h: 0.12 }, { part: 'buttons', x: 0.84, y: 0.46, w: 0.16, h: 0.54 }, { part: 'text', x: 0, y: 0.83, w: 0.84, h: 0.17 }], sides: 0.045, tall: true, app: 'Covered by Reels' },
  { id: 'tiktok', name: 'TikTok', what: 'Nothing is cut off, but TikTok lays its own buttons, your name and the caption over the darker parts (about there). Keep titles, captions and faces inside the box.', group: 'Phone apps', cover: [0.07, 0.12, 0.19, 0.06], tall: true, app: 'Covered by TikTok' },
  { id: 'shorts', name: 'YouTube Shorts', what: 'Nothing is cut off in a Short, but YouTube lays its own buttons, the channel and the title over the darker parts. Keep titles, captions and faces inside the box.', group: 'Phone apps', cover: [0.15, 0.18, 0.35, 0.045], tall: true, app: 'Covered by Shorts' },
  { id: 'phones', name: 'All three at once', what: 'What any of Reels, TikTok or Shorts would lay its own buttons and text over. Text inside the box is clear on all three.', group: 'Phone apps', cover: [0.15, 0.18, 0.35, 0.06], tall: true, app: 'Covered by the apps' },
  { id: 'crop45', name: '4:5 (the feed)', what: 'Shaded: what is cut off when this video is shown or exported in the 4:5 shape of the Instagram and Facebook feed.', group: 'Cut to another shape', crop: 4 / 5 },
  { id: 'crop11', name: '1:1 (square)', what: 'Shaded: what is cut off when this video is exported as a square.', group: 'Cut to another shape', crop: 1 },
  { id: 'crop916', name: '9:16 (upright)', what: 'Shaded: what is cut off when this video is exported upright, for Reels, TikTok and Shorts.', group: 'Cut to another shape', crop: 9 / 16 },
  { id: 'crop169', name: '16:9 (wide)', what: 'Shaded: what is cut off when this video is exported wide, for YouTube.', group: 'Cut to another shape', crop: 16 / 9 }
]

const clampInset = (v: unknown): number => Math.max(0, Math.min(0.45, Number(v) || 0))
const idOf = (name: string) => `my-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guide'}`

// A guide of the user's own: a name and how much of each edge is covered (fractions, or percent above 1).
export function cleanGuide(raw: unknown): Guide | null {
  const r = (raw || {}) as Record<string, unknown>
  const name = String(r.name || '').trim().slice(0, 40)
  if (!name) return null
  const pct = (v: unknown) => {
    const n = Number(v) || 0
    return clampInset(n > 1 ? n / 100 : n)
  }
  const c = Array.isArray(r.cover) ? r.cover : [r.top, r.right, r.bottom, r.left]
  const cover: Inset = [pct(c[0]), pct(c[1]), pct(c[2]), pct(c[3])]
  if (!cover.some((x) => x > 0)) return null
  const round = (x: number) => Math.round(x * 1000) / 1000
  return { id: idOf(name), name, what: String(r.what || 'Your own guide: the shaded part is what you said is covered.').slice(0, 200), group: 'My own', cover: cover.map(round) as Inset, mine: true }
}

export const allGuides = (mine: Guide[]): Guide[] => [...GUIDES, ...mine.filter((m) => !GUIDES.some((g) => g.id === m.id))]
export function findGuide(list: Guide[], ref: string): Guide | undefined {
  const want = String(ref || '').trim().toLowerCase()
  return list.find((g) => g.id === want) || list.find((g) => g.name.toLowerCase() === want) || list.find((g) => g.name.toLowerCase().startsWith(want) && want.length >= 3)
}

// Why a guide has nothing to show on a picture of this shape ('' = it fits).
export function guideMisfit(g: Guide, s: Pick<ProjectSettings, 'width' | 'height'>): string {
  if (g.tall && s.width >= s.height) return 'For upright video: this sequence is not upright.'
  if (g.crop && Math.abs(g.crop - s.width / s.height) < 0.01) return 'This sequence already has that shape.'
  return ''
}

// What a guide draws on a picture of this shape: outlines, one shaded frame, lines.
export function guideShapes(g: Guide, s: Pick<ProjectSettings, 'width' | 'height'>): { boxes: Inset[]; cover: Inset | null; lines: { v: number[]; h: number[] }; areas: AppArea[]; sides: number } {
  let cover: Inset | null = g.cover ? ([...g.cover] as Inset) : null
  if (g.crop) {
    const shape = s.width / s.height
    // narrower than the picture: the sides go; wider: the top and bottom go
    if (g.crop < shape) {
      const side = (1 - g.crop / shape) / 2
      cover = [0, side, 0, side]
    } else {
      const edge = (1 - shape / g.crop) / 2
      cover = [edge, 0, edge, 0]
    }
  }
  return { boxes: g.boxes || [], cover, lines: { v: g.lines?.v || [], h: g.lines?.h || [] }, areas: g.areas || [], sides: g.sides || 0 }
}

// The guides the Guides button switches on when none was ever chosen: by the shape of the picture.
export const defaultGuides = (s: Pick<ProjectSettings, 'width' | 'height'>): string[] => (s.height > s.width ? ['phones'] : ['safe'])

// The clear part of the picture with these guides on: inside every shaded frame (for checking
// whether a title or the captions sit where an app covers them).
export function clearArea(guides: Guide[], s: Pick<ProjectSettings, 'width' | 'height'>): Inset {
  const out: Inset = [0, 0, 0, 0]
  for (const g of guides) {
    if (guideMisfit(g, s)) continue
    const c = guideShapes(g, s).cover
    if (c) c.forEach((v, i) => (out[i] = Math.max(out[i], v)))
  }
  return out
}
