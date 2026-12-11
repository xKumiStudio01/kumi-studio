// The graphics card as the maker of an export's video file.
//
// A card with a video encoder in it (NVIDIA, AMD, Intel) makes an MP4 several times faster than
// the processor does; the file comes out somewhat larger for the same quality. ffmpeg has the
// three makers' encoders built in, but naming one proves nothing: the list holds encoders this
// computer's card or drivers cannot run. So each is TRIED once per session with a tiny picture
// and the very settings an export would use, and only one that passes is offered.
//
// What is settled here and nowhere else:
// - which encoder and which settings (BASES, best first: the first set that passes the trial),
// - how the editor's quality number (the crf of export-presets.ts) becomes the card's own
//   quality number (cardArgs). Every card runs at CONSTANT QUALITY (a fixed quantizer). The
//   "quality with a bitrate ceiling" modes were left alone on purpose: with no bitrate given
//   they quietly cap the file and soften the picture.
// - which card wins when a computer has several (ORDER: a separate card before the one built
//   into the processor).
//
// Only the last step of an export changes: the picture is put together by the same filters
// either way. ProRes, sound-only files and a sequence rendered for use inside another (its
// see-through channel) always stay with the processor; so do lighter copies, steadied copies
// and backwards copies, which are quick already.
//
// MEASURED (2026-12-11, 1080p, five kinds of picture from flat to grainy, against the processor
// at the same quality step; SSIM and PSNR against the lossless original):
//   AMD, H.264: quantizer = crf + 2 gave the same or better picture on every clip, with files
//   1.1 to 1.6 times the size, 2 to 5 times faster. B-frames made no difference on the card tried.
//   AMD, HEVC: quantizer = crf + 4 against the processor's crf + 5: the same or better picture,
//   but files 1.4 to 4 times the size (this card has no B-frames, and the processor's HEVC is
//   very thrifty). A card's HEVC file is about the size of the processor's H.264 file, which is
//   why HEVC stays with the processor until the owner chooses otherwise (see exportUse in index.ts).
//   NVIDIA, H.264: settings and "quantizer = crf" come from a trial on one NVIDIA laptop, with
//   ffmpeg alone (constqp, p7, hq, three B-frames: as good as or better than the processor at
//   the same number, 2.5 times faster). Not run through this editor's own suite on such a card yet.
//   NVIDIA, HEVC and everything Intel: NOT MEASURED. The numbers are AMD's finding carried over
//   (HEVC needs a quantizer 2 above H.264's to look like the processor's crf + 5), on the safe
//   side for the picture. A tester with such a card should look at a file and its size.
import { spawn } from 'node:child_process'
import type { ExportCards } from '../shared/export-presets'
import { FFMPEG } from './media'

export type CardCodec = 'h264' | 'hevc'
type Maker = 'nvidia' | 'amd' | 'intel'
export interface Card {
  codec: CardCodec
  maker: Maker
  name: string // for the owner: "NVIDIA"
  encoder: string // ffmpeg's name for it
  base: string[] // the settings that passed the trial (without the quality number)
}

const NAMES: Record<Maker, string> = { nvidia: 'NVIDIA', amd: 'AMD', intel: 'Intel' }
const ORDER: Maker[] = ['nvidia', 'amd', 'intel']
const ENCODERS: Record<Maker, Record<CardCodec, string>> = {
  nvidia: { h264: 'h264_nvenc', hevc: 'hevc_nvenc' },
  amd: { h264: 'h264_amf', hevc: 'hevc_amf' },
  intel: { h264: 'h264_qsv', hevc: 'hevc_qsv' }
}
// Settings per maker, best first. An older card or driver refuses some of them outright (three
// B-frames in HEVC before the RTX 20 series, the p1..p7 presets before 2020's drivers), so the
// plainer sets follow, and the trial finds the first that this computer takes.
const BASES: Record<Maker, string[][]> = {
  nvidia: [
    ['-preset', 'p7', '-tune', 'hq', '-rc', 'constqp', '-bf', '3'],
    ['-preset', 'p7', '-tune', 'hq', '-rc', 'constqp'],
    ['-rc', 'constqp']
  ],
  amd: [['-quality', 'quality', '-rc', 'cqp'], ['-rc', 'cqp']],
  intel: [['-preset', 'veryslow'], []]
}
// The card's fixed quantizer, counted from the editor's crf (see MEASURED above).
const STEP: Record<Maker, Record<CardCodec, number>> = {
  nvidia: { h264: 0, hevc: 2 },
  amd: { h264: 2, hevc: 4 },
  intel: { h264: 0, hevc: 2 }
}

const q = (x: number) => String(Math.max(0, Math.min(51, Math.round(x))))
// Everything ffmpeg needs to make the picture with this card at the editor's quality number.
export function cardArgs(card: Card, crf: number): string[] {
  const n = crf + STEP[card.maker][card.codec]
  if (card.maker === 'nvidia') return ['-c:v', card.encoder, ...card.base, '-qp', q(n)]
  if (card.maker === 'amd') return ['-c:v', card.encoder, ...card.base, '-qp_i', q(n), '-qp_p', q(n), ...(card.codec === 'h264' ? ['-qp_b', q(n + 2)] : [])]
  return ['-c:v', card.encoder, ...card.base, '-q:v', q(n)]
}
// The pixel layout the card's encoder takes (Intel's takes no planar 4:2:0; the two hold the same picture).
export const cardPix = (card: Card): string => (card.maker === 'intel' ? 'nv12' : 'yuv420p')

// One tiny encode with the export's own settings: does this computer really do it?
function trial(card: Card): Promise<boolean> {
  return new Promise((resolve) => {
    const args = ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=256x256:r=30:d=0.2', ...cardArgs(card, 18), '-pix_fmt', cardPix(card), '-f', 'null', '-']
    let done = false
    const end = (ok: boolean) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(ok)
    }
    const p = spawn(FFMPEG, args, { windowsHide: true })
    const timer = setTimeout(() => {
      p.kill()
      end(false)
    }, 12000)
    p.on('error', () => end(false))
    p.on('close', (code) => end(code === 0))
  })
}
async function firstThatWorks(maker: Maker, codec: CardCodec): Promise<Card | null> {
  for (const base of BASES[maker]) {
    const card: Card = { codec, maker, name: NAMES[maker], encoder: ENCODERS[maker][codec], base }
    if (await trial(card)) return card
  }
  return null
}

export type Cards = Record<CardCodec, Card | null>
let found: Promise<Cards> | null = null
// (test copies only) 'none': behave as on a computer without such a card. 'broken': a card that
// passes for working and then fails, to see the export go back to the processor.
let pretend: 'real' | 'none' | 'broken' = 'real'
export function pretendCards(mode: 'real' | 'none' | 'broken'): void {
  pretend = mode === 'none' || mode === 'broken' ? mode : 'real'
}
// The cards that work on this computer, by the kind of file. Tried once, then remembered until
// the editor is closed (`again`: try afresh, after a driver was installed, say).
export function findCards(again = false): Promise<Cards> {
  if (pretend === 'none') return Promise.resolve({ h264: null, hevc: null })
  if (pretend === 'broken') return Promise.resolve({ h264: { codec: 'h264', maker: 'nvidia', name: 'Test card', encoder: 'h264_nvenc', base: ['-preset', 'no-such-setting'] }, hevc: null })
  if (!found || again) {
    const one = async (codec: CardCodec): Promise<Card | null> => {
      // (all makers at once: each trial is a fraction of a second, a refusal comes at once)
      const tried = await Promise.all(ORDER.map((m) => firstThatWorks(m, codec)))
      return tried.find((c) => c) || null
    }
    found = Promise.all([one('h264'), one('hevc')]).then(([h264, hevc]) => ({ h264, hevc }))
  }
  return found
}
// For the window: only the makers' names.
export async function cardNames(again = false): Promise<ExportCards> {
  const c = await findCards(again)
  return { h264: c.h264?.name ?? null, hevc: c.hevc?.name ?? null }
}
