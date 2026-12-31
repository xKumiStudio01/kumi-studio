#!/usr/bin/env node
// MCP server for Kumi Studio, the video editor. Lets Claude Code, Codex (or any MCP client) work
// on the project that is open in the editor: read the timeline, look at frames, run
// edits, read the user's notes, say what it is doing, and ask the user a question.
//
// No dependencies: speaks MCP (JSON-RPC, one JSON message per line) on stdin/stdout
// and talks to the running editor over its local bridge (see src/main/bridge.ts).
//
//   Claude Code:  .mcp.json in this folder already points here.
//   Codex:        add to ~/.codex/config.toml
//                   [mcp_servers.vedit]
//                   command = "node"
//                   args = ["<this folder>/tools/vedit-mcp.mjs"]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// a packaged copy: this script is in <the editor's folder>/resources/tools, and the program is two folders up
const NAME = 'Kumi Studio' // the editor's name (this file runs without the rest: src/shared/product.ts and package.json have it too)
const PACKAGED = path.join(ROOT, '..', process.platform === 'win32' ? NAME + '.exe' : NAME)
const START_FILE = fs.existsSync(PACKAGED) ? path.basename(PACKAGED) : 'Start ' + NAME + '.cmd'
const NOT_OPEN = NAME + ', the video editor, is not open. Call open_editor (or ask the user to double-click "' + START_FILE + '"), then try again.'

// ---------- bridge ----------
function bridgeInfo() {
  // read every time: the token changes whenever the app restarts
  return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', process.env.VEDIT_PORT ? `bridge-${process.env.VEDIT_PORT}.json` : 'bridge.json'), 'utf8'))
}
async function bridge(method, route, body) {
  let info
  try {
    info = bridgeInfo()
  } catch {
    throw new Error(NOT_OPEN)
  }
  let res
  try {
    res = await fetch(`http://127.0.0.1:${info.port}${route}`, {
      method,
      headers: { Authorization: `Bearer ${info.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  } catch {
    throw new Error(NOT_OPEN)
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Editor returned ${res.status}`)
  return json
}
const action = (name, args) => bridge('POST', '/action', { name, args }).then((r) => r.result)

// ---------- formatting ----------
function tc(t, fps) {
  const f = Math.round(fps)
  const total = Math.round(Math.max(0, t) * fps)
  const p = (n) => String(n).padStart(2, '0')
  const secs = Math.floor(total / f)
  return `${p(Math.floor(secs / 3600))}:${p(Math.floor(secs / 60) % 60)}:${p(secs % 60)}:${p(total % f)}`
}
const sec = (t) => Number(t).toFixed(3)

function timelineText(s) {
  const p = s.project
  const fps = p.settings.fps
  const media = new Map(p.media.map((m) => [m.id, m]))
  const lines = []
  lines.push(`Project: ${p.name}   File: ${s.file || '(not saved yet, so Live sync is off)'}${s.dirty ? '   [unsaved changes]' : ''}`)
  lines.push(`Sequence: ${p.settings.width}x${p.settings.height} at ${fps} fps, ${sec(s.duration)}s long (${tc(s.duration, fps)})`)
  lines.push(`Playhead: ${sec(s.playhead)}s (${tc(s.playhead, fps)})${s.playing ? ', playing' : ''}`)
  if (Object.keys(p.transcripts || {}).length) lines.push('Transcribed: run_action getTranscript gives the spoken words with times; cutWords / removeFillers / tightenPauses edit by them')
  if (p.captions) lines.push(`Captions: ${p.captions.on ? 'on' : 'off'}, style "${p.captions.style.name}", ${Object.keys(p.transcripts || {}).length} file(s) transcribed (run_action getCaptions lists them)`)
  lines.push(s.range ? `In/Out range: ${sec(s.range.start)}s to ${sec(s.range.end)}s (${sec(s.range.end - s.range.start)}s)` : 'In/Out range: none')
  if (s.offline.length) lines.push(`OFFLINE media: ${s.offline.map((id) => media.get(id)?.name || id).join(', ')}`)
  const open = (p.notes || []).filter((n) => !n.resolved).length
  if (open) lines.push(`Open notes from the user: ${open} (call get_notes)`)
  // the owner's rules for every video: said once here, where every AI starts
  if (s.rules) lines.push('', s.rules)
  lines.push('')
  lines.push('Tracks, top layer first. Each clip: [id] start-end on the timeline (seconds), file, source in-point.')
  const order = [...p.tracks.filter((t) => t.kind === 'video').reverse(), ...p.tracks.filter((t) => t.kind === 'audio')]
  for (const t of order) {
    const clips = p.clips.filter((c) => c.trackId === t.id).sort((a, b) => a.start - b.start)
    const flags = [t.hidden && 'hidden', t.muted && 'muted', t.locked && 'locked'].filter(Boolean).join(', ')
    lines.push(`${t.name}${flags ? ` (${flags})` : ''}: ${clips.length ? '' : 'empty'}`)
    for (const c of clips) {
      const m = media.get(c.mediaId)
      const sel = s.selection.includes(c.id) ? ' *selected*' : ''
      const link = c.linkId ? ` link=${c.linkId}` : ''
      const color = c.color ? ` color(b=${c.color.brightness} c=${c.color.contrast} s=${c.color.saturation})` : ''
      if (c.kind === 'shape' && c.shape) {
        const h = c.shape
        const keyed = Object.keys(c.keys || {})
        lines.push(`  [${c.id}] ${sec(c.start)}-${sec(c.start + c.duration)}  SHAPE ${h.type}${h.name ? ` "${h.name}"` : ''}  at x=${h.x} y=${h.y} size ${h.w}x${h.h}  fill ${h.fill}${h.gradient !== 'none' ? ` ${h.gradient} gradient to ${h.fill2}` : ''}${keyed.length ? `  (keyframes on ${keyed.join(', ')})` : ''}${sel}`)
        continue
      }
      if (c.kind === 'scene' && c.scene) {
        const sc = c.scene
        const keyed = Object.keys(c.keys || {})
        lines.push(`  [${c.id}] ${sec(c.start)}-${sec(c.start + c.duration)}  3D SHOT${c.name || sc.name ? ` "${c.name || sc.name}"` : ''}  ${sc.movement ? sc.movement.rig + ' ' + (sc.movement.subject || '') + ' ' : sc.baked ? 'baked ' : ''}camera orbit ${sc.camera.orbit} rise ${sc.camera.rise} dist ${sc.camera.dist} lens ${sc.camera.lens}  in it: ${sc.subjects.map((x) => `${x.id} ${x.name ? `"${x.name}" ` : ''}${x.kind}`).join(', ') || 'nothing'}${keyed.length ? `  (keyframes on ${keyed.join(', ')})` : ''}${sel}  (getScene says it in full)`)
        continue
      }
      if (c.kind === 'text' && c.text) {
        const t = c.text
        lines.push(`  [${c.id}] ${sec(c.start)}-${sec(c.start + c.duration)}  TEXT ${JSON.stringify(t.text)}  font "${t.font}" size ${t.size} color ${t.color} at x=${t.x} y=${t.y}${t.box ? ' box' : ''}${sel}`)
        continue
      }
      const keyed = Object.keys(c.keys || {})
      const fx = [keyed.length ? `keyframes on ${keyed.join(', ')}` : '', c.freeze ? 'freeze frame' : c.speed ? `speed ${Math.round(c.speed * 100)}%` : '', c.reverse ? 'plays BACKWARDS (src-in counts from the end of its file)' : '', c.anim ? `motion ${c.anim.preset}` : '', c.transform ? 'placed' : '', c.fadeIn ? `fade in ${c.fadeIn}s` : '', c.fadeOut ? `fade out ${c.fadeOut}s` : '', c.dissolve ? `dissolve ${c.dissolve}s` : ''].filter(Boolean).join(', ')
      lines.push(`  [${c.id}] ${sec(c.start)}-${sec(c.start + c.duration)}  ${c.name || m?.name || 'missing media'}  src-in ${sec(c.in)}${link}${color}${fx ? `  (${fx})` : ''}${sel}`)
    }
  }
  lines.push('')
  lines.push(`Media (${p.media.length}):`)
  const binName = new Map((p.bins || []).map((b) => [b.id, b.name]))
  for (const m of p.media) {
    const dims = m.width ? ` ${m.width}x${m.height}` : ''
    const folder = binName.has(m.binId) ? `  (folder: ${binName.get(m.binId)})` : ''
    lines.push(`  [${m.id}] ${m.name}  ${m.kind}${dims}${m.duration ? ` ${sec(m.duration)}s` : ''}${folder}`)
  }
  if ((p.bins || []).length) lines.push(`Folders in Media: ${p.bins.map((b) => b.name).join(', ')}`)
  // an empty project is where every new job starts: say how to fill it, or an AI reports "nothing here" and stops
  if (!p.media.length && !(p.clips || []).length)
    lines.push(
      '',
      'This project is EMPTY. That is normal for a new one, and you can fill it yourself: ask the user which folder their footage is in, then run_action importFolder {path} (or importPaths {paths: [...], placeAt: 0} to also lay the files on the timeline one after another). To carry on with a saved project instead: run_action open <file.vedit>. Save a new project once with run_action saveTo <file.vedit> so Live sync keeps it saved; ask the user where. If you are bringing over an edit you made outside the editor: its effects come too, each as a clip of its own (see addOverlay under run_action).'
    )
  return lines.join('\n')
}

// the owner's rules for every video, put in front of the notes they go with
const withRules = (content, rules) => (rules ? [{ type: 'text', text: rules }, ...content] : content)
// What an AI is told when several notes arrive in one go (the same words as BATCH in src/main/agent.ts,
// which the editor's own helper gets: keep the two alike).
const BATCH = [
  'These notes were sent TOGETHER, after the user went through the edit: they are one list of revisions, not separate jobs.',
  '- Read every note and the whole timeline before you change anything, then decide the order.',
  "- If one note removes or replaces a part that another note asks you to improve, do the removal and say in the other note's reply that the part is gone.",
  '- A change that makes the video shorter or longer moves everything after it, and the notes move with the edit: before working on a note, call get_notes again for where it is now instead of trusting the time listed here.',
  '- If two notes ask for opposite things, ask_user which one counts.'
].join('\n')

function notesContent(notes, projectFile, fps, withPictures) {
  const dir = projectFile ? path.dirname(projectFile) : null
  const content = []
  let pictures = 0
  for (const n of notes) {
    const area = n.area ? ` circled area x=${n.area.x.toFixed(2)} y=${n.area.y.toFixed(2)} w=${n.area.w.toFixed(2)} h=${n.area.h.toFixed(2)}` : ''
    const file = n.image && dir ? path.resolve(dir, n.image) : null
    let line = `[${n.id}] at ${sec(n.time)}s (${tc(n.time, fps)}) from ${n.author === 'ai' ? 'the AI' : 'the user'}${n.resolved ? ' (done)' : ''}:${area}\n  "${n.text}"`
    if (n.reply) line += `\n  reply so far: "${n.reply}"`
    if (file) line += `\n  picture: ${file}`
    else line += '\n  (no picture: use get_frame at this time to see the frame)'
    content.push({ type: 'text', text: line })
    if (file && withPictures && pictures < 6 && fs.existsSync(file)) {
      content.push({ type: 'image', data: fs.readFileSync(file).toString('base64'), mimeType: /\.png$/i.test(file) ? 'image/png' : 'image/jpeg' })
      pictures++
    }
  }
  return content
}

// ---------- tools ----------
const text = (t) => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 2) }] })
const image = (r, caption) => ({
  content: [
    { type: 'text', text: caption },
    { type: 'image', data: r.data, mimeType: r.mime }
  ]
})
const waitSeconds = (v, dflt) => Math.min(300, Math.max(0, Number(v ?? dflt)))

const ACTIONS_HELP = `Editor actions (times are seconds; they snap to whole frames):
- seek <seconds>                       move the playhead
- play / pause / toggle
- select [clipId, ...]                 select clips (linked video+audio are selected together)
- split                                cut the selected clips under the playhead, or every clip under it if none is selected there
- delete / rippleDelete                remove the selected clips (ripple closes the gap)
- importPaths {paths: [...], placeAt?, bin?}   bring files into the project; placeAt puts them on the timeline one after another; bin: name of a
                                       folder in the Media panel to file them in (made if it does not exist)
- importFolder {path}                  bring in a whole folder from disk: it becomes a folder in the Media panel with the media found inside
- addBin {name?, mediaIds?} / renameBin {bin, name} / deleteBin {bin} / moveToBin {mediaIds, bin}
                                       folders in the Media panel, to keep related media together (bin = folder name or id; moveToBin with bin: null
                                       takes media out). They only organize the list: nothing moves on disk, and deleting a folder keeps its media.
- place {mediaId, time, videoTrack?, audioTrack?}   put a media item on the timeline. Only a track you NAME gives way to it (what is
                                       there is replaced). Name none and nothing is replaced: it lands where there is room, V1 / A1
                                       first, then the next free tracks, then a new track. Name one and its other half (the sound of
                                       a picture, the picture of a sound) finds free room by itself.
- addOverlay {path | mediaId, time?, duration?, blend?, name?, track?, sound?, bin?}   AN EFFECT MADE OUTSIDE THE EDITOR (a flare, a light
                                       leak, particles, a glow, an animated graphic you rendered in code) laid over the picture as a clip
                                       of its own, in one step: the file is brought in (Media folder "Effects"; bin: another name, or null),
                                       goes on a free video track ABOVE everything that shows during its stretch (a new track when
                                       needed; nothing is ever replaced), and gets its blend mode and name. time = where it starts
                                       (default: the playhead), duration = shorter than the file. blend: "screen" for an effect rendered
                                       on BLACK (black disappears), "add" for a stronger one, "multiply" for one on white; leave it out
                                       for a file with see-through parts (a WebM with an alpha channel, a PNG). sound: true brings the
                                       file's sound along. Returns {ids, track, text}.
                                       BRINGING AN EDIT OVER: when you made or changed a video OUTSIDE the editor (ffmpeg, a script, any
                                       tool) and the user wants that edit in the editor, rebuild it from the ORIGINAL footage with the
                                       editor's own clips and settings, and carry EVERY effect over in the same go, without being asked:
                                       1. what the editor has itself (color, LUTs, blur, sharpen, speed, reverse, fades, transitions,
                                          masks, blend modes, titles, shapes, captions, adjustment layers): set it with those actions,
                                          so the user can still change it;
                                       2. anything that lies OVER the picture: render it alone, the length it lasts, at the sequence's
                                          size and frame rate, on black (or see-through), one file per effect, and addOverlay each at
                                          its moment. Never bake it into the footage;
                                       3. only a change to the footage's own pixels that the editor has no setting for (a warp, a
                                          glitch that moves the picture): render that ONE clip with it as a new file (never over the
                                          original), use it in place of the clip, and tell the user which clips that is.
                                       Keep rendered files in a folder beside the project file (ask where when the project is not
                                       saved yet), never in a temp folder: the project needs them for as long as it exists. Then say
                                       which effects came over as layers, which as settings, and name any that could not be carried over.
- moveClips {ids, by, solo?}           slide clips along the timeline by "by" seconds (negative = earlier); linked audio follows unless solo: true
- unlink {ids?} / link {ids?}          unlink a video clip from its own sound for good (each then moves and trims alone), or link clips together.
                                       setLinkedSelection false makes clicks, moves and trims handle linked clips one at a time without unlinking them.
- trimClip {id, edge, by, solo?}       edge "start" or "end"; lengthen or shorten that edge by "by" seconds (at the end, negative = shorter). solo: true leaves linked clips alone
- setRange {in?, out?}                 mark the In/Out range; null clears a point; "out" is where the range ends
- markIn / markOut / clearRange        the same, at the playhead
- markSelection {ids?}                 In and Out around clips in one step: those clips, else the selected ones, else the clip under the playhead
- addNote {time?, text, area?, author:"ai"}   pin a note to a frame for the user
- replyNote {id, reply, resolved?}     answer a user's note
- resolveNote {id, resolved?} / deleteNote <id>
- getNoteSending                       how the user's notes reach an AI: mode "hold" (they wait until the user presses Send notes) or "now"
                                       (each goes as it is saved), who gets them, and how many are waiting / on their way / without an answer.
                                       setNoteSending {mode} changes it: only when the user asks. Sending the notes is the user's own button.
- addText {text, time?, duration?, track?, style?}   add a title / text clip (default: at the playhead, 5 seconds, on a free track above the video). Returns its clip id.
- setText {id, ...}                    change a text clip: text, font, size (percent of frame height), color "#rrggbb", bold, italic, align "left|center|right",
                                       x and y (centre of the text, 0..1 of the frame; 0.5/0.5 = middle, y 0.82 = lower third), outline (0 = none), outlineColor,
                                       shadow, box, boxColor, boxOpacity, opacity. style in addText takes the same keys.
                                       Text clips are moved, trimmed, split and deleted like any other clip.
- listStyles                           the styles for titles and captions: ready-made ones and the user's saved ones ({text: [{name, saved}], captions: [...]}).
                                       Saved styles are kept with the editor, not in a project, so they are the user's house style across videos: prefer them.
- applyStyle {kind, name, ids?}        put a style on text clips (kind "text"; ids or the selection) or on the captions (kind "captions")
- saveStyle {kind, name, id?}          save the style of a text clip (kind "text") or of the captions (kind "captions") under a name, for every project.
                                       Only when the user asks to save a style. deleteStyle {kind, name} removes a saved one.
- addText also takes look: "<name>"    start a new title from a saved or ready-made style (for example look: "Lower third")
- listMotionPresets                    the 12 animated-title presets: [{name, what, text}] ("text" says how the title's lines are used).
                                       Stomp, Glitch, Split Reveal, Stencil Spray, Word Swap, Counter Roll, Stack Build, Flip Board, Z-Push, Cube Rotate, Stamp, Engraved.
- setMotion {ids?, preset?, accent?, second?, speed?, delay?, out?, set?, reset?}   animate text clips with a preset (preset: null takes it off).
                                       accent / second: "#rrggbb" colors. speed: 2 = twice as fast. delay: seconds before it starts. out: true = it also plays
                                       backwards at the end of the clip (not for Word Swap, Counter Roll, Cube Rotate). set: the preset's own settings by id,
                                       from listMotionPresets[].settings (times in frames at 30 a second), e.g. {gap: 4, bounce: 0.6}. reset: true = as approved.
                                       The title's own lines feed the preset, so put each line or word where the preset expects it.
- addText also takes motion: "<name>"  a new animated title, for example addText {text: "WE FIX\\nBIKES\\nSCOOTERS", motion: "Word Swap"}. Give it 2 seconds or more.
                                       Check the result with get_frame at a few moments of the move, not only at the end.
- transcribe {mediaIds?, redo?, captions?}   speech to text on the user's PC for the files on the timeline, and turn captions on (captions: false = only transcribe,
                                       for editing by transcript). Usually takes well under the clip's length.
- getTranscript                        EDITING BY TRANSCRIPT. What is said on the timeline, in order: {text, tokens: [{i, start, end, w} or {i, start, end, pause: "silent"|"sound"}]}.
                                       Times are timeline seconds. Read this to find the part the user is talking about ("cut the bit about the magazine").
- cutWords {text} or {from, to}        cut words out of the video: every track is cut and the gap closes. text: the words as spoken ("Upset a lot of people");
                                       all: false = only the first time it is said. from/to: token numbers from getTranscript (both included) - they change after every cut,
                                       so read getTranscript again before the next cutWords by number, or cut by text.
- cutTime {start, end} or [{start, end}, ...]   remove stretches of timeline time and close the gaps (several at once are all in the timeline's current times)
- removeFillers {words?, dryRun?}      take out "um", "uh" and the like, or your own list (words: ["you know", "basically"]). dryRun: true only reports what it found.
- tightenPauses {longerThan?, leave?, dryRun?}   shorten silent pauses longer than longerThan (0.75) seconds to about leave (0.35) seconds. Pauses with sound (music, action) are left alone.
                                       All of these are one undo step each, skip locked tracks, and move notes and the In/Out range with the cut.
- getCaptions                          the captions as they show right now: [{i, start, end, text}] in timeline seconds. They follow the cuts automatically.
- setCaption {i, text?, start?, end?, splitAt?, joinNext?}   change caption number i: rewrite its words (it keeps its timing), set when it starts and/or ends
                                       (timeline seconds; it cannot run into the captions around it), split it before word number splitAt, or join it with the next.
                                       A caption changed by hand keeps exactly its words from then on. Read getCaptions again after each change (numbers shift).
- replaceInCaptions {find, replace}    fix a misheard word or phrase everywhere ("for tea" -> "forty")
- setCaptions {on?, preset?, style?, vocab?}   preset: "Clean", "Boxed", "Pop", "Karaoke", "One word". style: {font, size, color, y, uppercase, highlight, highlightColor,
                                       outline, box, maxChars...}. vocab: names and words the speech engine should get right (then transcribe with redo: true)
- addScene {time?, duration?, track?, name?, camera?, subjects?, empty?, ground?, sky?, grid?, shade?, grey?}   3D SHOTS (previz): a clip that is a small 3D scene the editor draws:
                                       a camera, and stand-ins made of blocks, each in ONE flat colour. It is for working a shot out BEFORE it is filmed or
                                       generated: where the camera is, what lens, who is where and how they move. Its export is the reference clip a video
                                       model is given, and the flat colours are how the prompt names things ("the red person runs to the blue vehicle").
                                       Lengths are metres, angles degrees; x = to the right, z = towards the front (the camera at orbit 0), y = up.
                                       subjects: [{kind, name?, color?, x?, y?, z?, turn?, size?}] with kind person | vehicle | creature | box | ball | tree |
                                       wall | building (listSceneKinds says what each is), or {parts: [...]} for an object you build (see addSubject) and color "#rrggbb" or red, blue, yellow, green, orange, purple, pink,
                                       teal, white, black, grey, brown. Without subjects it starts with one person; empty: true starts with none.
                                       camera: {orbit, rise, dist, pan, tilt, roll, lens, shake, x, y, z} (see setCamera). Returns the clip's id and each subject's id.
                                       ONE SHOT IS ONE CLIP: a storyboard of five shots is five 3D shots in a row on the timeline, each as long as its shot.
- getScene {id?, time?}                a shot in numbers and words: the camera, every subject with where it stands AND where it shows in the picture (percent from
                                       the left and top; "NOT in the picture" when the camera does not see it), and what is animated. Read it after you change a
                                       shot, and look with get_frame: a shot is only right when the picture shows it.
- setCamera {id?, time?, key?, angle?, lookAt?, fit?, reset?, still?, orbit?, rise?, dist?, pan?, tilt?, roll?, lens?, shake?, x?, y?, z?}   move a shot's camera. orbit: degrees around
                                       what it looks at (0 = from the front, 90 = from the right, 180 = from behind). rise: degrees above the horizon (0 = level,
                                       90 = straight down; below 0 = from the ground looking up). dist: metres away. pan / tilt: turned on the spot. roll: the
                                       horizon tipped. lens: millimetres (18 to 28 wide, 35 normal, 85 and up close and flat). shake: hand-held wobble in degrees.
                                       x, y, z: the point it looks at; lookAt: a subject instead. angle: a ready-made one (front, threequarter, side, behind,
                                       high, top, low). fit: true moves the camera back and aims it so that EVERYTHING in the shot is in the picture (fit: "s3" or
                                       a list: those subjects), keeping its angle and lens: use it after building a scene, then look with get_frame.
                                       reset: true = the camera of a new shot, standing still. still: true = take the camera's MOVE away (all its keyframes in the shot) and leave it as it is at time: do that before you frame a shot afresh. A setting that is animated gets a keyframe at time; key: true gives
                                       every setting named a keyframe.
- getCameraRig / getCameraPose {id?, time?} returns movement, pose, tracks, baked, warning and recording state. getScene includes movementInfo.
- getCameraPresets {} lists rig ids, paths, field names with ranges/defaults, builtIn and custom recipes.
- setCameraRig / setCameraMovement {id?, rig, ...settings} standard, tripod, dolly, steadicam, handheld, shoulder, drone, fpv, crane, vehicle, orbit.
  Settings include responseMs, weight, smoothing, angular, damping, drift, frequency, seed, stabilisation, bank, travel, lift, sweep, maxSpeed (XYZ rail), maxTurn (keyed angles), sensor, dof, breathing, aperture, focus, endFocus, autofocus, samples, shutter, horizon, avoid, clearance, path (keys/linear/curve) and constant (even speed along XYZ).
- followSubject {id?, subject, follow?, aim?, relative?, bearing?, distance?, height?, responseMs?, lookAhead?, frameX?, frameY?} continuous. Bearing adds degrees to Orbit, height offsets the centre in metres. Follow false + aim true tracks from a fixed viewpoint. Aim false keeps manual orientation.
  setCameraTarget, setCameraFraming and setCameraSmoothing merge settings the same way. Subject null detaches. Frame coordinates 0.05..0.95 from top left.
- applyCameraPreset {id?, name, subject?} / saveCameraPreset {id?, name, previous?, recipe?} / deleteCameraPreset {name}. Custom presets are local. Use previous to rename.
- startCameraRecording {id?, range?:{start,end}} plays a shot for manual operation. stopCameraRecording {smoothing?:0..1,tolerance?,accept?} reviews it. acceptCameraRecording or cancelCameraRecording {}.
- bakeCameraMovement {id?,replace?,simplify?,tolerance?} samples the combined move into all cam tracks. Existing keys require replace:true. Split over 36000 frames. clearCameraMovement {id?} returns to Standard with the authored keys.
- bakeFollow {id?,subject,responseMs?,replace?} on a standard camera, replaces only target keys.
- setCameraPath {id?, points: [{time, orbit?, rise?, dist?, lens?, x?, ...}], ease?, replace?}   a camera MOVE: where it is at several moments (timeline seconds);
                                       it glides between them (ease "inout" = gently away and gently in). A push-in is dist from 10 to 4; an orbit is orbit from
                                       0 to 90; a crane up is rise from 5 to 40.
- addSubject {id?, kind?, parts?, name?, color?, x?, y?, z?, turn?, size?}   put something into a shot. turn 0 faces the front; size 1 = real size (a person is 1.8 m).
                                       ANYTHING THAT IS NOT IN THE LIST OF KINDS YOU BUILD YOURSELF, with parts: a list of solids that together are one
                                       object (a chest with a lid, an arch, a bridge, a cliff, a ramp, a table, a doorway). Each part is
                                       {shape: "box" | "ball" | "cyl" | "cone", at: [x, y, z], size: [wide, high, deep], turn?: [x, y, z], axis?, tone?, color?}:
                                       at = the part's MIDDLE in metres, on an object that stands on the ground at y 0 and faces +z (so a box 1 high
                                       that stands on the ground is at y 0.5); turn = degrees about x, then y, then z, around the part's own middle
                                       ([0, 0, 20] leans it sideways, [-15, 0, 0] makes a ramp of a flat box); axis "x" or "z" lays a cylinder or cone
                                       down; tone 0.6 = that part darker, 1.3 = lighter; color = that part alone in another colour. Up to 80 parts.
                                       The object is then ONE subject: it is placed, turned, sized, coloured, moved and animated as a whole (x, y, z,
                                       turn, size), and setSubject {subject, parts} rebuilds it. Build the set from several objects (each cliff, each
                                       prop) rather than one huge one, so the user can drag each. Keep ONE colour per thing a prompt will name.
                                       A treasure chest: parts [{shape: "box", at: [0, 0.3, 0], size: [1, 0.6, 0.6]}, {shape: "cyl", at: [0, 0.6, 0],
                                       size: [1, 0.6, 0.6], axis: "x"}, {shape: "box", at: [0, 0.45, 0.31], size: [0.14, 0.18, 0.04], tone: 0.5}].
- setSubject {id?, subject, time?, key?, x?, y?, z?, turn?, tip?, lean?, size?, kind?, name?, color?, parts?, hidden?, keep?}   change one (subject: its id "s1",
                                       its name, or its colour). tip: degrees tipped forward about its own left-right line, around its own zero
                                       point (below 0 = back); lean: degrees leaned to its left. A ROLLING ball: build it with its parts around
                                       [0, 0, 0], stand it at y = its radius, face it the way it goes, and animate tip (360 for every turn: one turn
                                       carries it 3.14 x its width). A LID THAT OPENS: make the lid an object of its own whose zero point is the
                                       hinge, and animate its tip from 0 to about -100. Someone ducking aside: lean 20 or -20 for a moment.
- setSubjectPath {id?, subject, points: [{time, x?, y?, z?, turn?, tip?, lean?, size?}], ease?, replace?}   how a subject MOVES through the shot: where it is at several moments.
                                       Turn it the way it goes. Someone walking covers about 1.4 m a second, someone running 5, a car in town 14.
- removeSubject {id?, subject} · setScene {id?, name?, ground?, sky?, grid?, shade?, sunTurn?, sunRise?, grey?}   shade 0 = flat colours (best as a reference), 1 = sun and shadows.
                                       grey: true makes the shot a GREY BOX: everything is drawn in greys and lit, with no outlines and no metre
                                       lines, and only subjects with keep: true (setSubject {subject, keep: true}) have their colour. Two ways to
                                       hand a shot to a video model, and they suit different models:
                                       - FLAT COLOURS (grey off) for a model that follows a reference loosely and needs to be told what is what;
                                       - A GREY BOX for a model that takes a reference video along with pictures (reference-to-video). The prompt
                                         then says that the grey video gives the cuts, the camera, the timing, where things are and how big,
                                         and NOTHING about the look; says what each coloured shape stands for; and lists the grey shapes under
                                         what must not appear. The look comes from reference pictures (a character sheet, each place empty).
                                       A model that EDITS a video (video-to-video) repaints what it is given and keeps every shape in it: a boulder
                                       built from a ball and a box comes back as a rock with a box in it. So whatever the look: build a stand-in
                                       with the OUTLINE of the real thing and no detail the real thing does not have.
                                       A STORYBOARD OR A WHOLE SCENE (several shots: a wide one, a mid one, a close-up) is a ROW of 3D shots, one
                                       addScene for each shot, one after another on the timeline. A shot knows nothing of the one before, so
                                       give EVERY shot the whole set (the same subjects with the same ids and parts) and put what moved where
                                       the last shot left it; then each shot gets its own camera and its own moves. A figure in a pose (running,
                                       arms up, reaching) is an object you build in that pose for that shot: limbs do not move during a shot,
                                       the whole figure does (place, turn, tip, lean). Add a marker over each shot (addMarker {time, end, name,
                                       note}) with what happens in it and the prompt for a video model, naming things by their colours. Look
                                       at each shot with get_frame, at a moment of its action, before you say it is done.
                                       The camera's and the subjects' moves are ordinary keyframes under the names cam.orbit, cam.rise, cam.dist, cam.pan, cam.tilt,
                                       cam.roll, cam.lens, cam.shake, cam.x, cam.y, cam.z and <subject id>.x, .y, .z, .turn, .tip, .lean, .size: setKeyframe, animate, moveKeyframe,
                                       getKeyframes and clearKeyframes take them. To hand a shot to a video model: exportTo with range set to the clip.
- addShape {preset?, time?, duration?, track?, style?, square?}   SHAPES: a box, circle, triangle or line drawn by the editor, in a color or a gradient.
                                       preset: a ready-made one from listShapePresets ("Rectangle", "Circle", "Line", "Lower-third bar", "Underline",
                                       "Bottom gradient", "Vignette", "Color background", "Pop-in badge"). style: {type "rect"|"ellipse"|"triangle"|"line",
                                       x, y (where its anchor sits, 0..1 of the frame), w, h (0..1 of the frame's width / height; a line's h is its thickness),
                                       anchor "center"|"left"|"right"|"top"|"bottom" (it grows and turns about that point), rotation, fill "#rrggbb", fillAlpha,
                                       gradient "none"|"linear"|"radial", fill2, fill2Alpha, angle (0 = left to right, 90 = top to bottom), stroke, strokeWidth,
                                       radius (0..1 rounded corners), opacity, noFill, name}. square: true = as tall as it is wide in pixels.
- setShape {ids?, ...style}            change shape clips. Shapes take keyframes like everything else, plus "rotation", "w" and "h":
                                       a bar that wipes in = anchor "left" + animate {prop: "w", from: 0, to: 0.6, ease: "out"}; a pop = animate scale 0 -> 1.
                                       Build graphics from shapes + titles + keyframes so the user can edit every part afterwards.
- animate {ids?, prop, from, to, start?, end?, ease?}   KEYFRAMES. One move in one call: prop goes from "from" to "to" between start and end
                                       (timeline seconds; default the whole clip). prop: "x", "y" (centre of the picture, 0..1 of the frame), "scale"
                                       (video: 1 = fits the frame; titles: 1 = their own size), "opacity" (0..1), "volume" (audio clips, 1 = normal).
                                       ease: "linear", "in", "out", "inout", "hold". Replaces the keyframes that property had.
                                       A slow push-in: animate {ids, prop: "scale", from: 1, to: 1.15, ease: "inout"}.
- setKeyframe {ids?, prop, time?, value?, ease?}   one keyframe (time: timeline seconds, default the playhead; value default: what it is there now).
                                       Build longer moves with several of these. ease is how the move LEAVES this keyframe.
- removeKeyframe {ids?, prop, time?} / clearKeyframes {ids?, prop?} / setKeyEase {ids?, prop, time?, ease} / getKeyframes {id}
                                       Keyframes follow the footage through trims, splits and speed changes, and export exactly as previewed.
                                       Everything animated this way stays editable by the user in the Clip tab: prefer it to anything baked in.
- setSpeed {ids?, speed, ripple?}       play clips faster or slower: 2 = twice as fast, 0.5 = slow motion, 1 = normal. The clip gets shorter or longer;
                                       ripple (default true) moves the clips after it along. Linked sound follows and keeps its pitch. Captions follow too.
- freezeFrame {at?, duration?, id?}    hold the frame at a moment (default: the playhead) for duration seconds (default 2). The clip is cut there, the still
                                       goes in and everything after moves later. Returns the still's clip id.
                                       setFreezeLength {id?, duration} makes a freeze frame longer or shorter (later clips move along).
- setTransform {ids?, x?, y?, scale?, opacity?, rotation?, flipH?, flipV?, crop?, fit?, reset?}   place a video / picture clip in the frame. x, y: its centre, 0..1 of the frame
                                       (0.5 = middle). scale: 1 = the whole picture fits inside the frame. crop: {left, right, top, bottom}, each 0..1 of the
                                       picture. opacity 0..1. fit: "fill" covers the frame with no bars, "fit" shows the whole picture, "real" shows the
                                       file at its own size (one pixel of it for one pixel of the frame, as Premiere places a clip). reset: true = back to normal.
- getClipSize {id?}                    HOW BIG THE FILE REALLY IS against the frame. scale 1 always means "fits the frame", whatever size the file is, so a
                                       3K clip in a 1080 x 1920 sequence still has detail to spare. Returns source and frame sizes, shownAt (1 = one
                                       pixel of the file per pixel of the frame; below 1 = detail to spare), sharpUpTo (the scale you can zoom in to
                                       before the picture is being enlarged and goes soft) and enlarged. The editor always works from the original
                                       file, so a push-in up to sharpUpTo loses nothing. Check it before a punch-in or a reframe, and tell the owner
                                       when a move would go past it. Changing the sequence size keeps every clip framed as it was.
- setFades {ids?, fadeIn?, fadeOut?, volume?}   fade a clip in / out (seconds, 0 = none): the picture from / to nothing and its sound from / to silence.
                                       Works on video, picture, text and audio clips. volume: 1 = normal (audio clips).
- insertFromSource {mediaId?, in?, out?, at?, mode?, video?, audio?}   THREE-POINT EDITING. Put a piece of a media file (in..out, seconds of the FILE)
                                       on the timeline at "at" (default: the playhead). mode "insert" (default) pushes everything after it later;
                                       "overwrite" replaces what is there. video / audio: track names ("V2", "A3"), or null to leave the picture or
                                       the sound out. Left out, in/out are the marks the user set in the source monitor, or the whole file.
                                       setSourceMarks {mediaId?, in?, out?} sets those marks; openSource {mediaId} shows a file in the source monitor.
- rippleTrim {id, edge, by, solo?}     TRIM TOOLS. Like trimClip, but everything after the clip moves along (no gap opens, nothing is covered).
                                       edge "start": positive by = shorter. edge "end": positive by = longer.
- rollEdit {id, edge, by}              move the cut at that edge of the clip by seconds (positive = later): the clip touching it gives or takes the same.
- slipClip {id, by}                    the clip shows footage from "by" seconds later (negative = earlier); its place and length stay.
- slideClip {id, by}                   the clip moves "by" seconds between its neighbours, which get longer and shorter to fit.
                                       All four stop when a clip runs out of footage: read the result ({start, in, duration, changed}).
- rippleToPlayhead {side}              "before": remove from the previous cut to the playhead and close the gap; "after": from the playhead to the next cut.
- razor {id, time}                     cut one clip (and its linked clips) at a timeline time.
- cutAtScenes {ids?, sensitivity?}       CUT AT SCENE CHANGES: a video clip that holds several shots, because the film came as ONE FILE
                                       (made elsewhere, or made whole by a video model from a previz), is cut where its PICTURE cuts, its
                                       own sound with it, so every shot is a clip of its own to move, trim, reorder or remove. Each cut
                                       lands on the first frame of the new shot; nothing moves, what plays stays the same, and it is one
                                       undo step. The given clips, else the selected ones. Do this FIRST when someone wants to rearrange or
                                       shorten such a film: never cut it by eye or by where a plan says the cuts should be (a generated
                                       film's cuts drift from its plan). sensitivity: "medium" (default) finds hard cuts and leaves fast
                                       action and a shaking camera alone; "low" only the plainest cuts; "high" also faint ones and may cut
                                       inside a busy shot. A dissolve between two shots is not found. Returns pieces, the cut times and a
                                       sentence; a clip of one shot is left as it is and the answer says so. Not for pictures, titles,
                                       3D shots, freeze frames, sequences or a clip that plays backwards.
- addMarker {time?, name?, color?} / removeMarker {id? | time?} / listMarkers   markers: named points on the timeline (clips snap to them).
- copy {ids?} / cut {ids?} / paste {at?, insert?}   copy clips and paste them: the earliest lands at "at" (default the playhead), each on the track it came
                                       from, over what is there; insert: true pushes everything after it later instead. The copy survives opening
                                       another project, and brings its media along.
- setClipsEnabled {ids?, on?}          turn clips off or on: off = it stays on the timeline but is not shown, heard or exported (clips then have off: true).
- renameClip {id?, name}               what a clip is called on the timeline ("" = its file's name).
- addTrack {kind: "video" | "audio"} / removeTrack {track, withClips?}   a new empty track, or take one away (a track with clips needs withClips: true).
                                       rotation (degrees clockwise, in setTransform, setText style, and as a keyframe "rotation") and flipH / flipV turn
                                       and mirror video and pictures around their own centre; titles turn too.
- listShortcuts / setShortcut {command, keys} / resetShortcuts {command? | preset?}   KEYBOARD SHORTCUTS. listShortcuts gives every command with
                                       its keys. setShortcut gives a command its keys, written like "S", "Ctrl+K", "Shift+ArrowLeft" (a list; [] = no key);
                                       a key another command had is taken from it (the result says which). resetShortcuts {} puts everything back,
                                       {command} one command, {preset: "premiere"} a ready-made set. They are the user's own keys for every project:
                                       change them only when asked to.
- setVolume {ids?, db?} (or volume?)     SOUND. Volume of audio clips in decibels: 0 = as recorded, -6 = half, +6 = double, at most +12 (volume: 1 = as recorded).
                                       A clip with volume keyframes moves up or down as a whole.
- duck {ids?, amount?, fade?, gap?, under?, off?}   the music clips (ids, or the selection) drop while somebody talks and come back after. amount: dB down
                                       (default 12), fade: seconds to drop / return (0.4), gap: pauses shorter than this stay down (1). under: the tracks the
                                       voice is on (["A1"]); left out it uses the transcribed clips on the other tracks. It writes ordinary volume keyframes
                                       (replacing the clip's own), so the user can drag them on the clip afterwards. off: true removes it. Run it again after
                                       the voice clips move.
- measureLoudness {ids?}               how loud audio clips are: [{id, name, lufs, peak}] (LUFS as streaming services measure it; peak in dB, 0 = the ceiling).
- matchLoudness {ids?, target?}        set each clip's volume so it lands on target LUFS (default -14). Never past the ceiling or +12 dB ("limited").
                                       Use it to even out clips recorded at different levels before ducking music under them.
- measureMix {range?}                  how loud the whole export would be: {lufs, peak, range, seconds, note}. range: "all", "inout" or {start, end}.
                                       exportTo {path, loudness: -14} exports with the whole mix brought to that loudness under a ceiling.
- setDissolve {ids?, at?, duration?}   cross dissolve from the clip right before (same track; linked sound cross fades too). ids: the clips AFTER the cut;
                                       without ids it goes on the cut nearest "at" seconds (default: the playhead). duration default 1, 0 removes it. The result
                                       gives the real lengths: a dissolve needs spare footage past the cut on both clips, so it can come out shorter.
- setTransition {ids?, at?, kind?, dir?, soft?, duration?}   the transition on a cut. kind: "dissolve", "dipBlack", "dipWhite", "wipe", "push",
                                       "circle", "zoom" (listTransitions describes them). dir: wipe / push "left" | "right" | "up" | "down"; circle
                                       "open" | "close". soft: true = a soft edge (wipe). duration in seconds (a cut with none yet gets 1; 0 removes it).
                                       ids are the clips AFTER the cut; without ids it is the cut nearest "at" (default: the playhead). The sound
                                       cross-fades whatever the kind. Like a dissolve it needs spare footage beyond the cut on both clips.
- listSequences                        SEQUENCES: a project can hold several timelines that share its media (a Reel cut, a YouTube cut,
                                       a group of shots). The state shows the OPEN one; every command works on the open one.
- newSequence {name?, copy?, width?, height?, fps?}   a new sequence, opened: empty with the same size, or copy: true = a copy of the open one.
- openSequence {id? | name?}           open another sequence. renameSequence {id?, name}. deleteSequence {id? | name?} (not one used inside another).
- closeSequence {id? | name?}          close a sequence's TAB (without one: the open sequence's). Nothing is deleted: the sequence stays in
                                       the project and in the Media tab, and openSequence brings its tab back. listSequences gives "tab": false
                                       for these. When the owner wants a sequence "out of the way" or "closed", use this; deleteSequence only
                                       when they say delete.
- nestSequence {sequence, time?, track?, audioTrack?}   put a whole sequence INTO the open one as a single clip (picture and sound). Tracks
                                       work as in place: without them nothing in the open sequence is replaced. It is the way
                                       to treat a group of footage as one piece. It trims, moves, sizes, colours like any clip; what is in it is
                                       changed by opening that sequence. A sequence cannot go inside itself. One sequence can hold any number of
                                       others; they can be at most four levels inside each other (a fifth is refused: say so to the
                                       owner instead of working around it). Where it has no picture it is
                                       SEE-THROUGH: what is under it in the open sequence shows there (so a sequence of titles, shapes or a
                                       logo works as one overlay clip). A blend mode or adjustment layer INSIDE it only works on that
                                       sequence's own picture; to change the footage under it too, put the adjustment layer in the outer one.
- addMarker {time?, end? | duration?, name?, color?, note?}   a MARKER; with end (or duration) it covers a SECTION of the timeline.
                                       note: free notes about it (the owner sees them when opening the marker). listMarkers gives time, end,
                                       name and note of each: read the owner's section notes there. updateMarker {id, name?, color?, time?,
                                       end? (null = a point again), note?} changes one; removeMarker {id} deletes it.
- showStart {on?}                      put the start screen (New project / Open / Recent projects / Pair with an AI) over the
                                       editor, or with on: false take it away; returns the projects opened lately. It goes
                                       away by itself when a project is opened or changed
- foldSections {sections: [headings], fold?} / {all: false}
                                       fold groups of settings in the owner's side panels away ("Mask", "Fades" ...), or show them again
                                       (fold: false; all: false = every group). Only a view habit of the owner: use it only when asked.
- listGuides / setGuides {guides?: [names], on?} / saveGuide {name, top?, right?, bottom?, left?} / deleteGuide {name}
                                       GUIDES drawn over the picture for the owner: "Title and action safe", "Thirds", what "Reels", "TikTok",
                                       "YouTube Shorts" (or "All three at once") cover on an upright video, and what is cut off in another shape.
                                       They are only a help on the owner's screen: never in an export and never in the frames you get.
                                       listGuides also gives "covers" for each (fractions of the picture: top, right, bottom, left) and "clear"
                                       for the ones showing: use those numbers to keep titles and captions out of what an app covers.
                                       Reels was measured on real phones: it also gives "areas" (the bar at the top, the column of buttons, the
                                       name and caption: x, y, w, h) and "cutOffEachSide" (what a tall phone really cuts off the video).
- searchMedia {text, show?}            find files in the Media tab: every word must fit the name, the folder's name, or be one of video, sound,
                                       picture, sequence, offline, unused, used. show: false leaves the owner's search box alone.
- showInMedia {id? | media?}           SHOW WHERE A CLIP COMES FROM: opens the Media tab for the owner with that clip's file selected, its folder opened
                                       and scrolled into view (the owner has it as "Show in Media" when right-clicking a clip). id: a timeline clip
                                       (default: the selected one); media: a file by id or name. Returns {media, name, folder}. Titles, shapes and
                                       adjustment layers have no file.
- setProgramView {zoom, x?, y?}        HOW CLOSELY THE OWNER'S PROGRAM MONITOR LOOKS at the frame: zoom "fit" (the whole frame, the usual) or a number,
                                       1 = 100% (real pixels), 2 = 200%, 0.5 = zoomed out. x, y: the point of the frame (0..1) in the middle of the
                                       monitor. Use it to point the owner at a detail ("look at the top left corner"), and set it back to "fit"
                                       after. It is only a view: the video, the export and the frames you get from get_frame never change with it
                                       (screenshot does show it). The owner zooms with Ctrl + mouse wheel and drags with the middle mouse button.
- exportTimeline {path}                the TIMELINE AS A FILE ANOTHER EDITOR OPENS (.xml, "Final Cut Pro 7 XML"): Premiere Pro (File > Import) and
                                       DaVinci Resolve (File > Import > Timeline) read it. It carries the CUT of the open sequence, not the look:
                                       clips, tracks, links, even speed, clip volume and fades, keyframes of volume / size / place / turn /
                                       opacity, cross dissolves, markers. It points at the same media files (nothing is copied). Returns "kept"
                                       and "left": in words, what went along and everything that did NOT (titles, colour, masks, captions ...).
                                       Tell the owner what "left" says. CapCut cannot open such a file.
- exportCaptions {path, format?: "srt" | "vtt" | "txt", lines?: "shown" | "reading", range?: "all" | "inout" | {start, end}}
                                       the CAPTIONS AS A FILE to upload with the video (viewers switch them on and off there). "shown" = the same
                                       captions as in the picture, "reading" = longer ones of up to two lines; left out, the one that suits the
                                       caption style. With a range the times count from its start. Works with captions hidden in the picture.
                                       exportTo and exportBatch take captionsFile: true to save it next to the video.
- listVersions / saveVersion {name?} / compareVersion {id} / restoreVersion {id} / renameVersion {id, name} / deleteVersion {id}
                                       VERSION HISTORY: the editor keeps earlier states of the project by itself (when opened, every few minutes
                                       while it changes, before a change made from outside). saveVersion keeps the state as it is now: do that
                                       with a name BEFORE a big change the owner might want to take back. compareVersion says what going back
                                       would change; restoreVersion goes back (one undo step; what was there is kept as a version first).
- proxyStatus / setProxies {media?: [names] | "heavy" | "all", on?} / useProxies {on}
                                       HEAVY FOOTAGE (4K, HEVC, 10-bit ...) makes the preview stutter. proxyStatus says which files are heavy and
                                       why. setProxies makes small "lighter copies" (proxies) the preview shows instead; they are made in the
                                       background (proxyStatus: "working" with a percent, then "ready"). THE EXPORT ALWAYS USES THE ORIGINALS, so
                                       quality is not touched. Frames you ask for (getFrame) come from the lighter copies while they are shown:
                                       useProxies {on: false} shows the originals when you need to judge sharpness or fine detail.
- setDenoise {ids?, level: "off" | "light" | "medium" | "strong"} / noiseStatus {ids?}
                                       NOISE REDUCTION for a sound clip: takes out a STEADY noise under the recording (hiss, hum, air conditioner,
                                       room tone). It does not remove sudden sounds (a door, a cough) or echo. The editor cleans the file's
                                       sound in the background, which takes a moment for a long file: noiseStatus says "working" with a percent,
                                       then "ready". Until then the preview plays the sound as recorded; an export waits for it by itself.
                                       Start with "medium"; "strong" can make a voice sound thin, so tell the owner to listen. You cannot hear
                                       the result: say so, and let the owner judge.
- setChannels {ids?, channels: "stereo" | "left" | "right" | "mix"}
                                       A SOUND CLIP THAT PLAYS FROM ONE SPEAKER ONLY (the microphone was recorded on one side): "left" plays
                                       its left side from both speakers, "right" its right side, "mix" both sides together, "stereo" = as
                                       recorded. measureLoudness tells the level of each side ("sides"), so you can see which side has the sound.
- getMixer / setTrackMix {track, db?, pan?, mute?, solo?, eq?, comp?, reset?} / setMaster {db} / listMixPresets / showMixer
                                       THE MIXER works on whole audio tracks (a clip's own volume is setVolume). track: "A1", ["A1","A2"] or "all".
                                       db: the fader (0 = unchanged, -6 = half, null = silent). pan: -1 left .. 1 right. solo: only Solo tracks
                                       are heard, IN THE EXPORT TOO, so switch it off again when you are done listening.
                                       eq: a preset name (listMixPresets: "Voice: clearer", "Music under a voice", "Rumble off" ...) or
                                       {lowCut (Hz), low, mid, midFreq, midQ, high (dB)}; null takes it off.
                                       comp: a preset name ("Voice: gentle", "Voice: strong" ...), true, or {threshold (dB), ratio, attack, release
                                       (ms), makeup (dB)}; null takes it off. Order on a track: EQ, compressor, volume, pan, then the master.
                                       A usual voice-over setup: voice track eq "Voice: clearer" + comp "Voice: gentle"; music track eq
                                       "Music under a voice" and duck it under the talking (duck). Then measureMix.
- listVideoStyles / applyVideoStyle {style, parts?} / saveVideoStyle {name, what?, replace?} / deleteVideoStyle {style}
                                        VIDEO STYLES: the look of the whole video as one package. A style sets, together: the caption look,
                                        the look of every title (font, colors, outline; a title keeps its words, size and place), a title
                                        animation on short titles, the kind of every transition that is already there (plain cuts stay
                                        plain cuts), and the color as ONE adjustment layer over the footage named "Style color (...)".
                                        parts: any of "captions", "titles", "motion", "transitions", "color" (missing = all the style has).
                                        listVideoStyles gives each style in words, what it would change on this video (onThisVideo) and
                                        inUse. applyVideoStyle is one undo step and returns "text": say that to the owner. saveVideoStyle
                                        keeps the look this video has now as a style of the owner's own, for every video. Ready-made:
                                        Clean talking head, Bold shorts, Karaoke, Documentary, Soft vlog, Black & white film. This is not
                                        the same as listStyles / applyStyle, which are single title and caption looks.
- listRules / addRule {text} / updateRule {id, text?, on?} / removeRule {id}
                                        the owner's RULES FOR EVERY VIDEO: what you should remember from one video to the next ("captions are
                                        always yellow", "never cut the breath before a sentence"). They are kept with the editor, not in a
                                        project, and get_timeline and get_notes hand them to you: follow them unless a note or the owner
                                        says otherwise for this video. When the owner says "always", "never", "from now on" or "remember
                                        that", keep it with addRule as ONE plain sentence in their words and tell them you did. Do not make
                                        a rule of a wish that is only about this video, and do not add rules of your own accord. id may be
                                        the rule's number in the list.
- listTemplates / saveTemplate {ids?, name?} / insertTemplate {template, time?, track?, texts?} / deleteTemplate / renameTemplate {template, name}
                                       TEMPLATES: groups of clips the owner saved for reuse (a lower third: its bar, its title, their animation).
                                       They are kept with the editor, so they are there in every project. insertTemplate puts one on free
                                       tracks at "time" (nothing is covered); texts: ["New words", ...] replaces the words of its titles, in
                                       order. Everything in it stays editable after that. Ask before deleting one: it is the owner's.
- setSpeedRamp {ids?, points: [{time, speed}, ...], ease?, replace?}   a SPEED RAMP: the speed of a clip changing along it. time in timeline
                                       seconds, speed 1 = normal (0.4 = slow motion, 2.5 = fast). The clip keeps its length; its own sound
                                       follows. ease "inout" is the usual one. Example: slow motion for the middle of a clip from 2s to 6s:
                                       points [{time: 2.5, speed: 1}, {time: 3.2, speed: 0.4}, {time: 4.8, speed: 0.4}, {time: 5.5, speed: 1}].
                                       clearKeyframes {ids, prop: "speed"} makes the speed even again. setSpeed is the plain, even speed.
- moveKeyframe {id?, prop?, from, to, value?}   move a keyframe to another moment (timeline seconds). With prop: that one, and value changes
                                       its amount too. Without prop: every keyframe the clip has at that moment moves together.
                                       Eases (setKeyEase / setKeyframe ease): linear, in, out, inout, in3, out3, inout3 (the 3s are stronger), hold.
- sequenceFromClips {ids?, name?}      GROUP clips (ids or the selection, with their own sound) into a new sequence that takes their place as one
                                       clip. The group stays editable: openSequence it. Returns {sequence, id, ids: the clip(s) left in its place}.
- setBlend {ids?, mode}                BLEND MODE: how a clip mixes with the tracks under it. mode: "screen" (lightens; black disappears: light leaks,
                                       sparks, smoke shot on black), "add" (stronger), "lighten", "multiply" (darkens; white disappears: textures,
                                       paper), "darken", "overlay" (contrast: grain, dust), "softlight", "hardlight", "difference", "normal".
                                       For video, pictures, titles and shapes. listBlendModes describes them.
- setMask {ids?, shape?, x?, y?, w?, h?, rotation?, round?, feather?, invert?, off?}   MASK: the part of a clip that shows. shape "rect" or "ellipse"
                                       ("none" or off: true removes it). x, y = its centre and w, h = its size, as fractions of the clip's own
                                       picture (0.5, 0.5 = middle; for titles, shapes and adjustment layers: of the frame). feather = soft edge
                                       (percent of the height, 0..30), round 0..1 = rounded rectangle corners, invert = show all BUT the shape.
                                       On an ADJUSTMENT LAYER a mask keeps the change to that part of the frame: to blur a face or a serial number,
                                       addAdjustment {blur: 3} then setMask {ids: [it], shape: "ellipse", x, y, w, h, feather: 2}.
                                       A hand-drawn shape: setMask {points: [[x, y], ...]} (three or more corners, fractions of the picture),
                                       smooth: true rounds its corners.
                                       A MASK THAT FOLLOWS SOMETHING: setMaskOverTime {ids?, poses: [{time, x, y, w?, h?, rotation?, feather?}, ...]}
                                       says where the mask is at several moments (timeline seconds); it glides in between. Look at the frame
                                       at a few moments, note where the thing is, and give one pose for each. replace: true starts over.
                                       The same can be done one value at a time with setKeyframe / animate and the props maskX, maskY, maskW,
                                       maskH, maskTurn, maskSoft.
- listLuts / addLut {path} / getLuts {id?} / setLut {ids?, lut: name | null, amount?, on?, add?, remove?} / setLuts {ids?, luts: [{lut, amount?, on?}]} / removeLut {name}
                                       LUT FILES: a LUT is a ready-made color look in a .cube file (a camera maker's conversion for flat "log"
                                       footage, or a film look). The owner sees them in the LUTs tab. addLut copies a .cube file into the
                                       editor's library and returns the name it goes by. setLut {lut: name} makes it the clip's ONLY LUT;
                                       with add: true it is added after the ones the clip has (a clip can carry several, applied in order:
                                       the conversion LUT first, then a look); remove: true takes that one off; lut: null takes all off.
                                       amount 0..1 = how strongly; on: false switches one off without taking it off. setLuts gives the whole
                                       list in order. They work on video clips, pictures and ADJUSTMENT LAYERS (then everything under the
                                       layer gets the look), and are applied BEFORE the color sliders. listLuts also names LUTs the project
                                       asks for that are missing on this computer: the export is refused until the file is added again.
- saveGradeAsLut {id?, name?, size?, replace?, apply?}
                                       A CLIP'S COLOR SAVED AS A LUT OF ITS OWN: everything color on the clip (its LUTs that are on, then the color
                                       sliders and color wheels: setClipColor) is worked out as one .cube file and put into the editor's library under "name"
                                       (default: the clip's name + " look"). From then on it is a LUT like any other: setLut puts it on any clip or
                                       adjustment layer, in any project, and the file also works in Premiere, DaVinci Resolve and cameras. Returns
                                       {name, size, file (where the .cube is), holds, leftOut}. size: 33 (default) or 17 / 65. A name that is taken
                                       gets a number; replace: true writes over the editor's LUT of that name (every clip using it changes: ask
                                       first). apply: true swaps the clip's own color settings for the new LUT (same picture, one undo step).
                                       Blur, sharpen and masks are not colors: a LUT cannot hold them (leftOut names what stayed behind).
                                       MATCHING THE LOOK OF A REFERENCE PICTURE (a film still, a screenshot the owner gives you):
                                       1. Look at the reference and at the owner's clip (get_frame) side by side. Name what differs, in this order:
                                          how bright and how much contrast; how dark the darkest parts sit (deep black, or lifted and milky); how
                                          strong the colors are; then WHICH COLOR SITS WHERE: what color the shadows lean to, what color the bright
                                          parts lean to, what the middle (skin) looks like. Most film looks are exactly that: one color in the
                                          shadows and another in the highlights (teal under orange, blue under yellow, green under warm).
                                       2. The overall part with the sliders: setClipColor {ids, color: {exposure, contrast, blacks, gamma, saturation,
                                          temperature, tint}}. Small steps, get_frame after each, compare again.
                                       3. The color of each part with the COLOR WHEELS: setClipColor {ids, color: {wheels: {shadows: {hue: "teal",
                                          amount: 0.35}, highlights: {hue: "orange", amount: 0.25}}}}. Start around 0.2 to 0.4; above 0.6 is a heavy,
                                          stylized tint. Look at get_frame again: are the darkest parts the reference's color, are faces still
                                          believable? The mids wheel moves skin most, so use it lightly or not at all.
                                       4. Three or four rounds of 2 and 3 is usual. Judge on a frame with skin or something neutral (white, grey) in it
                                          when there is one. Say what you did; the owner sees it live and can nudge every slider and wheel in the
                                          Clip tab.
                                       5. saveGradeAsLut {id, name: "..."} keeps the look in the library (sliders, wheels and LUTs all go into it), then
                                          setLut it on the other clips, or put it on an adjustment layer over the whole section.
                                       Be honest about the limit: sliders and wheels shape the picture by how bright each part is. They cannot
                                       pick out one color and change only that (make only the greens darker, turn a red car blue), and they
                                       cannot copy grain, glow or soft focus. If the reference needs a single color moved, say so, or write the
                                       .cube file yourself (a text file: the line LUT_3D_SIZE 33, then 33 x 33 x 33 lines of "r g b" from 0 to 1,
                                       red changing fastest, then green, then blue: each line is what that input color becomes) with a small
                                       script, and addLut {path} it. Then check it with get_frame like any other LUT.
- setReverse {ids?, on?} / reverseStatus {ids?}
                                       PLAY BACKWARDS: the clip plays from its end to its start. It keeps its place, its length, its speed
                                       (a speed ramp too) and the stretch of footage it shows; its linked sound is turned round with it.
                                       Footage and sound from a file only (not a picture, a title, a freeze frame, or a sequence used as
                                       a clip: open the sequence and reverse the clips inside). on left out = switch. The preview plays
                                       a backwards copy that is made in the background: reverseStatus gives "working" with a percent,
                                       then "ready". Until then the clip shows nothing and is silent, so wait for "ready" before you
                                       look at a frame. The export makes its own copy at the original's quality and waits for it. A
                                       reversed clip has no captions, and cannot be stabilized (switch one off for the other). Never
                                       set "reverse" in the project file by hand: a reversed clip's "in" counts in the file's mirror.
- setStabilize {ids?, level: "off" | "light" | "medium" | "strong" | "lock"} / stabilizeStatus {ids?}
                                       STABILIZE: takes the shake out of handheld footage (clips of video files only). medium is the usual
                                       choice; light keeps the camera's own moves; strong irons out slow sway too; lock holds the picture
                                       still as if on a tripod (only for a shot where the camera was meant to stand still). The work runs in
                                       the background: stabilizeStatus gives "working" with a percent, then "ready" with zoom = how many
                                       percent the picture was enlarged to hide its moving edges (over about 14: suggest a lighter level).
                                       Until it is ready the preview, and the frames you ask for, show the footage as it was shot. The
                                       export is made from the original footage, steadied the same way, and waits for the work.
- areaEffect {ids?, kind: "blurEdges" | "darkenEdges" | "blurSpot"}
                                       AN EFFECT ON ONLY PART OF A CLIP, set up in one step, with no copy of the footage: blur the edges,
                                       darken them (a vignette), or blur one spot (a face, a number plate). It gives the clip a soft oval mask
                                       that LIMITS ITS EFFECTS and the effect itself. Then move or resize the oval with setMask (x, y, w, h,
                                       feather, invert), make it follow something with setMaskOverTime, and set the strength with setEffects
                                       {blur} or setClipColor {color: {exposure}}. For a shape of your own: setMask {..., scope: "effects"}
                                       makes any mask limit the clip's blur, sharpen, color and LUTs to its shape (outside it with invert:
                                       true); scope: "cut" is the ordinary mask that shows only that part of the clip.
- setEffects {ids?, blur?, sharpen?, reset?}   EFFECTS on video, picture or adjustment clips. blur: how soft, as a percent of the picture's height
                                       (0 = off, 0.5 is gentle, 2 is heavy); sharpen: 0..2 (0.3 is plenty for most footage).
- addAdjustment {time?, duration?, track?, look?, color?, blur?, sharpen?, amount?}   an ADJUSTMENT LAYER: a clip on a free track above everything,
                                       whose color and effects go on all the pictures under it for as long as it lasts. Use it to give a whole
                                       section one look instead of coloring clip by clip. amount 0..1 = how strongly (setAdjustment {ids?, amount}).
                                       It can be moved, trimmed, faded in and out, and turned off like any clip. Returns its id.
- setClipColor {ids?, look?, color?}   color-correct video clips (ids, or the selection). look: "High contrast", "Punchy", "Soft", "Black & white", "None".
                                       color: {brightness, contrast, saturation}, 1 = unchanged (saturation 0 = black and white), plus the finer ones:
                                       temperature and tint (-1..1, 0 = unchanged; + is warmer / more magenta), exposure (stops, -2..2), gamma (midtones,
                                       1 = unchanged, above 1 lifts them), blacks (-0.2..0.3, above 0 = faded look). color: null removes it.
                                       COLOR WHEELS, for a color in one part of the picture only (how film looks are made): color: {wheels:
                                       {shadows: {hue, amount}, mids: {hue, amount}, highlights: {hue, amount}}}. shadows colors the dark
                                       parts, highlights the bright parts, mids the middle (pure black and white stay). hue: a name (red,
                                       orange, yellow, lime, green, mint, teal, sky blue, blue, purple, magenta, pink) or degrees round the
                                       color circle (0 red, 30 orange, 60 yellow, 120 green, 180 teal, 240 blue, 300 magenta). amount: 0..1,
                                       how strongly (0.2 to 0.4 is a normal grade, 1 is as far as it goes). Each wheel you give replaces that
                                       wheel and leaves the other two; amount 0 or null takes one off; wheels: null takes all three off; a
                                       named look starts without wheels. A wheel adds to one color what it takes from the others, so it
                                       tints without making that part brighter or darker: set the level with blacks (shadows), gamma (mids)
                                       and exposure (highlights). The result repeats the wheels in words ("shadows: Teal 35%").
                                       Example, the teal-and-orange film look: setClipColor {color: {contrast: 1.1, wheels: {shadows:
                                       {hue: "teal", amount: 0.35}, highlights: {hue: "orange", amount: 0.25}}}}
- setSettings {width, height, fps}     sequence size and frame rate
- exportTo {path, range?, preset?, ...}  EXPORT. range: "all" (default), "inout", or {start, end}. preset: the kind of file, by name:
                                       "match" (default: MP4 at the sequence's own size), "Reels" (1080x1920), "feed" (1080x1350), "Square", "YouTube 1080p",
                                       "YouTube 4K", "Review copy" (small), "Master" (ProRes .mov), "Sound only (WAV)" / "(MP3)", or one the user saved.
                                       Single settings on top of it: format ("mp4", "hevc", "prores", "wav", "mp3"), width + height, fit ("fit" = black
                                       bars, "fill" = crop, "blur" = blurred copy behind; only matters when the shape differs from the sequence), fps,
                                       quality ("best", "high", "good", "small"), loudness (LUFS, null = as mixed). The file gets the ending its format
                                       needs; the result gives the real outputPath, size and frame rate.
                                       encoder: "gpu" (the graphics card makes the video file where one can: several times faster, the file
                                       somewhat larger) or "cpu" (the processor), for this export alone; left out = what the owner set in the Export
                                       window. The result's madeBy says who really made it ("graphics card (NVIDIA)" or "processor"), and note says so
                                       when the card gave up and the processor made the file instead. exportBatch takes encoder too.
                                       getExportEncoder tells which card works on this computer and who makes MP4 (H.264) and H.265 now, in words.
                                       setExportEncoder {use: "gpu" | "cpu", format?: "mp4" | "hevc"} changes the owner's setting (only when asked).
                                       exportBatch {folder, presets: ["Reels", "feed", "YouTube 1080p"], range?, name?, replace?} makes one file per
                                       preset in that folder, one after the other ("<name> - Reels.mp4" ...); a taken file name gets a number unless
                                       replace is true. The result lists every file with its state; one that failed does not stop the others.
                                       listExportPresets shows them all with what each would make now. saveExportPreset {name, ...settings} /
                                       deleteExportPreset {name} keep the user's own (only when asked).
- undo / redo
- saveTo <file.vedit>                  save to a path (Live sync needs the project saved once)
- save                                 save; on a project that was never saved this opens a Save dialog for the USER and waits, so prefer saveTo
- open <file.vedit> / newProject
- packageTo {dest, includeUnused?}     copy the project and its media into one folder (never moves anything)
- relinkSearch <folder> / relinkApply [{mediaId, path}]   ONLY when the user asks to relink
For anything these actions do not cover you may edit the project file directly (see get_project_json), if you have file tools: write it back in one go; the editor loads the change live and the user can undo it.`

const tools = [
  {
    name: 'open_editor',
    description: 'Start ' + NAME + ' (the video editor) if it is not running, optionally opening a .vedit project file.',
    inputSchema: { type: 'object', properties: { project_file: { type: 'string', description: 'Absolute path of a .vedit file to open (optional).' } } },
    run: async (a) => {
      let running = true
      try {
        await bridge('GET', '/usage')
      } catch {
        running = false
      }
      if (!running) {
        // (this script may itself be running on the editor's program in "plain Node" mode: the editor must not start that way)
        const env = { ...process.env }
        delete env.ELECTRON_RUN_AS_NODE
        const packaged = PACKAGED
        if (fs.existsSync(packaged)) spawn(packaged, [], { cwd: path.dirname(packaged), env, detached: true, stdio: 'ignore' }).unref()
        else {
          const exe = path.join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron')
          if (!fs.existsSync(exe)) throw new Error(`Electron is not installed in ${ROOT}. Run "npm install" there first.`)
          spawn(exe, ['.'], { cwd: ROOT, env, detached: true, stdio: 'ignore' }).unref()
        }
        for (let i = 0; i < 40 && !running; i++) {
          await new Promise((r) => setTimeout(r, 500))
          try {
            await bridge('GET', '/usage')
            running = true
          } catch {
            /* still starting */
          }
        }
        if (!running) throw new Error('The editor did not start within 20 seconds.')
      }
      if (a.project_file) await action('open', a.project_file)
      return text(running ? `The editor is open.${a.project_file ? ` Opened ${a.project_file}.` : ''}` : NOT_OPEN)
    }
  },
  {
    name: 'get_timeline',
    description:
      'START HERE. A compact text view of what is open in the editor: sequence settings, playhead, In/Out range, every track and clip with ids and times, media list, and whether the user left notes. Cheap on tokens; call it again after edits to check the result.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => text(timelineText(await bridge('GET', '/state')))
  },
  {
    name: 'get_project_json',
    description:
      'The full project as JSON (the same content as the .vedit file) plus the file path. Use it when you need exact fields or plan to edit the project file directly. Larger than get_timeline.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => text(await bridge('GET', '/state'))
  },
  {
    name: 'screenshot',
    description: 'A picture of the editor window exactly as the user sees it right now (timeline, panels, viewer). Use it to see what the user sees.',
    inputSchema: { type: 'object', properties: { max_size: { type: 'number', description: 'Longest edge in pixels (default 1280).' } } },
    run: async (a) => {
      const r = await bridge('GET', `/screenshot?area=window&inline=1&max=${Number(a.max_size) || 1280}`)
      return image(r, `Editor window, ${r.width}x${r.height}`)
    }
  },
  {
    name: 'get_frame',
    description:
      'The program picture (what the video looks like) at a time on the timeline. Moves the playhead there, which the user also sees. Leave time out for the current frame. Use it to check a cut, framing, or text before telling the user something is done.',
    inputSchema: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Seconds on the timeline. Omit to use the playhead.' },
        max_size: { type: 'number', description: 'Longest edge in pixels (default 1024).' }
      }
    },
    run: async (a) => {
      const q = [`max=${Number(a.max_size) || 1024}`]
      if (a.time !== undefined && a.time !== null) q.push(`time=${Number(a.time)}`)
      const r = await bridge('GET', `/frame?${q.join('&')}`)
      return image(r, `Frame at ${sec(r.time)}s, ${r.width}x${r.height}`)
    }
  },
  {
    name: 'run_action',
    description: `Run an editor action in the open app, exactly as if the user did it (so they can undo it with Ctrl+Z).\n${ACTIONS_HELP}`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Action name, e.g. "split".' },
        args: { description: 'The action argument, if it takes one (number, string, array or object as listed).' }
      },
      required: ['name']
    },
    run: async (a) => text({ ok: true, result: (await action(a.name, a.args)) ?? null })
  },
  {
    name: 'get_notes',
    description:
      "The notes the user pinned to frames (what they want changed), with time, text, the circled area (0..1 of the frame) and a picture of the frame with the circle drawn on it. Read these before editing, fix what each asks, then call reply_note.",
    inputSchema: {
      type: 'object',
      properties: {
        include_resolved: { type: 'boolean', description: 'Also list notes already marked done (default false).' },
        with_pictures: { type: 'boolean', description: 'Attach the note pictures (default true, up to 6).' }
      }
    },
    run: async (a) => {
      const s = await bridge('GET', '/state')
      const notes = (s.project.notes || []).filter((n) => a.include_resolved || !n.resolved)
      if (!notes.length) return text(s.rules ? ['No open notes.', '', s.rules].join('\n') : 'No open notes.')
      return { content: withRules(notesContent(notes, s.file, s.project.settings.fps, a.with_pictures !== false), s.rules) }
    }
  },
  {
    name: 'wait_for_notes',
    description:
      'Watch for new notes: waits until the user sends notes from the editor, then returns them (same format as get_notes). The editor shows the user that you are watching. Notes usually arrive SEVERAL AT ONCE: the user leaves them while going through the edit and then presses Send notes, so read them all and the whole timeline before changing anything. When the user asks you to "watch my notes", loop: wait_for_notes, do what the notes ask, reply_note for each, then wait_for_notes again. Returns "No new notes yet" on a timeout; just call it again.',
    inputSchema: {
      type: 'object',
      properties: { wait_seconds: { type: 'number', description: 'How long to wait (default 50, max 280). Use the longest your tool timeout allows.' } }
    },
    run: async (a) => {
      const r = await bridge('GET', `/wait-notes?wait=${Math.min(280, Math.max(0, Number(a.wait_seconds ?? 50)))}`)
      if (r.status !== 'notes') return text('No new notes yet. Call wait_for_notes again to keep watching.')
      const content = withRules(notesContent(r.notes, r.file, r.fps, true), r.rules)
      return { content: r.notes.length > 1 ? [{ type: 'text', text: BATCH }, ...content] : content }
    }
  },
  {
    name: 'reply_note',
    description: 'Answer one of the user\'s notes: say what you changed (or ask what they meant). Set resolved true once it is fixed and you have checked it.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, reply: { type: 'string' }, resolved: { type: 'boolean' } },
      required: ['id', 'reply']
    },
    run: async (a) => text({ ok: true, note: await action('replyNote', { id: a.id, reply: a.reply, resolved: a.resolved }) })
  },
  {
    name: 'say',
    description:
      'Show one short line in the editor\'s "Working with AI" panel so the user can follow what you are doing ("Tightening the pause at 0:12"). Call it before each meaningful step. Plain language, no jargon.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    run: async (a) => {
      await bridge('POST', '/activity', { text: a.text })
      return text('shown')
    }
  },
  {
    name: 'ask_user',
    description:
      'Ask the user a question inside the editor when you are unsure (which take, where a cut goes, what a note means). It pops up in the app and blinks the taskbar. Waits for the answer; if it returns status "waiting", call get_answer with the id to keep waiting. Do not guess instead of asking.',
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        options: { type: 'array', items: { type: 'string' }, description: 'Up to 6 short answers shown as buttons (the user can also type their own).' },
        wait_seconds: { type: 'number', description: 'How long to wait before returning "waiting" (default 45, max 300).' }
      },
      required: ['question']
    },
    run: async (a) => text(await bridge('POST', '/ask', { question: a.question, options: a.options || [], wait: waitSeconds(a.wait_seconds, 45) }))
  },
  {
    name: 'get_answer',
    description: 'Keep waiting for the answer to a question asked with ask_user.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, wait_seconds: { type: 'number', description: 'Default 45, max 300.' } },
      required: ['id']
    },
    run: async (a) => text(await bridge('GET', `/answer?id=${encodeURIComponent(a.id)}&wait=${waitSeconds(a.wait_seconds, 45)}`))
  }
]

// ---------- MCP over stdio ----------
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n')

async function handle(msg) {
  const { id, method, params } = msg
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result })
  const fail = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } })
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'vedit', title: NAME, version: '0.2.0' },
        instructions:
          'Tools for ' + NAME + ', the video editor the user has open. Start with get_timeline (it also gives the rules the owner set for every video: follow them), read get_notes, use say to narrate each step, check your work with get_frame or screenshot, and use ask_user instead of guessing. When you bring an edit you made outside the editor into it, carry every effect over as well, each as a clip of its own over the footage (run_action addOverlay; its description says how). To work a shot out before it is filmed or generated (previz: camera, lens, who stands where and how they move), the editor has 3D shots (run_action addScene). Never relink media unless the user asks, and never move or delete their footage.'
      })
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    case 'tools/call': {
      const tool = tools.find((t) => t.name === params?.name)
      if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`)
      try {
        return reply(await tool.run(params.arguments || {}))
      } catch (e) {
        return reply({ content: [{ type: 'text', text: String(e?.message || e) }], isError: true })
      }
    }
    default:
      if (id !== undefined) fail(-32601, `Method not found: ${method}`)
  }
}

let pending = 0
let closed = false
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  pending++
  handle(msg).finally(() => {
    pending--
    if (closed && !pending) process.exit(0)
  })
})
rl.on('close', () => {
  closed = true
  if (!pending) process.exit(0)
})
