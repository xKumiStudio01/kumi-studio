import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { BrowserWindow, ipcMain, NativeImage, nativeImage } from 'electron'
import { hueName } from '../shared/fx'

// Local agent bridge. Claude Code / Codex reach the open editor through it, either with
// the MCP server (tools/vedit-mcp.mjs) or the command line (tools/vedit.mjs).
//   GET  /state                         open project, file path, playhead, In/Out range, selection
//   GET  /screenshot?area=&max=&inline= picture of the window (area=window) or the program frame (area=viewer)
//   GET  /frame?time=&max=              the program frame at a time (moves the playhead there), as JPEG base64
//   POST /action    {name, args}        run an editor action (see renderer/src/actions.ts)
//   POST /activity  {text}              a line in the "Working with AI" panel
//   POST /ask       {question, options, wait}   ask the user; waits up to `wait` seconds for the answer
//   GET  /answer?id=&wait=              keep waiting for an answer
//   GET  /wait-notes?wait=              wait until the user leaves a note; returns the new notes
//   GET  /usage                         rough count of what has been sent to the AI
// Listens on 127.0.0.1 only and requires the token written to ~/.vedit/bridge.json.
// A second copy of the app (for testing) can use another port: start it with VEDIT_PORT=3276.
// It then writes ~/.vedit/bridge-3276.json and leaves the main copy's bridge.json alone.
export const BRIDGE_PORT = Number(process.env.VEDIT_PORT) || 3275

// A plain-language line for the "Working with AI" panel, so the user can follow along.
const fileName = (p: unknown) => String(p ?? '').split(/[\\/]/).pop() || ''
const secs = (t: unknown) => `${Number(t).toFixed(2)}s`
function describeAction(name: string, a: any): string {
  switch (name) {
    case 'open':
      return `Opened ${fileName(a)}`
    case 'save':
    case 'saveAs':
      return 'Saved the project'
    case 'saveTo':
      return `Saved the project as ${fileName(a)}`
    case 'newProject':
      return 'Started a new project'
    case 'importPaths':
      return `Imported ${a?.paths?.length ?? 0} file(s)${a?.placeAt !== undefined ? ` onto the timeline at ${secs(a.placeAt)}` : ''}`
    case 'place':
      return `Placed a clip at ${secs(a?.time)}`
    case 'split':
      return 'Cut at the playhead'
    case 'delete':
      return 'Deleted the selected clips'
    case 'rippleDelete':
      return 'Deleted the selected clips and closed the gap'
    case 'undo':
      return 'Undid the last change'
    case 'redo':
      return 'Redid a change'
    case 'setSettings':
      return `Changed the sequence to ${a?.width}×${a?.height} at ${a?.fps} fps`
    case 'setRange': {
      const parts: string[] = []
      if (a?.in != null) parts.push(`In at ${secs(a.in)}`)
      if (a?.out != null) parts.push(`Out at ${secs(a.out)}`)
      return parts.length ? `Marked ${parts.join(' and ')}` : 'Cleared the In/Out range'
    }
    case 'markIn':
      return 'Marked In at the playhead'
    case 'markOut':
      return 'Marked Out at the playhead'
    case 'clearRange':
      return 'Cleared the In/Out range'
    case 'exportTo': {
      const range = typeof a === 'string' ? 'all' : (a?.range ?? 'all')
      const what = range === 'all' ? 'the whole sequence' : range === 'inout' ? 'the In/Out range' : `${secs(range.start)} to ${secs(range.end)}`
      return `Exported ${what} to ${fileName(typeof a === 'string' ? a : a?.path)}${typeof a !== 'string' && a?.preset ? ` with the "${a.preset}" preset` : ''}`
    }
    case 'addNote':
      return `Left a note${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}: "${String(a?.text ?? '').slice(0, 160)}"`
    case 'replyNote':
      return `Answered a note: "${String(a?.reply ?? '').slice(0, 200)}"`
    case 'resolveNote':
      return a?.resolved === false ? 'Reopened a note' : 'Marked a note as done'
    case 'deleteNote':
      return 'Deleted a note'
    case 'moveClips':
      return `Moved ${Array.isArray(a?.ids) ? a.ids.length : 0} clip(s) by ${secs(a?.by)}`
    case 'trimClip':
      return `Trimmed the ${a?.edge === 'start' ? 'start' : 'end'} of a clip by ${secs(a?.by)}`
    case 'transcribe':
      return 'Transcribed the audio for captions'
    case 'importFolder':
      return `Imported the folder ${typeof a === 'string' ? a : a?.path} as a folder in Media`
    case 'addBin':
      return `Made the folder "${a?.name || 'Folder'}" in Media`
    case 'renameBin':
      return `Renamed the folder "${a?.bin}" to "${a?.name}"`
    case 'deleteBin':
      return `Removed the folder "${typeof a === 'string' ? a : a?.bin}" (its media stays)`
    case 'moveToBin':
      return a?.bin == null ? `Moved ${a?.mediaIds?.length || 0} media file(s) out of their folder` : `Moved ${a?.mediaIds?.length || 0} media file(s) into "${a.bin}"`
    case 'insertFromSource':
      return `${a?.mode === 'overwrite' ? 'Overwrote' : 'Inserted'} a piece of a media file${a?.at !== undefined ? ` at ${secs(a.at)}` : ' at the playhead'}`
    case 'setSourceMarks':
      return 'Marked In / Out on a media file'
    case 'rippleTrim':
      return `Ripple-trimmed the ${a?.edge} of a clip by ${secs(a?.by ?? 0)}`
    case 'rollEdit':
      return `Rolled the cut at the ${a?.edge} of a clip by ${secs(a?.by ?? 0)}`
    case 'slipClip':
      return `Slipped a clip by ${secs(a?.by ?? 0)}`
    case 'slideClip':
      return `Slid a clip by ${secs(a?.by ?? 0)}`
    case 'rippleToPlayhead':
      return `Trimmed to the playhead (${typeof a === 'string' ? a : a?.side}) and closed the gap`
    case 'razor':
      return `Cut a clip at ${secs(a?.time ?? 0)}`
    case 'addMarker':
      return `Added a marker${a?.name ? ` "${a.name}"` : ''}${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}`
    case 'removeMarker':
      return 'Removed a marker'
    case 'exportBatch':
      return `Exported ${Array.isArray(a?.presets) ? a.presets.length : 0} versions (${Array.isArray(a?.presets) ? a.presets.map((x: unknown) => (typeof x === 'string' ? x : (x as { name?: string })?.name)).join(', ') : ''}) into ${fileName(a?.folder)}`
    case 'saveExportPreset':
      return `Saved the export preset "${a?.name}"`
    case 'deleteExportPreset':
      return `Removed the export preset "${typeof a === 'string' ? a : a?.name}"`
    case 'copy':
      return 'Copied the selected clips'
    case 'cut':
      return 'Cut the selected clips'
    case 'paste':
      return `Pasted clips${a?.at !== undefined ? ` at ${secs(a.at)}` : ' at the playhead'}${a?.insert ? ', pushing the rest later' : ''}`
    case 'setClipsEnabled':
      return a?.on === undefined ? 'Turned clips off or on' : a.on ? 'Turned clips back on' : 'Turned clips off'
    case 'renameClip':
      return a?.name ? `Named a clip "${a.name}"` : "Put a clip's name back to its file's name"
    case 'addTrack':
      return `Added ${(typeof a === 'string' ? a : a?.kind) === 'audio' ? 'an audio' : 'a video'} track`
    case 'removeTrack':
      return `Removed track ${typeof a === 'string' ? a : a?.track}`
    case 'setTransition':
      return a?.duration === 0 ? 'Took a transition off a cut' : `Set the transition on a cut${a?.kind ? ` to ${a.kind}${a?.dir ? ` (${a.dir})` : ''}` : ''}${a?.duration ? `, ${secs(a.duration)} long` : ''}`
    case 'setEffects':
      return a?.reset ? 'Took the effects off a clip' : `Set effects on a clip${a?.blur !== undefined ? `: blur ${a.blur}` : ''}${a?.sharpen !== undefined ? `${a?.blur !== undefined ? ',' : ':'} sharpen ${a.sharpen}` : ''}`
    case 'addAdjustment':
      return `Added an adjustment layer${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}${a?.look ? ` with the "${a.look}" look` : ''}`
    case 'newSequence':
      return a?.copy ? 'Made a copy of the sequence' : `Made a new sequence${a?.name ? ` "${a.name}"` : ''}`
    case 'openSequence':
      return `Opened the sequence ${typeof a === 'string' ? a : a?.name || a?.id}`
    case 'renameSequence':
      return `Renamed a sequence to "${a?.name}"`
    case 'deleteSequence':
      return `Deleted the sequence ${typeof a === 'string' ? a : a?.name || a?.id}`
    case 'closeSequence':
      return `Closed the tab of ${typeof a === 'string' ? a : a?.name || a?.id ? `the sequence ${a?.name || a?.id}` : 'the open sequence'} (the sequence is kept)`
    case 'updateMarker':
      return a?.note !== undefined ? 'Wrote notes on a marker' : a?.end === null ? 'Made a section marker a point again' : a?.end !== undefined ? 'Stretched a marker over a section' : 'Changed a marker'
    case 'sequenceFromClips':
      return `Grouped clips into a sequence${a?.name ? ` "${a.name}"` : ''}`
    case 'nestSequence':
      return `Put the sequence "${a?.sequence}" into this one as a clip`
    case 'setBlend':
      return `Set the blend mode of a clip to ${typeof a === 'string' ? a : a?.mode}`
    case 'setProxies':
      return a?.on === false ? 'Stopped using lighter copies of video files in the preview' : 'Asked for lighter copies of heavy video files to edit with'
    case 'useProxies':
      return (typeof a === 'boolean' ? a : a?.on !== false) ? 'The preview shows the lighter copies' : 'The preview shows the original files'
    case 'setDenoise':
      return a?.level === 'off' ? 'Noise reduction off for a clip' : `Noise reduction (${a?.level}) on a clip's sound`
    case 'setChannels':
      return a?.channels === 'stereo' ? 'Sound of a clip: left and right as recorded again' : a?.channels === 'mix' ? 'Sound of a clip: both sides mixed to the middle' : `Sound of a clip: its ${a?.channels} side on both speakers`
    case 'setTrackMix': {
      const bits: string[] = []
      if (a?.reset) bits.push('back to plain')
      if (a?.db !== undefined) bits.push(a.db === null || a.db <= -100 ? 'silent' : `volume ${a.db > 0 ? '+' : ''}${a.db} dB`)
      else if (a?.volume !== undefined) bits.push(`volume x${a.volume}`)
      if (a?.pan !== undefined) bits.push(a.pan === 0 ? 'pan to the middle' : `pan ${Math.round(Math.abs(a.pan) * 100)}% ${a.pan < 0 ? 'left' : 'right'}`)
      if (a?.mute !== undefined) bits.push(a.mute ? 'muted' : 'unmuted')
      if (a?.solo !== undefined) bits.push(a.solo ? 'Solo on' : 'Solo off')
      if (a?.eq !== undefined) bits.push(a.eq === null || a.eq === false ? 'EQ off' : typeof a.eq === 'string' ? `EQ "${a.eq}"` : 'EQ changed')
      if (a?.comp !== undefined) bits.push(a.comp === null || a.comp === false ? 'compressor off' : typeof a.comp === 'string' ? `compressor "${a.comp}"` : 'compressor set')
      return `Mixer, ${Array.isArray(a?.track) ? a.track.join(', ') : a?.track}: ${bits.join(', ') || 'changed'}`
    }
    case 'setMaster': {
      const db = typeof a === 'number' ? a : a?.db
      return `Mixer: master volume ${db === undefined ? 'changed' : db === null || db <= -100 ? 'silent' : `${db > 0 ? '+' : ''}${db} dB`}`
    }
    case 'saveTemplate':
      return `Saved clips as a template${a?.name ? ` "${a.name}"` : ''}`
    case 'insertTemplate':
      return `Put the template "${typeof a === 'string' ? a : a?.template}" on the timeline`
    case 'deleteTemplate':
      return `Deleted the template "${typeof a === 'string' ? a : a?.template}"`
    case 'renameTemplate':
      return `Renamed a template to "${a?.name}"`
    case 'setSpeedRamp':
      return `Set a speed ramp on a clip (${Array.isArray(a?.points) ? a.points.map((q: { speed: number }) => `${Math.round(q.speed * 100)}%`).join(' to ') : 'several speeds'})`
    case 'moveKeyframe':
      return `Moved a keyframe to ${secs(a?.to)}`
    case 'setMaskOverTime':
      return `Set where a mask is at ${Array.isArray(a?.poses) ? a.poses.length : 'several'} moments, so it moves over time`
    case 'setMask':
      return a?.off || a?.shape === 'none' ? 'Took the mask off a clip' : `Set a clip's mask${a?.shape ? ` (${a.shape})` : ''}`
    case 'setAdjustment':
      return `Set an adjustment layer to ${Math.round((a?.amount ?? 1) * 100)}%`
    case 'setShortcut':
      return `Changed the shortcut for "${a?.command}" to ${Array.isArray(a?.keys) ? a.keys.join(', ') || 'no key' : a?.keys}`
    case 'resetShortcuts':
      return a?.command ? `Put the shortcut for "${a.command}" back to normal` : `Put the shortcuts back to ${a?.preset && a.preset !== 'default' ? `the "${a.preset}" set` : 'normal'}`
    case 'setVolume':
      return `Set the volume of a clip to ${a?.db !== undefined ? `${a.db} dB` : `${Math.round((a?.volume ?? 1) * 100)}%`}`
    case 'duck':
      return a?.off ? 'Took the ducking off the music' : `Ducked the music under the talking${a?.amount !== undefined ? ` by ${Math.abs(a.amount)} dB` : ''}`
    case 'matchLoudness':
      return `Matched the loudness of the selected sound to ${a?.target ?? -14} LUFS`
    case 'setMotion':
      if (a?.preset === null || a?.preset === '') return 'Took the animation off a title'
      if (a?.reset) return "Put an animated title's settings back to normal"
      if (a?.preset) return `Animated a title with "${a.preset}"`
      if (a?.set || a?.speed !== undefined || a?.delay !== undefined || a?.out !== undefined) {
        const what: string[] = []
        if (a.speed !== undefined) what.push(`speed ${Math.round(a.speed * 100)}%`)
        if (a.delay !== undefined) what.push(`starts after ${a.delay}s`)
        if (a.out !== undefined) what.push(a.out ? 'plays backwards at the end' : 'no longer plays backwards at the end')
        if (a.set) what.push(Object.entries(a.set).map(([k, v]) => `${k} ${v}`).join(', '))
        return `Changed an animated title's settings: ${what.join('; ')}`
      }
      return 'Changed the colors of an animated title'
    case 'saveStyle':
      return `Saved the ${a?.kind === 'captions' ? 'caption' : 'title'} style "${a?.name}"`
    case 'applyStyle':
      return `Put the style "${a?.name}" on ${a?.kind === 'captions' ? 'the captions' : 'a title'}`
    case 'deleteStyle':
      return `Removed the saved style "${a?.name}"`
    case 'addScene':
      return `Added a 3D shot${a?.name ? ` "${a.name}"` : ''}${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}${Array.isArray(a?.subjects) ? ` with ${a.subjects.length} thing${a.subjects.length === 1 ? '' : 's'} in it` : ''}`
    case 'setScene':
      return `Changed the look of a 3D shot (${Object.keys(a || {}).filter((k) => k !== 'id' && k !== 'ids').join(', ')})`
    case 'setCamera':
      if (a?.still && Object.keys(a).every((k) => ['id', 'ids', 'time', 'still'].includes(k))) return `Took a 3D shot's camera move away`
      return `Moved a 3D shot's camera (${Object.keys(a || {}).filter((k) => !['id', 'ids', 'time', 'key', 'live'].includes(k)).join(', ')})${a?.key ? ', with a keyframe' : ''}`
    case 'bakeFollow':
    case 'bakeCameraMovement':
      return 'Baked the camera movement into editable keys'
    case 'setCameraRig':
    case 'setCameraMovement':
    case 'setCameraFraming':
    case 'setCameraSmoothing':
    case 'setCameraTarget':
    case 'followSubject':
    case 'applyCameraPreset':
      return 'Changed camera movement ' + (a?.rig || a?.name || a?.subject || '')
    case 'clearCameraMovement': return 'Returned to the standard camera'
    case 'startCameraRecording': return 'Started a camera take'
    case 'stopCameraRecording': return 'Stopped the camera take'
    case 'cancelCameraRecording': return 'Discarded the camera take'
    case 'acceptCameraRecording': return 'Kept the camera take'
    case 'saveCameraPreset': return 'Saved a camera preset'
    case 'deleteCameraPreset': return 'Deleted a camera preset'
    case 'setCameraPath':
      return `Gave a 3D shot's camera a move through ${Array.isArray(a?.points) ? a.points.length : 0} moments`
    case 'addSubject':
      return `Put ${a?.name ? `"${a.name}"` : `a ${a?.color ? `${a.color} ` : ''}${Array.isArray(a?.parts) ? 'object' : a?.kind || 'person'}`} into a 3D shot${Array.isArray(a?.parts) ? `, built from ${a.parts.length} part${a.parts.length === 1 ? '' : 's'}` : ''}`
    case 'setSubject':
      return `Changed "${a?.subject}" in a 3D shot (${Object.keys(a || {}).filter((k) => !['id', 'ids', 'subject', 'time', 'key', 'live'].includes(k)).join(', ')})`
    case 'setSubjectPath':
      return `Gave "${a?.subject}" a way through a 3D shot (${Array.isArray(a?.points) ? a.points.length : 0} moments)`
    case 'removeSubject':
      return `Took "${a?.subject}" out of a 3D shot`
    case 'addShape':
      return `Added a shape${a?.preset ? ` ("${a.preset}")` : a?.style?.type ? ` (${a.style.type})` : ''}${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}`
    case 'setShape':
      return `Changed a shape (${Object.keys(a || {}).filter((k) => k !== 'id' && k !== 'ids').join(', ')})`
    case 'setKeyframe':
      return `Set a ${a?.prop} keyframe${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}${a?.value !== undefined ? ` (${a.value})` : ''}`
    case 'removeKeyframe':
      return `Removed a ${a?.prop} keyframe`
    case 'clearKeyframes':
      return a?.prop ? `Took the ${a.prop} animation off a clip` : 'Took the animation off a clip'
    case 'setKeyEase':
      return `Set a ${a?.prop} keyframe to ease "${a?.ease}"`
    case 'animate':
      return `Animated ${a?.prop} from ${a?.from} to ${a?.to}`
    case 'unlink':
      return 'Unlinked a clip from its sound'
    case 'link':
      return 'Linked clips together'
    case 'setLinkedSelection':
      return a ? 'Turned linked selection on' : 'Turned linked selection off'
    case 'setSpeed':
      return `Set the speed to ${Math.round(Number(a?.speed) * 100)}%`
    case 'freezeFrame':
      return `Added a ${secs(a?.duration ?? 2)} freeze frame${a?.at !== undefined ? ` at ${secs(a.at)}` : ''}`
    case 'setFreezeLength':
      return `Set a freeze frame to ${secs(a?.duration)}`
    case 'setTransform':
      return a?.reset ? 'Put a clip back to its normal place and size' : a?.fit ? `Made a clip ${a.fit === 'fill' ? 'fill the frame' : 'fit inside the frame'}` : `Moved / resized a clip (${Object.keys(a || {}).filter((k) => k !== 'ids').join(', ')})`
    case 'setFades':
      return `Set ${[a?.fadeIn !== undefined ? `fade in ${secs(a.fadeIn)}` : '', a?.fadeOut !== undefined ? `fade out ${secs(a.fadeOut)}` : '', a?.volume !== undefined ? `volume ${Math.round(a.volume * 100)}%` : ''].filter(Boolean).join(', ')}`
    case 'setDissolve':
      return a?.duration === 0 ? 'Removed a cross dissolve' : `Added a cross dissolve (${secs(a?.duration ?? 1)})`
    case 'cutWords':
      return a?.text ? `Cut "${String(a.text).slice(0, 80)}" out of the video` : 'Cut words out of the video'
    case 'cutTime':
      return 'Cut a stretch out of the timeline'
    case 'removeFillers':
      return 'Removed the filler words (um, uh ...)'
    case 'tightenPauses':
      return 'Tightened the long pauses'
    case 'setCaption':
      return a?.text !== undefined ? `Rewrote caption ${a.i} as "${String(a.text).slice(0, 80)}"` : `Changed the timing of caption ${a?.i}`
    case 'setCaptions':
      return a?.on === false ? 'Turned captions off' : a?.preset ? `Set the caption style to "${a.preset}"` : 'Changed the captions'
    case 'replaceInCaptions':
      return `Replaced "${a?.find}" with "${a?.replace}" in the captions`
    case 'addText':
      return `Added text "${String(a?.text ?? 'Your text').slice(0, 80)}"${a?.time !== undefined ? ` at ${secs(a.time)}` : ''}`
    case 'setText':
      return a?.text !== undefined ? `Changed a text to "${String(a.text).slice(0, 80)}"` : `Restyled a text (${Object.keys(a || {}).filter((k) => k !== 'id' && k !== 'ids').join(', ')})`
    case 'setClipColor':
      if (a?.color === null) return 'Removed the color correction'
      if (a?.look) return `Applied the "${a.look}" look`
      {
        // (the color wheels are said in words: "teal 40% in the shadows")
        const wheel = (where: string, w: unknown): string => {
          if (w === null || w === undefined) return `${where} wheel off`
          const one = (typeof w === 'object' ? w : { hue: w }) as { hue?: unknown; color?: unknown; amount?: unknown; strength?: unknown }
          const hue = one.hue ?? one.color
          const amount = Number(one.amount ?? one.strength)
          if (amount === 0) return `${where} wheel off`
          const strength = Number.isFinite(amount) ? ` ${Math.round(amount > 1 ? amount : amount * 100)}%` : ''
          const name = typeof hue === 'number' ? hueName(hue).toLowerCase() : hue === undefined ? '' : String(hue).toLowerCase()
          return `${name}${strength} in the ${where}`.trim()
        }
        const parts = Object.entries(a?.color || {}).flatMap(([k, v]) =>
          k !== 'wheels' ? [`${k} ${v}`] : v === null ? ['color wheels off'] : typeof v === 'object' ? Object.entries(v as Record<string, unknown>).map(([where, w]) => wheel(where, w)) : []
        )
        return `Adjusted color${parts.length ? ` (${parts.join(', ')})` : ''}`
      }
    case 'packageTo':
      return `Packaged the project into ${a?.dest}`
    case 'relinkSearch':
      return `Searched ${a} for the missing media`
    case 'relinkApply':
      return `Relinked ${Array.isArray(a) ? a.length : 0} file(s)`
    default:
      return `${name}${a == null ? '' : ` ${JSON.stringify(a).slice(0, 140)}`}`
  }
}

interface Ask {
  answer: string | null
  waiters: Set<() => void>
}

export interface Bridge {
  takeNotes: () => string[] // the queued note ids (and empties the queue)
  pendingNotes: () => number
}

// onNotes is called when the user sends notes and no AI is waiting on /wait-notes for them.
export function startBridge(getWin: () => BrowserWindow | null, onNotes: () => void = () => {}): Bridge {
  const token = crypto.randomBytes(16).toString('hex')
  const infoDir = path.join(os.homedir(), '.vedit')
  fs.mkdirSync(infoDir, { recursive: true })
  const infoFile = path.join(infoDir, BRIDGE_PORT === 3275 ? 'bridge.json' : `bridge-${BRIDGE_PORT}.json`)

  // ---- questions for the user ----
  const asks = new Map<string, Ask>()
  ipcMain.on('ask:answer', (_e, id: string, answer: string) => {
    const a = asks.get(id)
    if (!a) return
    a.answer = String(answer)
    a.waiters.forEach((w) => w())
    a.waiters.clear()
  })
  const waitForAnswer = (id: string, seconds: number): Promise<string | null> => {
    const a = asks.get(id)
    if (!a) return Promise.resolve(null)
    if (a.answer !== null || seconds <= 0) return Promise.resolve(a.answer)
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        a.waiters.delete(done)
        resolve(a.answer)
      }
      const timer = setTimeout(done, seconds * 1000)
      a.waiters.add(done)
    })
  }

  // ---- notes for an AI that is watching ----
  // A note the user saves goes into the queue. An AI waiting on /wait-notes gets it at once;
  // otherwise it stays queued until one starts waiting.
  const noteQueue: string[] = []
  const noteWaiters = new Set<() => void>()
  const showListening = () => {
    const w = getWin()
    if (w) w.webContents.executeJavaScript(`window.__vedit.listening(${noteWaiters.size > 0})`).catch(() => {})
  }
  ipcMain.on('notes:send', (_e, ids: string[]) => {
    for (const id of ids) if (!noteQueue.includes(id)) noteQueue.push(id)
    if (noteWaiters.size) [...noteWaiters].forEach((w) => w())
    else onNotes()
  })

  // ---- token meter: a rough count of what the editor sends to the AI ----
  const usage = { calls: 0, textTokens: 0, imageTokens: 0, images: 0 }
  const pushUsage = (win: BrowserWindow) =>
    win.webContents.executeJavaScript(`window.__vedit.usage(${JSON.stringify(usage)})`).catch(() => {})
  const countImage = (size: { width: number; height: number }) => {
    // Claude scales a picture so its long edge is at most ~1568 px and charges about (width x height) / 750 tokens.
    const k = Math.min(1, 1568 / Math.max(size.width, size.height))
    usage.images++
    usage.imageTokens += Math.round((size.width * k * size.height * k) / 750)
  }

  const js = (win: BrowserWindow, code: string) => win.webContents.executeJavaScript(code)
  const log = (win: BrowserWindow, kind: 'ai' | 'action', text: string) =>
    js(win, `window.__vedit.activity(${JSON.stringify(kind)}, ${JSON.stringify(text)})`).catch(() => {})

  async function capture(win: BrowserWindow, area: string, max: number): Promise<NativeImage> {
    // A window behind other windows may not have painted its latest state yet: ask for a fresh paint first.
    win.webContents.invalidate()
    await js(win, 'new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(true) } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 250) })').catch(() => {})
    let img: NativeImage
    if (area === 'viewer') {
      const r = await js(
        win,
        `(() => { const c = document.querySelector('.viewer-stage canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`
      )
      img = r
        ? await win.webContents.capturePage({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) })
        : await win.webContents.capturePage()
    } else img = await win.webContents.capturePage()
    const size = img.getSize()
    const long = Math.max(size.width, size.height)
    if (max > 0 && long > max) {
      img = img.resize({ width: Math.round((size.width * max) / long), height: Math.round((size.height * max) / long), quality: 'best' })
    }
    return img
  }

  const server = http.createServer(async (req, res) => {
    const win = getWin()
    const send = (code: number, body: unknown, countText = true) => {
      const text = JSON.stringify(body)
      // One request per connection. A connection kept open would be closed by the server after a few idle
      // seconds, and an AI tool sending its next request at that very moment would get "connection reset".
      res.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' })
      res.end(text)
      if (code === 200 && win) {
        usage.calls++
        if (countText) usage.textTokens += Math.ceil(text.length / 4)
        pushUsage(win)
      }
    }
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: 'bad token' })
    if (!win) return send(503, { error: 'no window' })
    const url = new URL(req.url || '/', `http://127.0.0.1:${BRIDGE_PORT}`)
    const q = url.searchParams
    const readBody = async () => {
      let body = ''
      for await (const chunk of req) body += chunk
      return JSON.parse(body || '{}')
    }
    try {
      if (req.method === 'GET' && url.pathname === '/state') {
        return send(200, await js(win, 'window.__vedit.getState()'))
      }

      if (req.method === 'GET' && url.pathname === '/screenshot') {
        const img = await capture(win, q.get('area') || 'window', Number(q.get('max') || 0))
        const size = img.getSize()
        if (!size.width) return send(500, { error: 'The editor window is minimized, so there is nothing to capture.' })
        countImage(size)
        if (q.get('inline')) return send(200, { mime: 'image/jpeg', data: img.toJPEG(85).toString('base64'), ...size }, false)
        const dir = q.get('dir') || path.join(os.tmpdir(), 'vedit-shots')
        fs.mkdirSync(dir, { recursive: true })
        const file = path.join(dir, `editor-${Date.now()}.png`)
        fs.writeFileSync(file, img.toPNG())
        return send(200, { path: file, ...size })
      }

      if (req.method === 'GET' && url.pathname === '/frame') {
        const time = q.get('time') === null ? 'null' : String(Number(q.get('time')))
        const max = Number(q.get('max') || 1280)
        const r = await js(win, `window.__vedit.frame(${time}, ${max})`)
        let img = r?.dataUrl ? nativeImage.createFromDataURL(r.dataUrl) : await capture(win, 'viewer', max)
        if (img.isEmpty()) img = await capture(win, 'viewer', max)
        const size = img.getSize()
        countImage(size)
        const out: Record<string, unknown> = { time: r?.time ?? null, ...size }
        if (q.get('dir')) {
          fs.mkdirSync(q.get('dir')!, { recursive: true })
          const file = path.join(q.get('dir')!, `frame-${Date.now()}.jpg`)
          fs.writeFileSync(file, img.toJPEG(88))
          return send(200, { ...out, path: file })
        }
        return send(200, { ...out, mime: 'image/jpeg', data: img.toJPEG(88).toString('base64') }, false)
      }

      if (req.method === 'POST' && url.pathname === '/action') {
        const { name, args } = await readBody()
        const r = await js(win, `window.__vedit.safeRun(${JSON.stringify(String(name))}, ${JSON.stringify(args ?? null)})`)
        if (!r.ok) return send(400, { error: r.error })
        const result = r.result
        if (!['seek', 'select', 'play', 'pause', 'toggle', 'answerQuestion', 'showDialog', 'reloadFromDisk', 'getCaptions', 'getTranscript', 'listStyles', 'listTemplates', 'getMixer', 'listMixPresets', 'showMixer', 'noiseStatus', 'proxyStatus', 'showCurves', 'getPlayers', 'listSequences', 'listBlendModes', 'listMotionPresets', 'listShapePresets', 'getScene', 'getCameraPresets', 'getCameraRig', 'getCameraPose', 'listSceneKinds', 'getKeyframes', 'selectAll', 'measureLoudness', 'measureMix', 'getLevels', 'listMarkers', 'openSource', 'setTool', 'setTargets', 'shuttle', 'listShortcuts', 'listExportPresets', 'setSnap', 'listTransitions', 'listLuts', 'stabilizeStatus', 'getLuts', 'listGuides', 'setGuides', 'searchMedia', 'listVersions', 'compareVersion'].includes(name) && !args?.dryRun) {
          log(win, 'action', describeAction(String(name), args))
        }
        return send(200, { ok: true, result: result ?? null })
      }

      if (req.method === 'POST' && url.pathname === '/activity') {
        const { text } = await readBody()
        if (text) await log(win, 'ai', String(text).slice(0, 600))
        return send(200, { ok: true })
      }

      if (req.method === 'POST' && url.pathname === '/ask') {
        const body = await readBody()
        const id = `q_${crypto.randomBytes(4).toString('hex')}`
        const question = { id, text: String(body.question || '').slice(0, 1000), options: (Array.isArray(body.options) ? body.options : []).map(String).slice(0, 6) }
        if (!question.text) return send(400, { error: 'question is required' })
        asks.set(id, { answer: null, waiters: new Set() })
        await js(win, `window.__vedit.ask(${JSON.stringify(question)})`)
        if (!win.isFocused()) {
          win.flashFrame(true) // blink the taskbar button until the user comes back
          win.once('focus', () => win.flashFrame(false))
        }
        const answer = await waitForAnswer(id, Math.min(600, Math.max(0, Number(body.wait ?? 45))))
        return send(200, answer === null ? { id, status: 'waiting' } : { id, status: 'answered', answer })
      }

      if (req.method === 'GET' && url.pathname === '/answer') {
        const id = q.get('id') || ''
        if (!asks.has(id)) return send(404, { error: 'unknown question id' })
        const answer = await waitForAnswer(id, Math.min(600, Math.max(0, Number(q.get('wait') ?? 45))))
        return send(200, answer === null ? { id, status: 'waiting' } : { id, status: 'answered', answer })
      }

      if (req.method === 'GET' && url.pathname === '/wait-notes') {
        const seconds = Math.min(280, Math.max(0, Number(q.get('wait') ?? 50)))
        let gone = false
        if (!noteQueue.length && seconds > 0) {
          await new Promise<void>((resolve) => {
            const done = () => {
              clearTimeout(timer)
              noteWaiters.delete(done)
              resolve()
            }
            const timer = setTimeout(done, seconds * 1000)
            noteWaiters.add(done)
            res.on('close', () => {
              gone = !res.writableEnded // the AI stopped waiting
              done()
            })
            showListening()
          })
          setTimeout(showListening, 2000) // a watching AI asks again straight away; don't flicker in between
        }
        if (gone) return
        const ids = noteQueue.splice(0)
        if (ids.length) await js(win, `window.__vedit.notesSent(${JSON.stringify(ids)})`) // (the page marks them as handed over)
        const s = await js(win, 'window.__vedit.getState()')
        const notes = (s.project.notes || []).filter((n: { id: string; resolved: boolean }) => ids.includes(n.id) && !n.resolved)
        return send(200, { status: notes.length ? 'notes' : 'none', file: s.file, fps: s.project.settings.fps, notes, rules: s.rules || '' })
      }

      if (req.method === 'GET' && url.pathname === '/usage') return send(200, usage)

      // Test hooks (real mouse/keyboard input, page queries). Only when the app is started with VEDIT_TEST=1.
      if (process.env.VEDIT_TEST && req.method === 'POST' && url.pathname === '/input') {
        const { events } = await readBody()
        for (const ev of events) {
          if (ev.wait) await new Promise((r) => setTimeout(r, ev.wait))
          else win.webContents.sendInputEvent(ev)
        }
        return send(200, { ok: true }, false)
      }
      if (process.env.VEDIT_TEST && req.method === 'POST' && url.pathname === '/eval') {
        const { code } = await readBody()
        return send(200, { result: (await js(win, code)) ?? null }, false)
      }

      send(404, { error: 'unknown endpoint' })
    } catch (e) {
      send(500, { error: (e as Error).message })
    }
  })
  server.on('error', () => {
    /* port busy: another editor window owns the bridge */
  })
  // Only the copy that really owns the port announces itself.
  server.on('listening', () => fs.writeFileSync(infoFile, JSON.stringify({ port: BRIDGE_PORT, token }, null, 2)))
  server.listen(BRIDGE_PORT, '127.0.0.1')
  return { takeNotes: () => noteQueue.splice(0), pendingNotes: () => noteQueue.length }
}
