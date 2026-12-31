# Kumi Studio — notes for AI agents (Claude Code, Codex)

A desktop video editor (Electron + React + TypeScript) that a person and an agent edit together.
Design and roadmap: `PLAN.md` (the working notes of whoever builds the editor: not part of the
public source, see "What is public, and what stays on this PC").

## Where things stand, and more than one AI on this editor (2026-12-31)

Claude Code and Codex both work on this editor, in turns, for the same owner. Neither has the
other's chat or memory: THIS FILE AND THE GIT HISTORY ARE WHAT BOTH KNOW. Whatever one of you
learns that the other needs goes in here, in the section it belongs to, before the session ends.

- START OF A SESSION: read this section, then `git log --oneline -15` and `git status`. On the
  PC the editor is built on, also read `private/HANDOFF.md` (the owner's standing wishes, what
  is going on outside the source, what was offered and turned down), `private/PATHS.md` (every
  folder on that PC and what it is) and the end of `PLAN.md`.
  Those are not in the public source: a fresh clone does not have them, and then the owner
  is the one to ask.
- WHERE IT STANDS: the published version is 0.1.15 (tag `v0.1.15`, three files on the Releases
  page, the front page's button and links name it). `main` on GitHub is that commit. The
  version line below is changed by whoever makes the next release, in the same commit.
  The last things built, newest first, each with its own part further down: camera rigs and recording (0.1.15), "Cut at scene
  changes" and 3D shots with the grey box (0.1.14); no black picture after Play, and a drag
  the picture follows (0.1.13); `addOverlay` for effects made outside the editor (0.1.12);
  rule 3 of "Three timing rules" (0.1.11).
- OPEN, none of it started: see every "NOT BUILT" and "NOT DONE" in this file (search for
  them). The ones the owner has talked about most: 3D shots with models of the owner's own,
  limbs that move, a set shared between shots; a sensitivity setting and dissolves for "Cut at
  scene changes"; the tools refusing by themselves when the open project changed under a chat;
  the editor asking Windows for the stronger graphics card on a laptop with two; Mac.
  None of these is a task until the owner asks for it.
- DECIDED BY THE OWNER, not to be reopened: the name; the star icon; GPL-3.0-or-later; no paid
  signing; the `.vedit` ending; NSIS used directly for the setup program; versions stay 0.1.x
  and 1.0.0 is kept for a moment chosen on purpose; previz lives inside the editor on three.js;
  the AI is optional everywhere and is not part of the name; Windows first.
- ONE WRITER AT A TIME. Two AIs must not change the source in the same hours: the working
  folder, the build in `out/` and the test copy are one of each. Before you change anything,
  `git status` must be clean or the owner must have told you whose the open changes are. Do not
  tidy up, revert or "finish" changes you did not make: ask. Leave the tree committed, or say
  in `private/HANDOFF.md` exactly what is open and why, when you stop.
- ONE TEST RUN AT A TIME. The test copy is port 3276 with one data folder: two runs at once
  break each other, and a build during a run breaks the run (see "Testing the editor itself").
  `%TEMP%/vedit-tests/test-pid.txt` existing with a live process means a run is going.
  THE TEST COPY'S DATA FOLDER IS NOT THE SAME FOLDER FOR EVERY AI (2026-12-31): a run started
  from an ordinary terminal writes the real `%APPDATA%\<name>\test-3276`, a run started from
  inside a packaged desktop app writes that app's private copy laid over it, and a file the
  second one deletes shows through again from the first. styles-test failed its first check
  that way ("ready-made looks are there from the start" listed a saved look) with nothing
  wrong in the editor: the look was in the real folder's styles.json from the other AI's run.
  When a suite finds data it deleted, look at the real folder from an ordinary terminal.
- ONE EDITOR, WHICHEVER CHAT TALKS TO IT. Both of you reach the owner's open editor on port
  3275 through the same `vedit` tools. Look at which project is open before every step that
  writes or exports (see "TWO CHATS, ONE EDITOR" under 3D shots), and say what you do with
  `say`: the AI panel is where the owner sees which of you did what.
- NEVER, whoever you are: close, restart or kill the owner's open editor without being asked
  (it runs from the same electron.exe as the test copy, so never kill by name: only a process
  whose command line you read); open the owner's real project file in the test copy (Live sync
  saves into it; a copy of the file is fine); download anything without asking first with
  name, source and size; commit or push without being asked (a push is a publication, and it
  is typed into the owner's own terminal); handle a password or a token; relink, move or delete
  footage; change the owner's shortcuts, presets, saved rules or settings unasked.
- A COMMIT carries the repository's own no-reply identity (set with `git config --local`; do
  not set another) and a `Co-Authored-By` line naming the AI that wrote it, so the history
  shows which of you did what.
- BEFORE YOU SAY SOMETHING IS DONE: `npx tsc --noEmit -p tsconfig.json` clean, a suite for the
  new thing, the whole `node tests/run.mjs` passing (a new suite goes into `ALL` in
  tests/run.mjs: one was left out once and a full run passed without it), the guide and this
  file updated, `node packaging/check-public.mjs` clean.

### Cinematic camera in 0.1.15

Start with
the 3D shot section below for the units and dotted keys. The guide's Camera movement section
covers operating a shot by hand. A packaged copy holds no example project, and none is put
into make-app, the READ ME texts or the guide unless the owner asks for it.

- Read getScene {id,time}, movementInfo, getCameraPose and getCameraPresets. Settings and
  validation are in shared/camera-settings.ts. Prefer a stable subject id. Example calls to
  the existing action tool, with the shot id substituted and times in timeline seconds

      setCameraRig       {"id":"shot","rig":"steadicam","weight":0.7,"smoothing":0.4}
      followSubject      {"id":"shot","subject":"s1","responseMs":180,"lookAhead":0.1}
      setCameraFraming   {"id":"shot","frameX":0.333,"frameY":0.45,"horizon":true}
      setCameraPath      {"id":"shot","points":[{"time":1,"lens":35},{"time":4,"lens":50}]}
      getCameraPose      {"id":"shot","time":2.5}

  setCameraMovement, setCameraTarget and setCameraSmoothing merge the same settings.
  follow controls translation and aim controls orientation. A tripod stays in place.
  bearing adds to authored orbit. x/y/z changes are offsets from the anchor captured on
  attachment. Turn off relative for world axes. Selecting a different rig starts from
  its defaults. clearCameraMovement removes the rig. setCamera still or reset also
  clears its keys. setCameraPath replace only replaces named tracks.
- applyCameraPreset {id,name,subject?}, saveCameraPreset {id,name,recipe?,previous?}
  and deleteCameraPreset {name} operate on a local library. Ask before changing a
  person's presets. No project depends on the library after application.
- startCameraRecording {id,range:{start,end}} plays for the person to operate the
  camera. stopCameraRecording {smoothing,tolerance} prepares a review. Accept with
  acceptCameraRecording or discard with cancelCameraRecording. A pending take is
  only visible on the monitor. Other edits cancel it. Accept before export or save.
- bakeCameraMovement {id,simplify,tolerance,replace} combines the rig with authored
  camera keys. Get permission before replacing existing camera tracks. It samples
  at sequence fps through the end, one undo step. Split over 36,000 frames first.
  bakeFollow {id,subject,responseMs,replace} is a target-only bake on Standard.
  The regular camera tracks carry the bake. Optional exposure stays separate.
- Use authoredScene for the editable controls. sceneAt(clip, timelineTime, aspect)
  is the evaluated camera and scene. CameraBackend.evaluate in shared/camera.ts
  never reads previous poses. Only immutable data may be reused in its WeakMaps.
  clip.in minus movement.origin keeps the original phase and movement.span keeps
  the duration across trims and cuts. Use shotFrame for the final picture, including
  optics. The same path serves the engine and textImagesFor. A continuously moving
  scene must never hold the last keyed image. Keep all editor overlays outside it.
- Tests are camera-test and camera-advanced-test in tests/run.mjs, in addition to
  scene-test and scenes-test. Run setup-test and filelink-test separately too.

## Run it

```
npm install            # first time only
npm run build
node_modules/electron/dist/electron.exe .
```
Or double-click `Start Kumi Studio.cmd`. `npm run typecheck` must pass before you hand work back.

### The packaged copy (for other people; no Node.js on their PC)

`node packaging/make-app.mjs [--zip] [--no-speech]` writes `dist/Kumi Studio/`: Electron's `dist`
folder with `electron.exe` renamed to `Kumi Studio.exe` and given the editor's icon and name
(see "The icon and the front page"), the editor as plain files in
`resources/app` (a small `package.json`, `out/`, and of `node_modules` only ffmpeg-static),
the tools in `resources/tools` (`vedit-mcp.mjs`, `vedit.mjs`, `ffprobe/`, `whisper/`),
an empty `user/`, `READ ME FIRST.txt`, `licenses/`, `Guide/`. No download, no packaging tool: it is
Electron's documented manual packaging. Only a folder the script made itself (it leaves a mark
file) is ever replaced, and that copy's own `user/` folder is kept across a rebuild: moved aside
first, put back after the zip is written, so a zip never carries the owner's settings.
AN OPEN COPY IS NEVER TOUCHED (2026-12-10): the script first tries to open that copy's program
file for writing; Windows refuses while the editor runs, and the script then stops with "is
open ... Nothing was changed" BEFORE the "user" folder is moved. (It used to move "user" aside
first and only then fail on the locked program, which left an open editor without its "user"
folder until someone put it back.) If clearing the folder fails later all the same, the
script puts "user" back itself. Before any make-app run, look at which folder every running
"Kumi Studio.exe" (and, from before the name, "Video Editor.exe") comes from: a copy somebody has open gets a NEW --out folder.

- `app.isPackaged` is true there (the program is not named electron.exe). **Everything that
  depends on where the editor runs from goes through `src/main/paths.ts`**: `toolsDir()` (real
  files other programs start: never `app.getAppPath()`, which a later setup program may turn
  into an archive), `workDir()` (a real folder to start helpers in), `userDirs()` (the user's own
  styles / shortcuts / presets / templates / guides / LUTs: `user/` in the project folder; packaged,
  `user/` next to the program if that folder exists, else only userData; a test copy, only its
  own data folder).
- The AI helper and `open_editor` start the tools on the editor's own program with
  `ELECTRON_RUN_AS_NODE=1`, so no Node.js is needed; anything that then starts the editor itself
  must take that variable out of the environment again.
- One editor per data folder (`requestSingleInstanceLock`; a test copy has its own data folder,
  so it is separate). A `.vedit` path on the command line is opened at the start, and a second
  start passes its path to the open editor (through the usual Open, which asks about unsaved
  work). start-test checks this.
- Test the packaged copy with the same suites: `VEDIT_TEST_APP=<...\Kumi Studio.exe> node
  tests/run.mjs`. Rebuilding `out/` does not change a packaged copy: run make-app again (with
  the packaged editor closed).
- A newer copy takes an older one's place by hand (no setup program yet): rename the old
  folder, unzip to the same place and name, copy `user` across. READ ME FIRST.txt and the
  packaged guide say so; keep them true when what lives in `user` or in userData changes.
- What the copy says to the person who gets it is `packaging/READ ME FIRST.txt` and
  `packaging/THIRD-PARTY.txt`, with `{NAME}`, `{VERSION}`, `{BUILT}` (the day
  it was made: several copies share one version number) and `{SPEECH}` filled in. The speech
  engine's two licence texts are kept in `packaging/licenses/` (whisper.cpp, and OpenAI's for the
  model); make-app refuses to make a copy WITH the engine when one is missing.
- `Guide/Guide.md` is README.md with the parts that only fit one of the two copies swapped
  (how to start it, how to connect a chat, how to pass it on). In README.md, each marker on a
  line of its own: `<!-- workshop -->` ... `<!-- /workshop -->` is left out of the packaged
  guide; `<!-- packaged` ... `-->` (hidden in README.md) is shown in it. make-app refuses when a
  marker is left open or the packaged guide still names `Start Kumi Studio.cmd` or make-app.
  When a part of the guide is only true in the editor's own folder, mark it; do not write a
  second guide. Of `docs/` only the pictures the guide SHOWS are copied (nothing else belongs in `docs/`: working
  pictures go to `private/`), and make-app refuses a
  copy whose readable files contain this PC's user name. It cannot read a picture: LOOK at
  every new guide picture before it goes into `docs/` (the bottom status line and the AI
  panel show file paths; a test project lives under C:/Users/<name>/...), and take guide
  pictures with test footage only. `NOT_OPEN` in tools/vedit-mcp.mjs names the right file to double-click for the
  copy it runs from (`PACKAGED`).
- THE LICENCE (2026-12-10; the owner wants a free app that is licensed properly): the editor's own source is GPL-3.0-or-later.
  `LICENSE` in the editor's folder is the GPL 3 text, `package.json` says so, and make-app
  REFUSES to make a copy without either (it puts the text into `licenses/` as "LICENSE (this
  editor, GPL v3).txt"). `packaging/THIRD-PARTY.txt` is the one place that says whose work is
  in a copy: keep it TRUE, part by part, whenever something bundled changes (a new library in
  package.json's dependencies, another ffmpeg build, a font or a sound that ships). It must
  never promise more than the copy holds (it once said a README "says exactly which source
  code it was built from and where to get it"; it only names the FFmpeg commit and library
  versions). The same in short is in READ ME FIRST.txt, in the guide ("Free software: what
  you may do with it") and at the bottom of Help ("About this editor").
  CODE TAKEN FROM SOMEONE ELSE keeps their copyright lines and licence in the file:
  `renderer/src/compressor.worklet.js` is a port of FFmpeg's af_sidechaincompress.c (LGPL
  2.1 or later, used under GPL 3 as its section 3 allows) and has that header; it ships as a
  readable file. If you ever port or copy code again, say so in the file and in
  THIRD-PARTY.txt, and check its licence fits GPL 3 first. ffmpeg and ffprobe are separate
  programs the editor starts; that is why their GPL does not decide the editor's licence.
  FFPROBE (2026-12-10, the owner said yes to the download): it used to come from the
  ffprobe-static package, a 2018 build whose builder's site has closed, so its source could
  not be named. It is now `tools/ffprobe/ffprobe.exe`, taken from the builder's own zip of the
  SAME build as ffmpeg-static's ffmpeg.exe by `packaging/get-ffprobe.mjs` (one 88 MB download;
  it only keeps the file when the ffmpeg.exe in the zip is byte for byte ours, and writes
  "WHERE THIS IS FROM.txt" with the address and checksums). `FFPROBE` in main/media.ts looks
  in `toolsDir()/ffprobe` (else plain "ffprobe" from the computer); the suites use the same
  file; make-app copies the folder to `resources/tools/ffprobe` and REFUSES a copy when it is
  missing or when the two programs do not print the same build name. ffprobe-static is no
  longer a dependency. After a fresh `npm install` on another PC: run get-ffprobe once (on a
  network that inspects traffic: `node --use-system-ca packaging/get-ffprobe.mjs`; ask before
  the download). If ffmpeg-static is ever updated, ffprobe must be fetched again from that
  build, and THIRD-PARTY.txt names the version in three places.
  FFMPEG'S SOURCE NEXT TO EVERY DOWNLOAD (2026-12-11): `packaging/get-ffmpeg-source.mjs`
  fetches `ffmpeg-6.1.1.tar.xz` from ffmpeg.org into `dist/ffmpeg-source/` (about 10 MB; it
  checks the checksum; the release tag n6.1.1 is the very commit the build's README names).
  make-app REFUSES `--zip` while that file is missing or is not the expected one, and refuses a
  copy whose ffmpeg.exe is not that version. A RELEASE PAGE ALWAYS CARRIES TWO FILES: the zip
  and that archive; THIRD-PARTY.txt, READ ME FIRST.txt and the guide promise it. It is FFmpeg's
  OWN source only. The other libraries inside the build are named in the build README (most
  with a version; zlib, bzip2 and a few more from the build tools without one), the builder
  publishes no build scripts, and nobody here gathered their sources: THIRD-PARTY.txt says
  exactly that and must not say more. A build of which every part can be archived would mean
  another FFmpeg build (ask first). If ffmpeg-static is ever updated: the constants in
  get-ffmpeg-source.mjs, get-ffprobe.mjs and THIRD-PARTY.txt change together.
  STILL OPEN: a contact for the copyright line (today "the <name> authors": the owner's name is
  not to be put into shipped files without asking).
- GOING PUBLIC (the owner's decisions): no round of testers any more, 0.1.8 goes straight to
  GitHub as the zip (2026-12-11), so a copy no longer holds a text for testers (the old one is
  in `private/earlier`). NO PAID SIGNING (2026-12-10): the copy goes out unsigned. READ ME
  FIRST.txt and the guide say how to get past the blue "Windows protected your PC" box, and
  the download page must say it too: keep them true. A setup program exists since 0.1.9
  (see "Project files, and the setup program"); it is unsigned as well.
- THE REPOSITORY (2026-12-11): the editor's folder is a git repository, branch `main`, and
  `origin` is a repository on the owner's own GitHub account. IT IS PUBLIC since 2026-12-11
  (release v0.1.8), so A PUSH IS A PUBLICATION: push only what the owner asked to have
  published, and say what is going up. Commits carry that account's no-reply address, set for THIS repository only (`git
  config --local`): never a work address, and GitHub is set to refuse a push that would show
  the real one. Before every commit: `node packaging/check-public.mjs`, then look at what is
  staged. A push is typed into the owner's own terminal, where the sign-in is theirs; never
  handle a password or a token. The account is named for the editor, not for a person (the
  owner renamed it before anything was public), so the address may be written down.
  IF A COMMIT EVER HAS TO BE TAKEN BACK (a name or a file that must not be public): pushing
  over it is NOT enough. The repository's "Activity" page on GitHub lists every push with the
  commits it replaced, and they can still be opened from there. While the repository is
  private and nobody else has it: rewrite here, delete the repository on GitHub, create it
  again, push (done once, on 2026-12-11, for the old account name; a deletion is confirmed
  with the owner first). Once it is public that way is closed: ask the owner what to do.
- A RELEASE (as 0.1.8 was made, 2026-12-11): on the repository's Releases page, a new release
  with the tag `v<version>` on `main`, the title "Kumi Studio <version>", and TWO files: the
  zip make-app wrote and `dist/ffmpeg-source/ffmpeg-6.1.1.tar.xz`. The text says how to start
  it, how to get past the blue Windows box, and why the second file is there. GITHUB WRITES
  THE ZIP'S NAME WITH DOTS (`Kumi.Studio.0.1.8.Windows.zip`: blanks and brackets go): name
  it that way in the text. A file over 10 MB cannot be attached by an AI's browser tool: the
  owner drags the zip onto the form. After publishing, hold the sha256 GitHub shows beside
  each file against ours, and open `releases/latest` (the front page's Download link). The
  release was published while the repository was still private, so all of this could be
  looked at before anyone else saw it; do the same next time with a draft.
- WHERE THE EDITOR LIVES is written in ONE place: `"homepage"` in package.json. make-app puts
  it wherever a text has `{HOME}`: READ ME FIRST.txt ("WHERE IT LIVES", and the FFmpeg
  sentence, which names `{HOME}/releases`), THIRD-PARTY.txt (the editor's own source, and
  FFmpeg's), and the packaged guide (a `<!-- packaged` part of "Free software"). It refuses
  to make a copy without a homepage, or with a packaged guide that no longer says it. If the
  repository ever moves: change package.json (and `git remote set-url`), nothing else.
  Help's "About this editor" names it too, with the version (`Lives` in HelpPanel.tsx: the
  address is `homePage()` in main, read from the package.json the editor runs from, which is
  why make-app writes "homepage" into a packaged copy; the button opens that one address
  through main, and a test copy opens no browser).

## Working on a video with the user

The user has a `.vedit` project open in the app with **Live sync** on: every edit they make is
saved to the file, and every change to the file shows up in their app (undo-able).

Use the `vedit` MCP tools (`tools/vedit-mcp.mjs`, registered in `.mcp.json`). The same things are
available from the shell as `node tools/vedit.mjs <command>` if MCP is not connected.

1. **See what they see first.** `get_timeline` (compact text, cheap), then `screenshot` (the window)
   or `get_frame` (the program picture at a time) when you need to look.
2. **Read their notes.** `get_notes` returns what the user circled and asked for, with pictures.
3. **Say what you are doing.** `say` puts one plain line in the app's "Working with AI" panel.
   Call it before each meaningful step. Actions you run are logged there automatically.
4. **Edit** either way:
   - `run_action` (list in the tool description and in `src/renderer/src/actions.ts` → `commands`), or
   - edit the `.vedit` JSON file directly (format below). The app loads it live.
5. **Check your work** before saying it's done: `get_timeline` again, `get_frame` at the cut, and for
   exact frames export a short In/Out range or grab frames with the bundled ffmpeg
   (`node_modules/ffmpeg-static/ffmpeg.exe`).
   If the user says "watch my notes", loop on `wait_for_notes` (shell: `node tools/vedit.mjs wait-notes`):
   it returns as soon as they SEND notes (usually several at once, after going through the edit:
   read them all and the whole timeline before changing anything), and the app shows them that
   you are watching.
6. **Answer each note** with `reply_note` (set `resolved: true` only after you checked the fix).
7. **When unsure** (which take, where a cut goes, what a note means), `ask_user`. It pops up in the
   app. If it returns `status: "waiting"`, call `get_answer` with the id. Don't guess.

Token care: prefer `get_timeline` over `get_project_json`, and ask for pictures only when you need
to look. The app shows the user a running estimate of what it has sent you.

## How notes reach an agent

- The editor can start an agent by itself: when the user saves a note and "New notes go to" is set
  to Claude Code or Codex, `src/main/agent.ts` runs `claude -p` or `codex exec` in the background with
  only the `vedit` MCP tools allowed, and a prompt listing the notes. If you are that agent, the user
  is not in a chat with you: talk to them only through `say`, `ask_user` and `reply_note`.
- A chat agent that is waiting on `wait_for_notes` gets the notes instead.
- SEND NOTES (2026-12-10; `tests/sendnotes-test.mjs`): every note used to start
  the AI at once, while the owner was still going through the edit; the owner asked for one
  button that sends them all. Notes are
  now HELD by default and handed over together. The pieces:
  - The choice is the EDITOR's, in main's settings.json: `notesNow: true` = each note goes as it
    is saved; missing = held (the default). `agentState().send` ('hold' | 'now') carries it to
    the page, `agent:setSend` / `window.api.setNoteSending` changes it, the AI panel's second row
    (`.helper.send`, "Send them") is where the owner sets it.
  - A note has `sent` (ISO date; shared/project.ts): set when an AI really PICKED IT UP, not when
    the owner pressed the button. `noteWaiting(n)` = the owner's, not done, no reply, not sent;
    `noteUnanswered(n)` = sent, and no reply came. Old projects' open notes simply count as
    waiting. The mark is written by `notesSent(ids)` in actions.ts, which MAIN calls
    (`window.__vedit.notesSent`) from the two places a note leaves the queue: `handleNotes` (the
    helper the editor starts) and `/wait-notes` (a chat that watches). It is NOT an undo step
    (`setState`, no `commit`). `store.notesQueued` = sent by the owner, not picked up yet (the AI
    is busy): shown as "going next"; `notesBack(ids)` returns them to waiting when the picked AI
    is not on the computer.
  - `addUserNote` hands a note over at once only with `send === 'now'` AND someone to get it
    (`notesGoTo()`: a watching chat, else the helper). Nothing is queued "for later" any more: a
    note nobody took is waiting, with the button. `sendNotes {ids?, unanswered?}` is the one way
    a batch goes (the Notes tab's `.send-notes`, the reminder `.note-send` beside the Note
    button, "Send only this one" `.send-one`, "Send again" `.send-again`); it refuses in words
    when nobody is set to get notes. `getNoteSending` gives mode, to, waiting, queued,
    unanswered; `setNoteSending {mode}` only when the owner asks.
  - WHAT THE AI IS TOLD about a batch is `BATCH` in main/agent.ts (in `notePrompt` when there is
    more than one note) and the same words in tools/vedit-mcp.mjs (in front of `wait_for_notes`'
    answer): read everything first, a removal beats polishing the removed part, notes move with
    the edit so look a note's place up again, ask when two notes contradict. Keep the two alike.
  - The note's state is on a line of its own (`.note-way`) because the head row is full: a
    button there pushed Done and × out of the column (the suite checks the notes still fit).
  - The suite never starts a real AI: its "AI" is a pending `/wait-notes`, and where it picks a
    helper it first switches `testNoAi(true)`. Keep it that way: a test that sets "New notes go
    to" on a PC with Claude Code installed and then sends a note spends the owner's tokens.

## Project file format (`*.vedit`, JSON) — see `src/shared/project.ts`

- Times are **seconds**; clip `start`, `in`, `duration` must land on whole frames of `settings.fps`
  (`Math.round(t * fps) / fps`).
- `tracks`: video tracks first (`V1` is the bottom layer), then audio tracks.
- `clips`: `{ id, mediaId, trackId, start, in, duration, volume, linkId? }`. A video clip and its
  own audio share a `linkId`; move/trim them together.
- `media[].path` is stored relative (forward slashes) when the file is inside the project folder.
- `inPoint` / `outPoint`: the In/Out range. `outPoint` is where the range ends (that frame is not
  included). `null` or missing = not set.
- Text clips: `kind: "text"`, `mediaId: ""`, and `text: { text, font, size, color, bold, italic, align,
  x, y, outline, outlineColor, shadow, box, boxColor, boxOpacity }` (see `TextProps`). `size` is a
  percent of the frame height; `x`/`y` are the centre of the text, 0..1. Use `addText` / `setText`.
  Drawing is in `src/renderer/src/text.ts`; the export overlays the same drawing as a PNG.
- Captions: `transcripts[mediaId].words` is every spoken word of a media file with its time in that
  file (`s`, `e` seconds, `w` text; `w: ""` hides a word). The captions shown on the timeline are
  derived from the clips by `src/shared/captions.ts` (`captionCues`), so they follow cuts. Never write
  caption lines by hand; use `transcribe`, `getCaptions`, `replaceInCaptions`, `setCaptions`.
  `captions.style` is the look, `captions.on` shows or hides them.
- Place, fades and dissolves: `clip.transform` (x, y, scale, crop, opacity; missing = fits the frame),
  `clip.fadeIn` / `fadeOut` (seconds, picture and sound), `clip.dissolve` (seconds, cross dissolve from
  the clip touching its start on the same track). The maths lives in `src/shared/motion.ts` and is
  used by both the preview (`engine.ts`) and the export (`export.ts`): change it in one place only.
  During a dissolve the earlier clip plays past its end and the later one starts before its start
  (`clipBlends`), which needs spare footage beyond the cut. Use `setTransform`, `setFades`, `setDissolve`.
- Export timing: every clip is placed in whole frames and switched on by time with half-frame margins
  (`export.ts`). Do not use ffmpeg's `n` inside `overlay` enable expressions (it is not the output
  frame number) and do not round clip times to a few decimals there: both caused off-by-one frames.
- Caption adjustments by hand live on the words: `b` (a caption starts here), `j` (stays with the
  word before), `h` (the caption ends exactly at this word's end). Use `setCaption`; never set them yourself.
- Tests live in `tests/` (they used to be in a temp folder and were wiped once: keep them here).
  `node tests/run.mjs` builds nothing, starts a SEPARATE test copy of the editor (VEDIT_TEST=1,
  port 3276, its own data folder), runs every suite and stops it; `node tests/run.mjs trim-test`
  runs one. Suites write exports and pictures to `%TEMP%/vedit-tests`. Never point a test at port
  3275: that is the editor the owner is working in. Add a suite for each new feature and run the
  whole set before saying something is done.
- Source monitor and trim tools: `store.source` is the media id open in the source monitor
  (`SourceMonitor.tsx`, played by `sourcePlayer` in source.ts), `store.activeMonitor` says which
  monitor the keyboard drives, `store.targets` the tracks Insert / Overwrite use, `store.tool`
  the timeline tool. In / Out of a file live on the media item (`markIn`, `markOut`).
  The operations are pure functions at the end of ops.ts: `placePiece` (insert / overwrite),
  `rippleTrim`, `rollEdit`, `slipClip`, `slideClip`, `withMarker`. Each clamps to the footage
  that exists and applies to linked clips unless `solo`. Markers are `project.markers`; they move
  with ripples and cuts (`shiftAfter`, `cutRanges`) and are snap points. The engine plays at other
  speeds and backwards through `engine.shuttle` (J / K / L).
- Transitions (`src/shared/transitions.ts`): the later clip of a cut has `dissolve` (seconds) and
  optionally `transition` {kind, dir, soft}; missing = a plain cross dissolve, which keeps its old
  path (the later clip fades in over the earlier one). Other kinds: `clipBlends` marks the pair
  (`inKind`, `inWith`, `outWith`); the preview draws both clips on sheets and joins them in
  `renderer/transitions.ts` with the SAME formulas as ffmpeg's xfade (its progress runs 1 -> 0);
  the export turns each clip of such a chain into a full-frame see-through layer and runs them
  together with `xfade` (`flush` in export.ts), then lays the result on the picture once. A new
  kind = an entry in `TRANSITIONS`, its `xfadeName`, and a case in `drawTransition`; then
  transitions-test must show it matching the export as closely as an untouched clip.
  `setTransition {ids?, at?, kind?, dir?, soft?, duration?}`, `listTransitions`.
- Effects (`src/shared/fx.ts`, `src/renderer/src/fx.ts`): the finer colour controls are extra
  fields on `clip.color` (`temperature`, `tint`, `exposure`, `gamma`, `blacks`; missing = neutral),
  blur and sharpen are `clip.fx` {blur, sharpen}. shared/fx.ts works the numbers out ONCE
  (`gradeOf`: per-channel gain, lift, exponent; `sharpenKernel`; `blurSigma` as a percent of the
  clip's own picture height) and both sides use them: the preview as SVG filters in sRGB plus a
  canvas blur on a copy whose edge pixels are repeated outwards (`processed`), the export as
  `lutrgb`, `convolution` and `pad + fillborders + gblur + crop` on planar RGB BEFORE the clip is
  sized. Order on both sides: sharpen, blur, grade, then brightness / contrast / saturation.
  An adjustment layer is a clip with `kind: 'adjust'` and `adjust.amount`; it has no picture of
  its own and its `color` / `fx` go on everything drawn on the tracks under it (preview:
  `drawAdjust` re-draws the frame so far through the filters; export: `split` -> filters ->
  `overlay` with an enable window, amount and fades as alpha). `setClipColor` takes the new
  colour fields, `setEffects {ids?, blur?, sharpen?, reset?}`, `addAdjustment {time?, duration?,
  track?, look?, color?, blur?, sharpen?, amount?}`, `setAdjustment {ids?, amount}`. A new effect
  = numbers in shared/fx.ts, a browser filter and an ffmpeg filter built from the same numbers,
  a slider in `GradeControls.tsx`, and a check in effects-test that the export matches the
  preview as closely as an untouched clip. Not built: effects on titles
  and shapes themselves, keyframed blur.
- Scrubbing (engine.ts `sync`, stopped branch): a player is sent to a new spot only when its last
  request has finished (`el.seeking` false, or 4 s have passed), never while one is in flight:
  restarting the request on every mouse move meant no frame ever arrived while dragging. While a
  frame is on its way, `drawClip` shows the last one that clip had (`held`, a copy at most 960
  px, made only while stopped) instead of leaving a hole. `settle()` (used before every picture
  taken for the AI and by the tests) therefore also waits while `lagging` (a player not yet sent
  to the playhead) or `stale` (the last draw used a stand-in) is set. `getPlayers` shows where
  every player is. Do not read the program canvas with getImageData (tests included): the browser
  then switches that canvas to a slower kind that draws differently; copy it to another canvas first.
- The mixer (shared/mixer.ts, renderer/mixer-audio.ts, renderer/compressor.worklet.js): an audio
  `Track` may have `volume` (plain gain), `pan` (-1..1), `solo`, `eq` and `comp`, and a sequence
  has `settings.master`. All optional, and taken off again when back at "nothing", so a project
  that does not use the mixer is unchanged. Order on a track: its clips mixed together -> EQ ->
  compressor -> volume -> pan -> master. ONE set of numbers drives both sides: `eqBands` /
  `panGains` / `compNumbers` feed the preview's `TrackChain` (Web Audio nodes) and
  `trackFilters(track)` (the ffmpeg chain the export puts on the track's mix). The EQ bands are
  the cookbook biquads both sides implement (Web Audio wants a high-pass Q in dB, ffmpeg shelves
  need `t=s:w=1`). The preview's compressor is an AudioWorklet that is a line-for-line port of
  ffmpeg's `acompressor` (downward, RMS, link=average, knee 2.82843): do not swap it for
  DynamicsCompressorNode, which sounds different and adds its own make-up gain. The worklet is
  imported with `?url&no-inline` because the page's CSP only loads scripts from its own folder
  (an inlined data: URL is refused). mixer-test renders a file through `TrackChain` in an
  OfflineAudioContext (`window.__vedit.soundKit`) and compares it with the exported WAV sample by
  sample: they agree to about one 16-bit step. Keep it that way when adding a stage: add it to
  both `TrackChain.set` and `trackFilters`, in the same place in the order, and add a case there.
  Preview routing (engine.ts `Sound`): clip gain -> the bus of its track (`bus(key, track, heard,
  parent)`) -> master. A nested sequence gets buses of its own (key = `<clip id>/<track id>`)
  that meet in a `nest` gain (the stand-in clip's volume and fades x the inner master) feeding
  the bus of the track the stand-in is on. `audibleTracks` is the one rule for Mute and Solo
  (any Solo silences every non-Solo track; Mute wins) and the EXPORT FOLLOWS SOLO, so switch
  Solo off after listening. Commands: `getMixer`, `setTrackMix {track, db | volume, pan, mute,
  solo, eq, comp, reset, live}`, `setMaster {db}`, `listMixPresets`, `showMixer`. `setSettings`
  now merges, so it does not wipe `settings.master`.
- LUT files (shared/lut.ts, main/luts.ts, renderer/lut.ts, components/LutPanel.tsx):
  `clip.color.luts` is a LIST of `{name, amount?, off?}`: the NAME of a .cube file in the
  library, its strength (0..1, missing = 1), and "switched off" (kept on the clip, skipped).
  The picture goes through them in order. (For a few hours one LUT was written as `color.lut` /
  `color.lutAmount`; `lutsOf` still reads that, `withLutList` writes the list. Always go through
  `lutsOf` / `activeLuts`, never the fields.) The library is `user/luts` in the editor's folder
  (a test copy: its userData), plus a `LUTs` folder next to the open project file, looked in
  first (Package Project copies the used ones there). Added files are COPIED in; names are
  case-blind. `parseCube` reads 3D .cube files up to 65 a side (TITLE, comments, DOMAIN_MIN /
  MAX and LUT_3D_INPUT_RANGE are handled: a table for another input range is worked out again
  for 0..1) and says in words what is wrong with a bad file.
  ORDER: sharpen / blur, then the LUTs, then the grade, then brightness / contrast / saturation.
  A CLIP'S COLOR AS A LUT (`shared/bake.ts`, `saveGradeAsLut` in actions.ts, `saveLut` in
  main/luts.ts, IPC `luts:save`): `lookAt(color, tables, r, g, b)` is that same ORDER for one
  colour in plain JS (LUTs that are on at their strength, `gradeOf`, then brightness / contrast /
  saturation), with no 8-bit rounding in between; `bakeLut` fills a table from it and
  `lookFileText` writes the .cube (TITLE, a "# Made with Kumi Studio from ..." line, then
  `cubeText`). If a colour control is ever added or its maths changed, change `lookAt` with it:
  `tests/trial-test.mjs` holds the baked LUT against the real preview and a real export (it
  agrees to about 5 steps of 255; the difference is the rounding the real pipeline does between
  its steps). Blur, sharpen and masks cannot be in a LUT (`leftOut` names them). `saveLut`
  never writes over a LUT unless `replace` is passed, and never over one that came with the open
  project; it writes into `editorDirs()` like `addLut`. The row in the LUTs tab is
  `.lut-save` (a name box and a button; Electron has no `window.prompt`).
  COLOR WHEELS (`clip.color.wheels`, `shared/fx.ts`, `components/ColorWheels.tsx`,
  `tests/wheels-test.mjs`): `{shadows?, mids?, highlights?}`, each `{hue (degrees: 0 red, 30
  orange, 60 yellow, 120 green, 180 teal, 240 blue, 300 magenta), amount 0..1}`. A wheel becomes
  a push on red, green and blue that adds up to nothing (`wheelPush`: amount x cos(hue), cos(hue -
  120), cos(hue - 240)), and the three pushes are worked INTO the grade of step 2, which is why
  `Grade` now has `lift`, `gain` and `exponent` per channel: shadows add to the lift (x 0.15),
  highlights scale the gain (x 0.25), mids bend the exponent (2 ^ (-0.5 x push)). So there is no
  new filter anywhere: the preview's SVG transfer functions, the export's `lutrgb` and the LUT
  bake all read `gradeOf` and got the wheels for nothing. Keep it that way: a change to the
  strengths (`WHEEL_STRENGTH`) or the maths is made in `gradeOf` only, and the test holds the
  preview, the export and a baked LUT against the same formula. `cleanWheels` (shared/project.ts)
  drops wheels that do nothing; `slidersNeutral` counts wheels as "not neutral" (it means
  "everything but the LUTs"); `colorControlsInUse` gives the words for a sentence. `setClipColor
  {color: {wheels}}` merges wheel by wheel (`mergeWheels` in actions.ts: hue as a name through
  `hueOf`, amount above 1 read as percent, null / amount 0 takes one off, `wheels: null` all; a
  named look starts without wheels) and returns them in words. The control: red sits at 105
  degrees counter-clockwise from 3 o'clock, as on a vectorscope (`WHEEL_RED_AT`, `wheelSpot`,
  `wheelAt`; the CSS `conic-gradient(from -15deg, ...)` paints the same layout). A press puts the
  dot under the mouse, Shift moves it a fifth as far, double-click takes the color off. The
  change becomes final (one undo step) 320 ms AFTER the mouse is let go, so the two clicks of a
  double-click are not steps of their own; `GradeControls.finish` drops a gesture when something
  else changed the project meanwhile, and makes no undo step when nothing changed in the end.
  The wheel uses pointer capture: a test that drags out of the wheel must send its moves with
  `modifiers: ['leftButtonDown']` (a real mouse does), or Chromium lets go of the capture.
  Preview: `lutPass` (once per active LUT) draws the used part of the picture on a 2D canvas (so
  its colours going in are exactly what any clip gets), runs it through a WebGL2 program that
  mixes the eight table entries around each colour by hand (texelFetch, no card filtering),
  mixes with the untouched picture by the strength, and CUTS DOWN to a whole step of 255,
  because that is what ffmpeg's lut3d does (it truncates; measured). Export: `lutFilesFor`
  writes a tidy .cube per LUT and strength into the render's folder with the strength worked
  into the table (`cubeText`; the mix between entries is straight, so this is exact) and the
  clip gets `format=gbrp,lut3d=file=..:interp=trilinear[,lut3d=...]` in its own-picture effects
  (`pre`), or `gbrp10le` when the clip's file has more than 8 bits and no sharpen / blur comes
  before. A LUT that is not on this computer: the preview shows the clip without it, a banner
  names it, and `lutFilesFor` REFUSES the export (for LUTs that are switched on).
  `isNeutralColor` counts LUTs as a colour change (so the colour object is kept);
  `slidersNeutral` asks about the sliders alone. The owner asked for LUTs to have their OWN TAB
  (side tab `luts`, between Clip and Captions) instead of a row in the Clip tab: the top lists
  the selected clip's LUTs (tick, strength, order, remove), the bottom the library (click = on /
  off the clip). The Clip tab's Color section only has a button that opens it. Commands:
  `listLuts` (with `missing`), `addLut {path?}`, `removeLut {name}`, `getLuts {id?}`, `setLut
  {ids?, lut, amount?, on?, add?, remove?}` (a name alone = the only LUT; `add: true` = one
  more), `setLuts {ids?, luts: [{lut, amount?, on?}]}`. lut-test checks preview pixels (exact)
  and ProRes export pixels against the tables' numbers, stacks and the tab included.
- Stabilizing (shared/stabilize.ts, main/stabilize.ts, renderer/stable.ts, components/
  Stabilize.tsx): `clip.stabilize` = `light` | `medium` | `strong` | `lock` on a clip of a VIDEO
  FILE. ffmpeg's vidstab in two steps on a STRETCH of the original file: `stableRange` = what the
  clip uses, 2 s more each side, widened to steps of 2 s (so a small trim keeps the work).
  "Look" (`vidstabdetect`) writes the camera path to `<key>.trf` (per file + stretch; for `lock`
  also per reference frame, which is the clip's in-point: `tripod=N`). "Steady"
  (`vidstabtransform`: `smoothing` = SMOOTH_SECONDS x fps, or `tripod=1`; `optzoom=1`; `interpol=bilinear`,
  because bicubic took nearly three times as long at 3K for a picture 46 dB from it)
  makes the PREVIEW copy `<key>_<level>.mp4` (short side at most 1080, H.264, every frame at its
  own moment, timed from its first frame). All in `userData/cache/stable` (10 GB), never next to
  the footage. Both steps run with the cache folder as their working folder because a filter
  setting cannot hold a Windows drive letter.
  PREVIEW: `engine.element` plays the copy; its first frame is `start` seconds into the file
  (measured: the "look" step prints the first frame's time), kept as `shift` on the player, and
  `sync` asks the player for `sourceAt(c, t) - shift`. A steadied copy takes the place of a
  lighter copy. EXPORT does NOT use the copy: `stableFiles` copies the .trf into the render's
  folder and the clip's input becomes the SAME stretch with the SAME seek (`-ss` / `-t` strings
  as stored), then `vidstabtransform` with the same settings, then `trim` to the frames the
  clip needs and `setpts=PTS-<skip>/TB` so they are timed exactly as if only they had been read
  (`steady` in export.ts, put before the head in `lay`). So the export has the original's
  quality and the preview's motion; it waits for work that is not done. vidstab works on 8-bit
  pictures (ffmpeg converts 10-bit footage on the way in). The zoom it settles on is read from
  its log ("Final zoom") and shown to the owner. A freeze frame is not stabilized. Commands:
  `setStabilize {ids?, level}`, `stabilizeStatus {ids?}`. stabilize-test makes a shaky clip
  with a patch that counts frames: it checks the shake in the export (12.6 as shot, 0.14 at
  medium), that preview and export show the SAME frame and picture at every moment (the copy
  starts part-way into the file; also at double speed), a trim inside and a slip outside the
  stretch. A test picture needs detail in every direction: plain bars gave vidstab nothing to
  hold and looked like a failure.
- A mask that limits a clip's EFFECTS (shared/mask.ts `scope: 'effects'`, `limitsEffects`): on a
  video or picture clip the mask then does not cut the clip; the whole clip shows and its
  sharpen / blur, LUTs and colour apply only inside the mask's shape (outside with `invert`),
  blended by the mask's soft edge. Missing scope = the mask cuts, as before; titles and shapes
  always cut; an adjustment layer's mask always limited its change. Preview (`drawClip`): the
  changed piece is cut to the mask as usual (`masked`), then `changedInside` lays it over the
  untouched piece THROUGH the colour filter, and that composite is placed with the clip's
  opacity (so a half see-through clip has no seam). Export (`lay` in export.ts): the input is
  put on the clip's frame clock, `split`, made once without and once with `pre` + `look`, the
  second goes through `maskMul`, `overlay` puts it on the first, and only then come opacity /
  fades and placement; for that every way of placing a clip hands `lay` a recipe `(pre, look)
  => chain` for its head. A scope-effects mask on a clip with no effects does nothing. The
  owner asked for this (blurring the edges should not need a copy of the footage) and for
  beginners to manage it alone: `areaEffect {ids?, kind: blurEdges | darkenEdges | blurSpot}`
  (buttons under "Only part of the picture" in the Clip tab) sets up a soft oval and the effect
  in one step and leaves an existing effects-mask's shape alone; it refuses a clip whose mask
  cuts it. `setMask {scope: "cut" | "effects"}`. area-test checks preview and export pixels
  inside and outside, the soft edge, opacity, a moving mask and a mirrored clip.
- Guides over the picture (shared/guides.ts, components/Guides.tsx): title / action safe, centre,
  thirds, what Reels / TikTok / Shorts cover on an upright video, and what another shape cuts
  off. Each guide is plain data (boxes, a covered frame as insets, a crop shape, lines), all in
  fractions of the picture; the user's own are in `user/guides.json`. They are drawn in the SVG
  that lies over the program picture and NOWHERE ELSE (a guide with `app` set is something an
  app lays OVER the picture, drawn dimmed with a sketch of the app's buttons; a `crop` guide is
  really cut off, drawn dark and striped; the owner read the first as a cut when both looked alike): not in the canvas, so not in frames for
  the AI, not in exports, and they step aside while a note is circled. Which guides are chosen
  and whether they show is kept in localStorage (`vedit-guides`), not in the project. The
  phone-app numbers are approximate and sourced in the comment at the top of guides.ts.
  Commands: `listGuides` (also gives `clear`, the part no guide covers), `setGuides {guides?,
  on?}`, `saveGuide {name, top, right, bottom, left}` (percent), `deleteGuide`.
  REELS IS MEASURED (2026-12-10; the owner sent four screenshots of real Reels, two from each
  app, and asked for the exact layout): a guide may have `areas` (the parts an app really
  covers: `top`, `buttons`, `text`, each a box in fractions of the VIDEO) and `sides` (what a
  tall phone cuts off each side, because the video is made to fill the screen). Then only the
  areas are dimmed, each with a sketch of what sits there (`AreaSketch`), the sides are
  striped like everything that is really cut off, and `cover` is only the box to keep text
  in (so `clearArea` and `listGuides().clear` still work; `listGuides` also gives `areas`
  and `cutOffEachSide`). The numbers and how they were measured are in the comment at the
  top of guides.ts. They are a Reel AS IT PLAYS on one tall phone: Meta's published 35% at
  the bottom allows for an opened caption, and that the sides are cut assumes the Reels in
  the screenshots were 9:16 (they filled the screen with no bars). TikTok and Shorts are
  still plain edges from published or commonly measured numbers: give them `areas` only from
  screenshots, the same way. "All three at once" is unchanged (Shorts still asks for 35%).
- Searching the Media tab (shared/media-search.ts): every typed word must fit a file, as part of
  its name, of its folder's name or of its size, or as the start of a describing word (video,
  sound, picture, sequence, offline, unused, used). `store.mediaQuery` holds the text so it
  survives a tab switch; `searchMedia {text, show?}` returns the same list the tab shows.
- The captions as a file (shared/subtitles.ts): `subtitleCues` turns `captionCues` into plain
  cues ('shown' = as in the picture; 'reading' = the same words re-divided at 84 letters and
  broken into two lines of at most 42), clipped to a range and counted from its start;
  `subtitleFile` writes SRT (CRLF, comma), WebVTT or plain text. It does not look at
  `captions.on`. `exportCaptions {path, format?, lines?, range?}`; `exportTo` and `exportBatch`
  take `captionsFile`. Main only writes .srt / .vtt / .txt this way (`captions:write`).
- Version history (main/history.ts, components/Versions.tsx): a version is the project file's
  saved text, gzipped, in `userData/history/<sha1 of the file's path>/` with an `index.json`
  (never next to the project). Main keeps one by itself: on open if the content differs from the
  newest version (`noteOpened`), on a timer whenever the last written text differs and the
  newest version is five minutes old (`tick`), when another project takes the file's place or
  the editor quits (`noteClosed`), and before an outside change is taken over (`noteOutside`,
  called by ProjectWatcher with what the file held before). The window adds "kept" (asked for)
  and "before" (just before going back) from the project IN MEMORY, so unsaved work is covered.
  Identical content is never kept twice. Thinning (`toThin`): everything for two hours, one an
  hour for two days, one a day after; named versions stay; at most 150 automatic ones per file.
  Going back is `commit(version)`: one undo step. Commands: `listVersions`, `saveVersion
  {name?}`, `compareVersion {id}`, `restoreVersion {id}`, `renameVersion`, `deleteVersion`.
  versions-test speeds the timer up with `window.api.versionPace` (test copies only).
- Video styles (2026-12-08; `shared/video-styles.ts`, `withVideoStyle` in ops.ts,
  `components/VideoStyles.tsx`, `tests/videostyles-test.mjs`): the look of a whole video as one
  package, for beginners ("Styles…" in the top bar, `store.dialog === 'styles'`). A `VideoStyle`
  is plain data {name, what?, captions?, title?, motion?, transition?, color?} and adds NOTHING
  new to how a video is drawn: each part only sets what the editor already has. captions ->
  `project.captions.style` (`on` is kept); titles -> the `TitleLook` fields of every title on an
  unlocked track (font, colors, outline, shadow, box: never its words, size or place); motion ->
  `clip.anim` on titles of at most `motion.words` words (default 4); transitions -> the kind of
  every clip that already has `dissolve` on an unlocked video track (length kept; a plain cut is
  never given one); color -> ONE adjustment layer from 0 to the end of the video with
  `fromStyle: <style name>` and the name "Style color (...)", on the empty unlocked track right
  above the highest FOOTAGE (clips with no `kind`), or on a new track named "Style" inserted
  there, so titles above the footage are not colored. Clips with `fromStyle` are taken away
  before a new one is laid, so using another style replaces the layer; a style's color never has
  LUTs (`styleColor`). Keep it that way: a new part of a style must be something the owner can
  see and change afterwards as an ordinary setting, and one undo must take the whole style off.
  The owner's own styles belong to the EDITOR (`user/video-styles.json`, `readVideoStyles` /
  `writeVideoStyles`, IPC `videoStyles:get` / `videoStyles:set`, `store.videoStyles`), the
  ready-made ones are `BUILTIN_VIDEO_STYLES`. `styleEffect(project, style)` counts what a style
  would change before anything changes (the window shows it), `styleParts` says a style in
  words, `styleOfProject` makes a style from the open video (captions; the look most titles
  share; the first animated title; the first transition; the style layer's color, else the
  longest adjustment layer's, else the color most footage has). Commands: `listVideoStyles`
  (with `onThisVideo` and `inUse`), `applyVideoStyle {style, parts?}` (returns `text`: say it
  to the owner), `saveVideoStyle {name, what?, replace?}`, `deleteVideoStyle {style}`. These
  are NOT `listStyles` / `applyStyle` / `saveStyle`, which are single title and caption looks
  (user/styles.json). Not in a style on purpose: the music's level (the editor cannot tell music
  from a voice recording). The cards' pictures are a drawn stand-in scene in CSS, not a frame.
- Rules for every video, "notes that stick" (2026-12-08; `shared/rules.ts`, `tests/rules-test.mjs`):
  what the owner wants an AI to remember from one video to the next. A `Rule` is {id, text (one
  sentence, at most 300 letters), off?, from? ('note' | 'ai'; missing = typed in), added?}; at
  most 60. They belong to the EDITOR: `user/rules.json` (`readRules` / `writeRules` in
  main/styles.ts, IPC `rules:get` / `rules:set`, `store.rules`, loaded at startup by
  `loadRules`), NEVER to a project: a project file from someone else must not be able to tell an
  AI what to "always" do, so do not add rules to the .vedit format. IF YOU ARE AN AI WORKING IN
  THE EDITOR: `get_timeline` and `get_notes` hand you the rules; follow them unless a note or
  the owner says otherwise for this video. When the owner says "always", "never", "from now on"
  or "remember that", keep it with `addRule {text}` as one plain sentence in their words and
  tell them; do not make a rule of a wish that is only about this video, and do not add rules of
  your own accord. The ONE wording an AI reads is `rulesText(rules)` (only rules that are
  switched on; '' when there are none): the page's state carries it as `rules` (a string),
  tools/vedit-mcp.mjs prints that string in `timelineText` and puts it in front of the notes
  (`withRules`), the bridge's `/wait-notes` reply carries it, and `notePrompt(notes, rules)`
  (main/agent.ts) puts it into the prompt of the helper the editor starts itself. Change the
  wording in `rulesText` only. In the window: the list is `Rules` at the top of Notes.tsx (tick
  = on / off, click the words to change them, ×, a box to add one); a note has a `.chip.keep`
  button ("Remember"; "✓ A rule" once its words are a rule: `sameRule` compares without
  capitals and the last full stop); the note box in Viewer.tsx has the tick `.note-keep`
  ("Remember for every video": the note is saved first, then `addRule {from: 'note'}`; the
  tick gives the keyboard back to the text box so Enter still saves; it is off again for the
  next note); AiPanel shows one line when rules are on. Commands: `listRules` (also gives
  `text`, exactly what an AI is handed), `addRule {text}` (a rule that comes in as a command is
  marked as written by the AI; saying the same again keeps one copy and switches it on),
  `updateRule {id, text?, on?}`, `removeRule {id}`; `id` may be the rule's number in the list.
  The suite starts tools/vedit-mcp.mjs over stdio as a chat does (`startTools`): KEEP THAT. No
  other suite runs that file, and a backtick inside one of its long descriptions (they are
  template literals) once stopped it from starting for hours without any test failing. After
  editing that file run `node --check tools/vedit-mcp.mjs`. A suite that adds rules must take
  them away again: the AI panel then shows a line other suites do not expect.
- Typed numbers and dragging the selected clip (2026-12-08; `tests/numbers-test.mjs`): the owner
  could not click a number such as 100%, type 150% in its place, and then drag the selected
  footage in the picture.
  - `Slider` (Inspector.tsx, used by every panel) shows its number as `.val.can-type`; a click
    swaps it for `input.val-edit` (number selected; Enter, a press anywhere else or blur takes
    it, Esc leaves it; a `ref` makes sure it is taken once). Selecting the number and "a press
    elsewhere" are done in an effect (`focus()` + `select()`, and a `mousedown` listener on the
    document while the box is open), NOT through the box's own focus / blur events: those do not
    come while the editor's window is not the one in front, which is how the test copy runs
    beside the owner's work (the suite failed that way until this was changed). What is typed is in the unit the number SHOWS: the
    slider's value x `unit`, and `unit` defaults to 100 when `show` ends in "%", else 1. A
    slider whose number is a fraction x 100 WITHOUT a percent sign must pass `unit={100}`
    (Temperature, Tint, Blacks do, through `FINE[].unit`); one that is not a plain multiple
    passes `typed={{from, to}}` (the mixer's "Mid at" is a logarithmic slider typed in Hz).
    The typed value is held between `typeMin ?? min` and `typeMax ?? max`, so give those when
    the setting really allows more than the knob (Size 0.05..10, Left / right and Up / down
    -5..6), rounded to a tenth of the slider's step, and goes through the SAME `onLive` then
    `onDone` as a drag: one undo step, a keyframe when the setting is animated. A new slider
    gets all this for nothing; check its `show` against the rule above. The row carries
    `data-slider="<label>"` for tests. The row is a `<label>`: the click on the number is
    `preventDefault`-ed or it would go to the knob.
  - Viewer.tsx `moving`: the clip with the move box is `asked` (`store.moveClip`: a
    double-click on the picture, or "Move in picture") or else `ofSelection`, the topmost
    selected video / picture clip under the playhead on a track that is not hidden or locked;
    not while a mask is drawn or dragged (`maskEdit`, `maskDraw`) and not while a title or
    shape is selected (it has its own box). The box from the selection lets a click on a title
    lying over the clip through to the title (`textAt`); an asked-for box keeps every click
    inside it, as before. A drag starts after three screen pixels, so a click that wobbles is
    not a move. Esc clears the selection (with `moveClip` set: that too, in the same press), which takes the
    box away: one Esc, no box (motion-test checks it).
- The timeline for another editor (2026-12-08; `shared/timeline-xml.ts`, `tests/xml-test.mjs`): the owner
  wants people to be able to take an edit on to Premiere or Resolve . `timelineXml(project, {channels})` writes
  the OPEN sequence as "Final Cut Pro 7 XML" (xmeml 4), the one format both import, and returns
  `report` with `kept` and `left` in words. EVERYTHING THAT DOES NOT GO ALONG IS NAMED in
  `left`, counted: when a feature is added to the editor, either write it into the file or add
  its sentence there. `exportTimeline {path}` (actions.ts) asks main for each used file's sound
  channels, writes through `timeline:write` (only `.xml`), refuses a path that is one of the
  project's files. The Export window's third way, "For another editor" (`ExportTimeline.tsx`),
  shows the same `kept` / `left` before saving, and is not remembered as the export mode.
  The layout copies what PREMIERE writes, checked against real Premiere exports (the facts and
  where they came from are in the comment at the top of the file). The ones that are easy to get
  wrong: a clip's rate, duration, in and out are frames of the SEQUENCE's rate even for a file of
  another rate; with a speed they count the clip as it plays (file time / speed) and the Time
  Remap filter carries four `graphdict` keyframes (start of file, in, out, end of file: when ->
  when x speed), which is where Premiere reads the speed; next to a transition the clip's edge
  is -1 and its in / out reach over the transition; a keyframe's `when` is on the in / out axis;
  a link's `clipindex` counts transitionitems; a two-channel file is a pair of tracks
  (`currentExplodedTrackIndex` 0 and 1, `premiereChannelType="stereo"`, `sourcetrack` 1 and 2)
  and a one-channel file sits on the first of a pair or on a single track; a still is
  `duration 1080000, in 90000` with no file duration; Basic Motion's scale is a percent of the
  file's own pixels (ours x `sizeFacts().fit`) and its center is (x - 0.5) x frame width / FILE
  width, from the middle (Premiere's reading; Resolve needs "Center crop with no resizing" for
  the sizes to hold). Eased keyframes get three in-between keyframes a segment, because the
  other program joins keyframes with straight lines. CHECKED IN PREMIERE PRO 2026 BY HAND
  (2026-12-11: the suite's `cut.xml` was imported there and exported again as Premiere's own
  XML): every clip with its in and out, the dissolve and its two crossfades, the 200% speed,
  the half-size, half see-through picture, the +6 dB level and both markers came back the
  same, and each pair of tracks became one stereo track. ONE FAULT FOUND AND FIXED: a file with
  "&" in its name was not found, because the "&" was written as %26; Premiere writes it plainly
  (`pathUrl`, and xml-test holds it; the same timeline with the address written the new way
  was then imported into a NEW Premiere project and every file was found). Not tried there: keyframes, a 29.97 sequence, a sequence
  inside another, a file on a network share, other unusual characters in a name. NOT CHECKED IN
  RESOLVE. The test's files and Premiere's export are kept in `private/premiere-test`. If
  Premiere is on the PC you work on: ask before starting it. CapCut has no import for this: its drafts are an
  undocumented `draft_content.json`, encrypted in newer versions, so nothing is written for it.
  Not built: crop, mirror, titles as Premiere text, reverse, a ramp as real variable speed,
  reading such a file back in.
- Video files with see-through parts (2026-12-08; `tests/alpha-test.mjs`): a WebM (VP9 or VP8)
  can carry a see-through channel; caption and title tools write such files, and the owner laid one over a whole film. The BROWSER shows it see-through, so the preview was
  right. ffmpeg's own VP8 / VP9 decoders DROP that channel and hand over a solid picture on
  black: the export came out black under the overlay for its whole length, with the sound
  complete. Only libvpx's decoders
  keep it. So: `mediaWeight` (main/proxy.ts) reads the tag `alpha_mode=1` on the picture stream
  and returns `seeThrough` = the decoder to use (`libvpx-vp9` / `libvpx`); `runExport` collects
  those into `opts.alpha` (media id -> decoder) and `buildExportArgs` puts `-c:v <decoder>`
  before that clip's `-i` (both the plain and the stabilized read) and counts the clip as
  `holes`, so sharpen / blur and LUTs keep the see-through parts as they do for a PNG. A
  sequence inside another is rendered through `runExport` too, so it gets the same. Such a file
  is NEVER HEAVY and never gets a lighter copy (a copy is solid H.264: the preview would then
  be black under it): `mediaWeight` says not heavy, `ensureProxy` refuses (also a copy made
  earlier), `setProxies` leaves it out and says why. Anything new that reads a video's PICTURE
  with ffmpeg and lays it over something must go through the same decoder choice. Other
  see-through formats (ProRes 4444, PNG in a .mov) are read right by ffmpeg, but the browser
  cannot play them, so they are not a case today. To tell from a bad file which it was: the
  overlay's drawing is there and everything under it is exactly black.
- Heavy footage and lighter copies, "proxies" (main/proxy.ts, renderer/proxy.ts,
  components/ProxyBanner.tsx): `mediaWeight(file)` (ffprobe, cached) says whether a video file is
  heavy and why: larger than Full HD, a hard codec (HEVC, AV1, ProRes ...) at Full HD or more,
  more than 8 bits, 50 fps or more at Full HD or more, or 60 Mbps and up. The owner is OFFERED
  lighter copies in words (the banner); `media.proxy = true` marks a file that uses one, and
  `project.proxyOffer = 'no'` remembers "do not ask". A copy is H.264 8-bit, 720 on the short
  side (never larger than the original), a key picture every 12 frames, no B-frames, made with
  `-fps_mode passthrough` so it has exactly the original's pictures at the original's moments
  (proxy-test reads a moving bar to check the frame, original against copy). Copies live in
  `userData/cache/proxies` (20 GB, oldest first, never one handed out this session), not next to
  the footage. ONLY THE PREVIEW uses them: `engine.element` picks the copy for a picture clip
  when `store.useProxies` is on and the copy is ready; the export, the thumbnails, loudness and
  transcription read `media.path` as before. Do not make the export read a copy. The source
  monitor shows a copy too, chosen when the file is opened there. Frames handed to the AI come
  from whatever the preview shows: `useProxies {on: false}` for the originals. Commands:
  `proxyStatus`, `setProxies {media?, on?}`, `useProxies`.
- Noise reduction (main/clean.ts, renderer/clean.ts): `clip.denoise` = `light` | `medium` |
  `strong` on a sound clip. Main makes a cleaned COPY of the file's sound (48 kHz WAV, the
  recording's own channels, sample 0 = time 0 of the file) in `userData/cache/clean`, one per
  file and strength, never next to the footage. How: `quietSpot` finds the quietest 0.36 s that
  is not digital silence; that stretch is played to ffmpeg's `afftdn` first while it samples the
  noise (`asendcmd ... sn start / sn stop`), then the whole file follows and the lead-in is cut
  off. `afftdn` returns everything 1200 samples late and keeps the last 1200, so that much
  silence is padded on before it and cut from the start after it (`DELAY`); noise-test checks
  the timing against the recording. (afftdn's own "track noise" barely did anything in tests,
  and a fixed noise floor only suits white noise: the sampled profile is what works.)
  The preview plays the copy (`engine.element` -> `cleanedCopy`), and the export READS THE SAME
  COPY as that clip's input (`cleanFiles` in `runExport` and `measureMix`), so they cannot
  differ; an export waits for a copy that is not made yet. A copy that will not play any more
  (cache cleared) is forgotten on the player's error and made again; its address gets a new
  `&v=` number because the player remembers a failed address. Copies handed out in this session
  are never pruned (the cache is kept under 6 GB, oldest first). `setDenoise {ids?, level}`,
  `noiseStatus`. Tests use file names of their own per run so the cleaning really runs, and must
  not empty the cache under an open editor.
- Left and right of a sound clip (shared/audio.ts): `clip.channels` = `left` | `right` | `mix`
  (missing = as recorded) says which side of the recording plays from both speakers.
  `channelMatrix` gives the four gains; the preview wires them between the clip's player and its
  gain (`Sound.wire` in engine.ts), the export puts `channelPan` right after the clip's
  `aformat`, and `measureFile` takes it too, so loudness is measured as the clip plays.
  `measureFile` also returns `sides` (the level of each side of the recording itself) and
  `oneSided` turns that into the hint in the Sound tab. `setChannels {ids?, channels}`.
- A one-channel (mono) file: ffmpeg's `aformat ... stereo` plays it from both speakers at -3 dB
  each (which keeps its loudness), so the preview multiplies such a clip by `MONO_GAIN`. The
  engine asks main once per file how many channels it has (`audio:channels`, ffprobe).
- Scrubbing and the sound players (engine.ts `sync`): while the playhead is dragged, a SOUND
  player is not sent along. It is put in place once the playhead has rested for a moment
  (`resting`, 180 ms) and Play starts it from there. Sending it to every spot was measured on
  the owner's own project (3K HEVC on a network drive): the sound players read the big original
  files, their requests got in the way of the picture's, and the timeline showed under 3 fresh
  pictures a second even with lighter copies; without that it shows over 30. proxy-test checks
  that the sound player stays put during a drag and is in place afterwards. If scrubbing is slow
  again, measure before guessing: count the different pictures the picture player has ready per
  second while seeking on every screen refresh, and compare with a bare <video> on the same file.
- Keyboard and controls (App.tsx): the shortcuts are ignored while an INPUT / SELECT / TEXTAREA
  has the focus. A slider, tick box or list would keep that focus after a click and leave Ctrl+Z
  and Space dead, so a document-wide `change` listener blurs those three kinds once they were
  set. Text boxes keep the focus (and stop key events themselves).
- An export never writes onto a file the project uses (`runExport` refuses): the original footage
  must not be overwritten. Tests must not export to the path of one of their own source files.
- The mixer can tell whether a compressor works: the worklet posts the lowest gain it applied
  about 45 times a second, `TrackChain.squeeze()` keeps it, `engine.trackLevels().squeeze` and
  `getMixer().tracks[].squeeze` give it in dB. `eqPresetOf` / `compPresetOf` name the preset a
  track's settings are (null = the owner's own).
- Templates (shared/templates.ts, ops.ts `templateOf` / `withTemplate`): a group of clips saved
  for reuse. They belong to the EDITOR, not to a project: `user/templates.json` (the test copy
  keeps its own in its data folder; main/styles.ts `readTemplates` / `writeTemplates`), loaded
  into `store.templates` at startup. A template is plain data: the clips timed from 0, the media
  items they use, and for each track it came from its kind and its row among the template's
  tracks (row 0 = the lowest). `withTemplate` gives the clips new ids and new link ids, reuses
  media already in the project (same id or same path), puts start and end each on a frame of the
  project it lands in, and places the rows on the lowest run of tracks where every clip's stretch
  is free and unlocked (from `above` upwards when given), adding tracks when needed: it never
  covers or moves a clip. A dissolve is kept only when the clip before it is in the template too.
  Sequence stand-ins are refused. Commands: `saveTemplate {ids?, name?}`, `insertTemplate
  {template, time?, track?, texts?}` (texts: new words for its titles, by start time),
  `renameTemplate`, `deleteTemplate`, `listTemplates`. Putting one in does not switch the side
  tab (the owner may be adding several from Media). templates-test covers it, including a
  project of another size and frame rate and a reload of the window.
- Speed ramps (shared/project.ts): a clip's speed can have keyframes (`clip.keys.speed`, clip
  time -> speed). `speedPieces(c)` turns them into straight stretches (an eased move is cut into
  eight); everything else is built on that: `sourceOffset(c, local)` (seconds of the file gone by
  at a clip time), its inverse `localAtOffset(c, s)`, `speedAt`, and `localAtOffsetExpr` (the
  inverse written out for ffmpeg). `sourceAt` uses them, so the preview, trims, splits, captions
  and ducking all follow a ramp without knowing about it. NEVER write `c.in + dt * clipSpeed(c)`
  or divide by `clipSpeed` to go between timeline and file: use those functions (`clipSpeed` is
  only the plain, even setting). The clip's length on the timeline does not change with a ramp.
  `withKeys` gives a clip's own (linked) sound the same speed keyframes, whatever route the
  change came by. Export, picture: each frame of the file is timed by its real place in the file
  (`T + seekAt - c.in`, not "the first frame is the cut point"), put through
  `localAtOffsetExpr`, then `fps=…:round=up,trim=start=0` (the trim drops a frame that began
  before the clip's first moment and would otherwise push every later frame one late). Export,
  sound: cut into stretches of at most a fifth of a second where the speed changes (`rampCuts`),
  each at its own even `atempo` and padded / cut to its exact length, then joined. ramp-test
  reads a moving bar to check which moment of the file shows, against the maths and between
  preview and export, frame by frame. `setSpeedRamp {ids?, points: [{time, speed}], ease?,
  replace?}`; `clearKeyframes {prop: "speed"}`; `setSpeed` (even) replaces a ramp.
- Moving keyframes (ops.ts): `withKeyMoved` (one property's keyframe to another time / value),
  `withKeyTimeMoved` (every keyframe a clip has at one moment, together: what dragging a diamond
  on the timeline does, `onKeyDotDown` in Timeline.tsx), `withKeysAt` (ease or delete all of a
  moment). `moveKeyframe {id?, prop?, from, to, value?}`. The Curves panel (`CurveEditor.tsx`,
  `store.curves`, the Curves button in the timeline tools) draws each animated property of the
  selected clip with `valueAt`, each across its own range of values (held still during a drag, or
  the graph would rescale under the mouse). Keyframes land on whole timeline frames and a point
  is kept between its neighbours. Eases are a fixed set (`EASES`; in3 / out3 / inout3 were added
  here): a new one needs a case in `easeAt` AND the same curve as an ffmpeg expression in
  `exprFor`, or the export will not follow the preview. Free bezier handles are not built for
  that reason.
- Masks that move (`maskAt` in shared/keys.ts): the mask's place, size, turn and soft edge are
  ordinary keyframe properties (`maskX`, `maskY`, `maskW`, `maskH`, `maskTurn`, `maskSoft` in
  `clip.keys`), so trims, splits, speed changes, the diamonds on the timeline, `setKeyframe` and
  `animate` all work on them unchanged. `maskAt(c, t)` gives the mask at a moment (a drawn shape
  moves and scales as a whole); the preview and the export both go through it. Use it everywhere
  a mask is drawn or outlined, never `c.mask` directly. `withMaskAt` (ops.ts) writes a change at
  a moment: a keyframe for a setting that is animated, a plain change otherwise. Export: a mask
  with keyframes is handed over as a run of pictures, one per frame on which it changes
  (`maskImagesFor`, made with the smaller `maskRaster(…, true)` both sides use), and multiplied
  in after the clip is on its own frame clock (`lay(head, end)` in export.ts: head, then `mid`,
  then the mask, then end), numbered from the clip's frame `k1`. `setMaskOverTime {ids?, poses:
  [{time, x, y, w?, h?, rotation?, feather?}], replace?}` sets several moments at once.
- Three timing rules learned here (maskmove-test checks the first two, frame by frame; maskstart-test the third):
  1. A stopped player is sent to `target + 0.0005`, never exactly `target`: a time exactly on the
     line between two frames is read by the browser as the EARLIER frame on about every third
     frame, so the preview showed the frame before the playhead's.
  2. Every `file` line of a picture list for ffmpeg (animated titles, captions, moving masks) is
     followed by `option framerate <fps>`. Without it ffmpeg reads pictures at 25 a second and
     rounds each start time to a 25th, which put a picture one frame early or late on every
     sixth frame at 30 fps.
  3. (2026-12-18, found in a finished film; `tests/maskstart-test.mjs`.) EVERY STREAM THAT MEETS
     A CLIP'S PICTURE BEFORE IT IS PLACED MUST BE ON THE EXPORT'S OWN CLOCK. A clip's frames are
     numbered on the clip's clock (`setpts=N+k1`, counted in 1/fps) and moved to their place in
     the export by a whole number of frames (`setpts=PTS+<f0 - k1>`, in every way of placing a
     clip). A mask that stands still came in as one PNG read by itself, which counts 25 a
     second; ffmpeg's `blend` gives its result a clock fine enough for both inputs (24ths and
     25ths: 600ths), so the move was made in 600ths. A masked clip that did not start where the
     export starts showed for a few frames or not at all, and a masked video showed the wrong
     frames: only in the export, never at 25 fps, and not when the export began at the clip
     (which is why the suites, whose masked clips all sat at the start, never saw it).
     `maskMul` now puts the mask through `fps=<fps>` first. `overlay` keeps its first input's
     clock, `blend` (and anything else built on ffmpeg's frame sync without saying otherwise)
     does not: a new filter with two inputs in a clip's chain needs both on 1/fps, and a check
     in maskstart-test with the clip starting part-way into the export. A new suite that
     compares export and preview should not put its only clip at time 0.
- The markers' row (Timeline.tsx `tl-markrow`, `MARK_H`): markers are drawn and handled in a row
  of their own above the ruler, shown only when the sequence has a marker (the sticky rows under
  it start at `markH`). The owner asked for this because a section's bar on the ruler caught the
  clicks meant for the playhead. In the ruler and the lanes a marker is only a line or a tint
  with `pointer-events: none`. Keep it that way: nothing in the ruler may take the mouse except
  the In / Out handles and the note pins.
- The pen (Viewer.tsx, `store.maskPen` with `maskDraw`): one stroke with the button held is
  traced, thinned with `simplifyPath` (shared/mask.ts) until it has at most `MAX_MASK_POINTS`
  corners, and stored as an ordinary drawn mask with `smooth: true`.
- Markers (`project.markers`): {id, time, name?, color?, end?, note?}. With `end` the marker
  covers a section (a bar on the ruler, a tint over the lanes); `note` is free text shown only in
  the marker's window (the owner asked for notes that stay out of sight until the marker is
  opened). Both ends move with ripples and cuts (ops.ts) and both are snap points.
  `addMarker {time?, end? | duration?, name?, color?, note?}`, `updateMarker {id, name?, color?,
  time?, end? (null = a point again), note?}`, `removeMarker`, `listMarkers` (gives end and note).
  In Timeline.tsx `onMarkerDown(e, m, part)` handles the point (Alt = stretch), the bar and the end.
- Drawn masks: `mask.shape === 'path'` with `points` (corners as fractions of the picture) and
  `smooth`. `cleanMask` keeps x / y / w / h as the box around the corners, so switching shapes
  starts from the same place. `drawMask` draws it into the same one mask picture, so preview and
  export need nothing extra. Viewer: `store.maskDraw` = the clip being drawn on (clicks place
  corners, Enter / first corner finishes); with `maskEdit` on, a dot is a corner.
  `setMask {points: [[x, y], ...], smooth?}`.
- From the first real edit (2026-12-02; `tests/trial-test.mjs` covers all of this):
  - "Show in Media": `showInMedia {id? | media?}` sets `store.mediaReveal = {id, tick}` and
    `sideTab: 'media'`; `Bin.tsx` reacts to it (selects the file, opens its folder, clears a
    search that hides it, scrolls to `[data-media="<id>"]`, class `reveal` for 2.2 s). `tick`
    is there so asking for the same file twice works. The clip menu's item calls the action.
  - How big a file really is: `sizeFacts(W, H, srcW, srcH, scale)` in `shared/motion.ts` gives
    `fit` (pixel size at scale 1), `real` (the scale for one file pixel per frame pixel) and
    `shown`. Scale 1 STAYS "fits the frame" (projects and keyframes depend on it); the Clip tab
    only says more: the `.size-facts` line, a tick on the Size slider (`Slider mark`), the
    "Real size" button (`setTransform {fit: 'real'}`), and `getClipSize {id}` for an AI.
  - Program monitor zoom: `shared/view.ts` (`View {zoom, x, y}`, zoom 1 = one frame pixel per
    SCREEN pixel, x / y = the frame point in the middle of the panel; `viewBox`, `zoomAt`,
    `panBy`, `tidyView`). `store.programView` is null for Fit. `Viewer.tsx` then places the
    canvas absolutely (its backing store stays the sequence size) and every overlay uses
    `vbox` (the zoomed box, or the fitted one), so titles, masks and the move box drag right at
    any zoom. Ctrl + wheel zooms at the mouse, the wheel pans once zoomed, the middle button
    drags; note mode sets it back to Fit. It is a view aid ONLY: nothing in engine.ts, the
    export or `/frame` reads it. `setProgramView {zoom: 'fit' | n, x?, y?}`; the state from
    `/state` has `programView`, `sideTab` and `mediaQuery`. Not done: the source monitor
    (`SourceMonitor.tsx`), and Space + drag to pan.
- From the owner's edit on the laptop (2026-12-03; `tests/laptop-test.mjs` covers all of this):
  - Timeline zoom (`src/renderer/src/zoom.ts`): `store.zoom` is pixels per second, 0.5 to 2000.
    `zoomTo(z)` is the one way to change it without a mouse position: it keeps the playhead
    where it is on screen when it is in view, else the middle of the view. `zoomIn` / `zoomOut`
    (a step of 1.25) and `fitZoom` (which also goes back to the start) are what the = / - / \
    keys (`RUN` in App.tsx) AND the −, slider, +, Fit at the right of the timeline's tools
    (`.tl-zoom` in Timeline.tsx) call: never give the buttons behaviour the keys do not have.
    The slider runs in ratios (`sliderOf`, `zoomOfSlider`), and blurs itself on pointer-up (a
    press on the knob that moves nothing sends no `change`, so the document-wide blur misses
    it). Ctrl + wheel (`onWheel`) keeps the moment under the mouse and zooms by
    `exp(-deltaY / 100)`, capped at 1.2 an event: a mouse notch is the old step of 1.2, a
    trackpad's small moves (two fingers with Ctrl, or a pinch, which Chromium sends as Ctrl +
    wheel) zoom by their own size. The owner tried a real pinch on a laptop's trackpad (2026-12-05)
    and found it very smooth, so leave these numbers alone. `/state`
    gives `timelineZoom`.
  - Double-click to import (`Bin.tsx`, the list's `onDoubleClick`): on an empty part of the
    Media list (the list itself, the "Drop video ..." text, the empty part of a folder) it does
    what Import… does; inside a folder (`data-bin`) the files go into that folder. A file, a
    folder's name and a template keep their own double-click. In a TEST copy `media:import`
    never opens the real window: `window.api.testImport(paths)` says what the next one
    "chooses" and returns how often it was asked for.
  - The CC switch (Timeline.tsx `tl-corner cap`): the captions' row is drawn whenever there
    ARE captions (`captionCues(project)`), shown or hidden; its left label is a button that
    calls `setCaptions({ on })` (one undo step), the same switch as "Show captions" in the
    Captions tab. Hidden: the label is grey and says "CC off", the blocks are dimmed and can
    still be retimed. Keep the row there while captions are hidden, or there is nothing to
    click to bring them back.
  - Save says that it saved (`SaveButton` in App.tsx): `saveProjectFile` (the one way a save
    that was ASKED for goes: the button, Ctrl+S, Save As, `saveTo`) raises `store.saveShown`,
    and the button reads "Saved ✓" in green for 1.8 s. Live sync's own saves (store.ts) only
    set `store.savedAt` (shown in the button's hint), or the button would flash after every
    edit. `open` and `newProject` put `savedAt` back to 0.
- From the owner's edit on 0.1.2 (2026-12-05; `tests/playhead-test.mjs` covers all of this):
  - Shift and the playhead (Timeline.tsx `onRulerDown`): with Shift held, a click or a drag on
    the ruler puts the playhead on the nearest of `playheadStops` (every clip's start and end
    from `editPoints`, 0, both ends of every marker, In and Out) within `PLAYHEAD_SNAP_PX` (12)
    SCREEN pixels, and the white snap line shows there. Shift is read on EVERY mouse move, so it
    can be pressed or let go in the middle of a drag. Without Shift nothing changed: the playhead
    goes exactly where the mouse is. It only seeks, so it makes no undo step. The In / Out
    handles in the ruler take a press that lands ON them (that drags the handle); the drag's
    moves are listened to on the window, so a drag that started elsewhere snaps to In / Out too.
  - In and Out around clips (`markSelection {ids?}` in actions.ts, command `markSelection`, key
    `/` as in Premiere, the item "In and Out around this clip" in `clipMenu`): In = the earliest
    start, Out = the latest end of the given clips, else of the selection, else of ONE clip under
    the playhead (on the target video track, else the target audio track, else the topmost
    picture). It goes through `setRange`, so it is one undo step; with no clip to take it changes
    nothing and says in the status line what to do. The owner asked for this key.
  - A test that drags sends each move twice (`dragTo` in playhead-test): the test copy is a real
    window, and a move of the real mouse over it arrives as a `mousemove` of its own in between.
- Right-click menus (`src/renderer/src/menu.ts`, `components/ContextMenu.tsx`): a menu is a plain
  list of entries ({label, run, hint, disabled, danger, checked, why} | 'sep' | {title}) put in
  `store.contextMenu` by `openMenu(event, entries)`; the component at the App root draws it, keeps
  it inside the window and closes it. Every item calls a command that already exists (never new
  behaviour that only a menu has) and shows that command's key through `hintFor`. `clipMenu` and
  `laneMenu` build the two big ones; track names, markers, Media items and sequence tabs build
  theirs inline where they are drawn. A clip that is right-clicked is selected first unless it
  already is. Left-button handlers on the timeline ignore the right button. To add a menu:
  `onContextMenu={(e) => openMenu(e, [...])}`. `sequenceFromClips {ids?, name?}` (ops
  `withSequenceFromClips`) moves clips into a new sequence and leaves it in their place as one
  clip, on a track where that stretch is free.
- Sequences (`src/shared/sequences.ts`): the OPEN sequence is the project's own top level
  (`settings`, `tracks`, `clips`, `markers`, `inPoint` / `outPoint`, `notes`, `captions`), so every
  command works on it as before; the others wait in `project.sequences`, and `project.sequence`
  {id, name, at} names the open one (`at` = its place in the row of tabs). `withOpenSequence`
  swaps. Media, folders and transcripts are shared. With two or more sequences each has a
  stand-in in `project.media` (`sequenceId` set, path `sequence://<id>`; `withSequenceMedia` keeps
  them in step and is run on open, on every switch and on new / delete): placing that item is how
  a sequence goes inside another, as an ordinary video + linked audio clip. A stand-in is NOT a
  file: anything that reads `m.path` must skip items with `sequenceId` (offline check, saved
  paths, thumbnails, transcribing, measuring, packaging already do). Preview: `engine.nestOf`
  gives the project as it is with that sequence open; `paint` draws it on a canvas that becomes
  the clip's picture, and `sync` runs its players (keys prefixed `<outer clip id>/`; the picture
  clip runs the inner pictures, the sound clip the inner sounds with its volume and fades). Up to
  `MAX_NEST` deep; sheets and effect canvases are per depth. Export: `renderNests` (actions.ts)
  makes each used sequence into a temporary video file first, deepest first, and points the
  stand-in at it, so the exporter only ever sees ordinary clips; every export route must go
  through it. `nestProblem` refuses cycles; `withoutSequence` refuses one that is in use.
  CLOSING A TAB IS NOT DELETING (2026-12-15; `withSequenceClosed`, `closeSequence`, the end of
  `tests/sequences-test.mjs`): the × on a tab used to delete the sequence, and the owner, who
  only wanted a shorter row, lost a cut that way. A sequence in `project.sequences` may now have
  `closed: true`: it has no tab (`shownSequences`), and NOTHING ELSE about it changes: it is in
  `allSequences`, has its stand-in in Media (marked "tab closed"), plays inside the sequences
  that use it, exports, is packaged. The open sequence is never closed (`withOpenSequence`
  builds the top level without the field, so opening one is what brings its tab back, at its
  old place); closing the open one opens the nearest sequence that still has a tab, and the
  last tab is refused in words. One undo step, like opening. Ways back: a double-click in
  Media, the row's "N closed ▾" button (`.seq-away`), `openSequence`. DELETING is only in the
  right-click menus (tab and Media: "Delete this sequence…") and asks first with `confirm`;
  the `deleteSequence` command itself does not ask. `listSequences` gives `tab`. Anything new
  that walks sequences uses `allSequences`; only something that draws the ROW uses
  `shownSequences`.
  HOW MANY AND HOW DEEP (2026-12-09; `tests/manyseq-test.mjs`): any number side by side (players
  exist only for clips near the playhead, and a sequence used several times is rendered once per
  export); `MAX_NEST` = 4 levels inside the outermost sequence, and that is now ONE rule for
  placing, preview and export. `nestProblem` counts `levelsAbove(open) + 1 + levelsInside(inner)`
  (from the OUTERMOST sequence the open one is used in, because that one must still play and
  export) and refuses a fifth level in words; `nestTrouble(project)` asks the same of a finished
  project and guards the two ways round `place`: paste (`pasteClipboard`) and `sequenceFromClips`.
  `renderNests` throws at `depth >= MAX_NEST` (it used to allow one level MORE than the preview
  draws: a fifth level exported but showed nothing in the monitor). Anything new that can put a
  stand-in clip on a timeline must ask one of the two. `renderNests` counts in the status line
  ("3 of 24") and ends with "... are ready", so the line never stays on "Preparing".
  `tests/run.mjs` now keeps everything each suite printed in `%TEMP%/vedit-tests/logs/<suite>.log`.
  SEE-THROUGH: a sequence inside another has no background. Preview: `paint` clears the
  canvas instead of filling it black when depth > 0, and the canvas's own see-through channel
  does the rest (the browser's rules: a blend mode over nothing shows the clip as it is, "Add"
  adds how solid the two are, an adjustment layer is a copy laid over the picture and keeps its
  see-through parts). Export: `renderNests` asks for `output.seeThrough`; `buildExportArgs`
  then starts from `color=black@0` in yuva420p (the overlay filter keeps a main picture's
  see-through channel right), gives blend modes the browser's rule (`see` branches: the mixed
  colours as far as what is under is solid, via an alpha-merged overlay; "Add" in weighted
  colours, replacing the stretch after `lutyuv=a=0`), keeps the channel through an adjustment
  layer's sharpen / blur / LUT (gbrap), and at the end writes TWO video streams: the colours
  laid on black (= weighted by how solid they are, which is what compression and resizing
  want) and how solid each point is (`alphaextract`). The stand-in gets `matte: true`. The
  outer export (`packed` in export.ts) puts them together (`[n:v:0]` + `[n:v:1]` ->
  `alphamerge`), keeps the colours weighted through crop and scale, and makes them plain
  (`unpremultiply`) just before the colour controls; sharpen / blur / LUT get plain colours
  and weight them again. A packed clip that is turned, mirrored or animated takes the
  "square" route with weighted colours from the sizing to after `rotate` (`weighted`), or a
  dark line grows along the edges of its solid parts. A fully solid sequence comes out as
  before. `holes` (a packed clip or any picture file): sharpen / blur and LUTs keep the
  see-through parts (`fxFfmpeg(..., holes)`, `lutOf(..., holes)`); before, a PNG with a LUT or
  blur lost them in the export. seethrough-test checks all of it point by point (a white
  square on white must stay white: that is the dark-line test). After changing main-process
  code, a test copy left open with --keep still runs the OLD code: close it first.
  Anything that asks "is this media used?" must look at ALL sequences (`allSequences`).
  `listSequences`, `newSequence {name?, copy?, width?, height?, fps?}`, `openSequence`,
  `renameSequence`, `deleteSequence`, `nestSequence {sequence, time?, track?, audioTrack?}`.
- Blend modes (`src/shared/blend.ts`): `clip.blend` (missing = normal), for video, pictures, titles
  and shapes. Preview: the clip is drawn on a sheet of its own and the sheet is laid with the
  browser's blend operation. Export: the clip becomes a frame-sized sheet, the stretch of the
  picture it covers is cut out (`trim`), mixed in planar RGB with ffmpeg's `blend` (what is under
  = FIRST input; soft light is a `lut2` table written from the browser's formula), given the
  sheet's alpha (`alphamerge`) and overlaid. "add" follows the browser instead (under + clip *
  alpha): its sheet is laid on black and added. A clip in a wipe / push / circle / zoom chain is
  laid normally on both sides. `setBlend {ids?, mode}`, `listBlendModes`.
- Masks (`src/shared/mask.ts`, `src/renderer/src/mask.ts`): `clip.mask` {shape rect | ellipse, x,
  y, w, h, rotation, round, feather, invert}, in fractions of the clip's own picture (the used,
  cropped part of its file; the frame for titles, shapes and adjustment layers). The mask is drawn
  ONCE as a picture (`drawMask`, at `maskRaster` size) and that picture is used by both sides: the
  preview cuts the clip to it (`masked`, destination-in) before placing it; the export gets it as
  a PNG (it rides in `textImages` under the key `mask:<clip id>`), sizes it to the clip
  (`scale2ref`) and multiplies the clip's alpha by it (`maskMul` in export.ts: `blend` with
  `c3_mode=multiply`), after blur and colour and before sizing, turning and placing. On an
  adjustment layer it limits the change to that part of the frame. The viewer outlines the mask
  of the selected clip (`maskOutline`); `store.maskEdit` makes it draggable. `setMask {ids?,
  shape?, x?, y?, w?, h?, rotation?, round?, feather?, invert?, off?}`. Not built: keyframed
  masks (would need a run of mask pictures, as animated titles have), free-drawn shapes, several
  masks per clip. New work here must pass layers-test (preview against export).
- Everyday basics: `copyOf` / `pasteClips` / `duplicateClips` in ops.ts (the clipboard is a
  module variable in actions.ts and carries the media items, so a paste into another project
  works); `clip.off` (use `isOn(c)`: the engine, the export, captions and ducking all skip a clip
  that is off, and `clipBlends` ignores it); `clip.name`; `addTrack` / `removeTrack`;
  `store.snap` (the white snap line in Timeline.tsx shows only when an edge of the dragged clips
  really sits on the snap point after the edit, so it never claims a snap that did not happen). Turning: `transform.rotation` (degrees clockwise), `flipH`, `flipV`, and
  `text.rotation`, all around the picture's own centre; `rotation` is a keyframe for pictures,
  titles and shapes. In the export a turned picture is laid on a see-through square, turned
  there, then put on the frame (see `turned` in export.ts), so it works with keyframed size and
  place; preview and export must stay at the same match as an untouched clip (basics-test).
- Export presets are data (`src/shared/export-presets.ts`): format, size, how another shape is
  fitted (`fit` / `fill` / `blur`), frame rate, quality, loudness. `resolveExport(preset,
  sequence)` gives the real output; the exporter applies it LAST, on the finished picture (after
  titles and captions), so nothing else in the export changes with the size. Sound-only formats
  build the mix alone (`buildSoundArgs`). The user's own presets are in `user/export-presets.json`.
  `exportTo {path, preset, ...overrides}`, `listExportPresets`, `saveExportPreset`,
  `deleteExportPreset`. `exportBatch {folder, presets, name?, replace?, range?}` makes one file
  per preset (`planExportBatch` works out the names first: `<name> - <preset tag>.<ext>`, a taken
  name gets a number unless `replace`); titles and captions are drawn once and reused, a failed
  file does not stop the rest, and Stop skips what is left. A new kind of output is a new entry in `EXPORT_PRESETS` or `FORMATS`, not
  a special case in the dialog.
- Keyboard shortcuts are data (`src/renderer/src/keymap.ts`): each is a command with an id, a
  label and its default keys. What a command does is the `RUN` table in App.tsx. The user's
  changes (`store.keys`, only what differs from the defaults) are saved in `user/keys.json` by
  the main process, like the saved styles. To add a shortcut: add a command to `COMMANDS`, add
  its function to `RUN`, and never read `e.key` for it anywhere else. Buttons that mention a key
  in their hint should use `hintFor(id, keys)` so they show the user's key. `listShortcuts`,
  `setShortcut` and `resetShortcuts` are the commands; change the owner's keys only when asked.
- The right-hand column has three faces (`store.rightTab`): AI (`AiPanel`), Sound (`SoundPanel`)
  and Help (`HelpPanel`: the shortcuts, read from keymap.ts, and where the owner changes them;
  its mouse tricks are a fixed list in that file, so update it when a mouse modifier changes).
  The owner asked for the sound settings there, not in the Clip tab, to keep the Clip tab for
  picture, transitions and graphics. Put new sound controls in `SoundPanel`.
- Sound (`src/shared/audio.ts`): a clip's volume is a plain gain (`clip.volume`, 1 = as recorded,
  max 4 = +12 dB); the UI and `setVolume {db}` speak decibels. Volume over time is ordinary
  keyframes (`clip.keys.volume`); the yellow line on timeline clips (`VolumeLine.tsx`) edits those
  same values. Ducking never stores anything hidden: `duck` works out where talking is
  (`speechRanges`: transcript words when there are any, else the other clips' extents), WRITES
  volume keyframes (`duckKeys`) and keeps the settings in `clip.duck` so the Clip tab can redo it;
  it does not follow later edits by itself (run `duck` again). Loudness is measured by ffmpeg's
  ebur128 in `src/main/loudness.ts`: `measureFile` (a piece of a file, cached) and `measureMix`
  (the whole mix, built by `addAudioMix` in export.ts, the same function the export uses, so the
  number is what exports). `exportTo {loudness}` measures first, then applies one even gain and,
  only when peaks would pass -1 dB, a limiter. The preview plays every audio clip through Web
  Audio (`Sound` in engine.ts: element -> gain -> master -> speakers and two analysers), which is
  what makes gain above 1 audible and feeds the meters (`Meters.tsx`, `getLevels`).
- Motion preset settings: `clip.anim` holds `speed` (1 = as approved), `delay` (seconds before it
  starts), `out` (play the same move backwards at the end of the clip) and `set` (the preset's own
  settings by id, times in frames at 30 a second). Each preset declares its settings as `knobs` in
  `src/renderer/src/motion-text.ts` (id, label, min, max, step, default) and reads them from `s.k`;
  defaults reproduce the approved look exactly. A new number inside a preset should become a knob,
  never a hidden constant. `listMotionPresets` returns each preset's `settings` and `playsOut`;
  `setMotion {speed, delay, out, set, reset}` changes them. Presets that step through content
  (Word Swap, Counter Roll, Cube Rotate) are `noOut`. The export draws one picture per frame only
  while something moves (`motionMoving`) and holds one picture for the rest.
- Shapes: a clip with `kind: 'shape'` and `shape: ShapeProps` (rect, ellipse, triangle or line; plain
  color or linear / radial gradient; outline; rounded corners; anchor). Drawn by
  `src/renderer/src/shapes.ts` for the preview and, as PNGs made by the same function, for the
  export (one picture, or one per frame while its keyframes run). `isDrawn(c)` is true for titles
  and shapes: clips with no media file. Shapes take every keyframe titles take plus `rotation`, `w`
  and `h`. Ready-made ones (`SHAPE_PRESETS`) are plain data: a shape, optional keyframes and fades.
  Add new ones there, never as special-case code. Use `addShape`, `setShape`, `listShapePresets`.
- Keyframes: `clip.keys[prop]` is a list of `{t, v, ease}` (t = seconds from the clip's start) for
  `x`, `y`, `scale`, `opacity` (video, pictures, titles) and `volume` (audio). A property with
  keyframes follows them instead of its plain setting. All the maths is in `src/shared/keys.ts`:
  `valueAt` for the preview and `exprFor`, the same curve as an ffmpeg expression, for the export.
  A new ease must be added to both, as a formula ffmpeg can evaluate. In the export a keyframed
  clip is cropped, then resized per frame as the LAST filter before the overlay (filters after a
  per-frame resize break), placed by expressions in the overlay, and its opacity is sent frame by
  frame (`sendcmd`). Titles are drawn frame by frame by the editor. Use `animate`, `setKeyframe`,
  `getKeyframes`; never write `keys` by hand without snapping times to frames.
  This is the base of the "everything stays editable" rule: animate with keyframes, not baked code.
- Linked clips: a video clip and its own sound share a `linkId` and are selected, moved, trimmed and
  split together. `unlink` removes the link for good, `link` makes one. The toolbar's Linked switch
  (`setLinkedSelection`, `followLinks` in `ops.ts`) makes `withLinks()` return just the given ids, so
  every edit handles linked clips one at a time without unlinking them; `linkGroup()` always
  expands. `moveClips` and `trimClip` take `solo: true` for a single edit. Linked clips that have
  drifted apart show a red offset badge on the timeline.
- Speed and freeze frames: `clip.speed` (2 = twice as fast; missing = normal) and `clip.freeze` (a still
  of the frame at `in`). Never work out source time as `in + (t - start)` yourself: use `sourceAt(c, t)`
  and `clipSpeed(c)` from `project.ts` (trimming, splitting, captions, thumbnails, preview and export all
  do). In the export a sped clip's clock is stretched and each export frame takes the source frame
  showing at that moment (`fps=...:round=up` after a small negative offset); sound uses `atempo`.
  Use `setSpeed`, `freezeFrame`, `setFreezeLength`.
- The bridge answers every request with `Connection: close`. Keep it: with keep-alive, a client's
  next request can arrive just as the server drops the idle connection ("connection reset").
- Animated titles: `clip.anim` (`preset`, `accent`, `second`) on a text clip. The 12 presets are drawn
  by `src/renderer/src/motion-text.ts` on a see-through canvas of their own; the preview lays that
  on the frame and the export gets it as a run of PNGs (one per frame while it moves, then one
  held), so both match. Timings are in frames at 30 per second whatever the project's rate. Each
  preset reads the title's lines its own way (`MOTION_PRESETS[].text`). Use `setMotion`,
  `listMotionPresets`, or `addText` with `motion`. A new preset: add a draw function, a row in
  `MOTION_PRESETS` and `motionSettle`, then look at contact sheets of it mid-move and settled.
- Saved styles: `user/styles.json` in the editor folder holds the user's own title and
  caption looks (`StyleLibrary`); they are not in any project, and travel with the editor folder.
  Ready-made ones are `BUILTIN_TEXT_STYLES` and `CAPTION_STYLES` in `project.ts`. A text clip still
  carries its full look, so projects open fine without the styles file. Use `listStyles`,
  `applyStyle`, `saveStyle`, `deleteStyle`, or `addText` with `look`. A test copy (`VEDIT_TEST`) uses
  its own styles file in its data folder.
- Closing a project that was never saved to a file with "Don't save" keeps its recovery copy once
  (`closedUnsaved`), and the next start offers it back.
- Folders in the Media panel: `bins[]` (`id`, `name`) and `media[].binId`. They only organize the
  list; nothing moves on disk. Use `addBin`, `renameBin`, `deleteBin`, `moveToBin`, `importFolder`,
  or `importPaths` with `bin`.
- Timeline pictures: thumbnails and waveforms are made by `src/main/visuals.ts` (one ffmpeg pass per
  file, key frames only, queued one at a time) and cached under the app's data folder in
  `cache/visuals`, never next to the footage and never in the project file. `ClipArt.tsx` draws only
  the part of a clip that is on screen.
- Editing by transcript: `src/shared/transcript.ts` turns the words on the timeline into tokens
  (words and the pauses between them); every token stands for a stretch of timeline. `cutRanges` in
  `ops.ts` removes stretches from every unlocked track and closes the gaps (notes and In/Out move
  along; a title or still that was only cut in two is joined back). Use `getTranscript`, `cutWords`,
  `cutTime`, `removeFillers`, `tightenPauses`; do not split and ripple-delete by hand for this.
  `transcripts[mediaId].quiet` lists the silent stretches of the file (found from the sound when it
  was transcribed); a pause only counts as silent, and gets tightened, when it lies in one.
- `clips[].color`: `{ brightness, contrast, saturation }`, 1 = unchanged (set it with the
  `setClipColor` action; looks: High contrast, Punchy, Soft, Black & white).
- `notes`: `{ id, time, text, author: 'user'|'ai', area?: {x,y,w,h in 0..1}, image?, resolved, reply? }`.
  `image` is relative to the project folder (`Notes/…`).
- Keep clips on one track from overlapping.

- Putting media on the timeline (2026-12-09; `placeMedia` in ops.ts, `place` in actions.ts, `tests/drop-test.mjs`): a
  tester of 0.1.4 dragged a second sequence onto the first one's timeline and lost the sound (dropped
  on V2) or the picture (dropped on A2) of the clip that was there: the half that was NOT pointed at
  always went to A1 / V1 and replaced what was there. The same was true of any file, and of the
  menus "Put it in the open sequence / on the timeline at the playhead". THE RULE NOW: only a track
  that was POINTED AT gives way (`Pointed` = 'video' | 'audio' | 'both' | 'none'). The other half
  goes on the same row of the other kind when that stretch is free there, or when all that is
  there is the linked other half of the very clips being replaced (dropping on a clip replaces
  its picture and its own sound together); otherwise on the lowest unlocked track where the
  stretch is free; otherwise on a new track (`pushTrack`), in the same undo step. `place()` works
  `pointed` out from the tracks it is given (both named = 'both', the old behaviour; one = that
  one; none = 'none': nothing is replaced, V1 / A1 first when free), a drop passes the kind of the
  track it landed on, and the Media tab's menu passes 'none'. `nestSequence` and the `place`
  command follow the same reading of their track arguments. When something was replaced or a
  half went elsewhere, the status line says so (`replaced`, `moved` from placeMedia). Insert /
  Overwrite from the source monitor and paste are NOT this: they say "over what is there" and do
  it. Anything new that puts a clip on the timeline without the person naming BOTH tracks must
  go through `place` so it cannot quietly replace footage.
- Effects made outside the editor (2026-12-19; `placeOverlay` in ops.ts, `addOverlay` in actions.ts,
  `tests/overlay-test.mjs`): an AI cut a video in code in a chat, with flares, and was then asked
  to bring the edit into the editor. The cut came over and the flares did not, because an effect
  made in code exists only inside the chat's own render; asked a second time, the AI rendered
  each flare on black and laid it on a track above with blend mode Screen, which is what the
  owner wants to happen the first time, for everyone. Two parts:
  - `addOverlay {path | mediaId, time?, duration?, blend?, name?, track?, sound?, bin?}`: the file
    is brought in (Media folder "Effects" unless `bin`; the same path twice is one media item),
    goes on the lowest unlocked video track ABOVE the highest track that shows anything during
    its stretch (never V1; a new track when there is none), gets blend mode and name. ONE undo
    step for file, folder, track and clip. It NEVER replaces anything: a named `track` that is
    taken there is refused in words. The file's sound comes only with `sound: true` (linked, on
    a free sound track). Returns `text`, which is also the status line.
  - WHAT AN AI IS TOLD is in tools/vedit-mcp.mjs, in three places: the `addOverlay` entry of
    `ACTIONS_HELP` (the block "BRINGING AN EDIT OVER": the editor's own settings first, anything
    over the picture as its own file and clip, a baked clip only for what bends the footage and
    has no setting, files kept beside the project, then say what came over how), one sentence
    in the server's `instructions`, and one in the "This project is EMPTY" text of
    `timelineText` (a moved edit starts in an empty project). The suite reads all three over
    stdio. When the editor gains an effect of its own, add it to the list in point 1 there.
  The helper the editor starts for notes (main/agent.ts) is not told: it cannot render files.
  Not built: a button for this in the window (a person drags the file to a track and picks the
  blend mode), telling a see-through file from one on black by looking at it.
- 3D shots, "previz" (2026-12-29; `shared/scene.ts`, `renderer/src/scene3d.ts`, `components/ScenePanel.tsx`,
  `tests/scene-test.mjs`): the owner wants to work a shot out INSIDE the editor before any video
  is generated (camera, lens, who stands where, how they move), by hand in the picture and
  through the same commands for an AI, and to hand the export to a video model as the
  reference. A 3D shot is a clip with `kind: 'scene'` and `scene: SceneProps`: plain data, a
  camera and up to `MAX_SUBJECTS` stand-ins made of blocks, each in ONE flat colour (the colours
  have names, `SCENE_COLORS`, because a prompt names things by them). `isDrawn(c)` is true for
  it, so it has no media file and everything that skips titles and shapes skips it.
  - UNITS: metres and degrees, y up, the ground at y 0. x = to the right, z = towards the
    front; a subject at turn 0 faces the front, which is where the camera stands at orbit 0.
    The camera is `{orbit, rise, dist, pan, tilt, roll, lens, shake, x, y, z}`: it looks at
    (x, y, z) from `dist` away, `orbit` degrees around and `rise` degrees above the horizon;
    pan / tilt / roll turn it on the spot; `lens` is millimetres on a 36 mm gate; `shake` is a
    wobble worked out from the clip's own time, so it is the same every time it is drawn.
  - ONE CAMERA IN PLAIN JS. `cameraPose` (shared/scene.ts) works out where the camera is and
    which way it looks; `projectPoint`, `rayThrough`, `groundUnder` and `subjectUnder` are
    built on it. three.js is only HANDED that pose. So the picking in the viewer, the names
    over the picture, `getScene`'s "where it shows in the picture" and the suite all use the
    camera the picture is drawn with. Never ask three.js where something is.
  - DRAWING: `drawScene(W, H, scene, local)` in scene3d.ts, the only file that imports three.
    It draws on a WebGL canvas of its own and returns it; the engine lays that on the program
    picture in the branch titles and shapes use (so fades, a mask and a blend mode work as for
    them), and the export gets PNGs of the same function through `textImagesFor`: one picture
    while nothing moves, one per frame while a keyframe runs, and one per frame for the whole
    clip when the camera shakes. `shade` 0 uses materials that ignore light, so a stand-in is
    EXACTLY its colour (the suite reads the pixels); above 0 a sun and soft shadows come in.
    Outlines and darker parts (a visor, wheels) are drawn on purpose, so a pixel at a
    subject's middle may be an outline: the suite reads the points around it too. Up to six
    built scenes are kept; a scene is built again when what it is made of changes, not when
    it only moves. three has no types of its own here: `renderer/src/three.d.ts` declares the
    module as "anything", and scene3d.ts is the only place that pays for that.
  - MOVES ARE ORDINARY KEYFRAMES under dotted names in `clip.keys`: `cam.<field>` and
    `<subject id>.<field>` (x, y, z, turn, size, tip, lean; ids are "s1", "s2" ...). `KeyProp` allows such
    names; `KEY_PROPS` is still only the fixed list, so ANYTHING THAT WALKS A CLIP'S KEYFRAMES
    uses `keyPropsOf(clip)` (shared/keys.ts), ranges come from `keyRange(prop)` (actions.ts)
    and labels from `keyLabel(prop, clip)` (Inspector.tsx). `sceneAt(clip, t)` is the scene at
    a moment. Trims, splits, the diamonds, the Curves panel, `setKeyframe`, `animate`,
    `moveKeyframe` and `clearKeyframes` then work unchanged. The plain settings (x, y, scale,
    opacity, rotation) are REFUSED for a 3D shot in words that name the dotted ones: the shot
    fills the frame. LUTs and blur / sharpen pass a 3D shot over.
  - BY HAND (Viewer.tsx `onSceneDown`, before `onPictureDown` in the overlay's chain): the
    SELECTED shot under the playhead is worked on. Drag = orbit and height, Shift + drag = the
    point it looks at, the wheel over the picture = distance (only while the view is fitted;
    one undo step, taken 350 ms after the wheel stops); drag a subject = it moves over the
    ground from where it was taken hold of, Alt = turn, Shift = lift. A drag starts after
    three pixels, is `setLive` throughout and one `commit` at the end. A title lying over the
    shot is still clicked as a title. `store.sceneSubject` is the subject the Clip tab shows;
    the names over the picture (`.scene-name`) are SVG in the overlay, never in the canvas.
    A double-click on the picture selects a shot that is not selected. Each write goes
    through `withCameraAt` / `withSubjectAt` (ops.ts): a keyframe at the playhead for a
    setting that is animated, a plain change otherwise.
  - THE BUTTON is "+ 3D shot" in the timeline's row of tools (`.tl-tools .add-shot`), beside
    "+ Marker", and "Add a 3D shot here" in a track's right-click menu. It is NOT in the top
    bar: that row is full (firstlook-test and scene-test check both rows still fit).
  - Commands: `addScene`, `setScene`, `getScene {id?, time?}` (numbers, words, and for each
    subject where it shows in the picture or that it does not), `setCamera {angle?, lookAt?,
    time?, key?, ...}`, `setCameraPath`, `addSubject`, `setSubject`, `setSubjectPath`,
    `removeSubject` (its keyframes go with it), `listSceneKinds`. A subject is found by id,
    name, or a colour or kind only one has. What an AI is told is in tools/vedit-mcp.mjs: the
    block that starts at `addScene` in `ACTIONS_HELP`, one sentence in the server's
    `instructions`, and a line per shot in `timelineText`; the suite reads all three over stdio.
  - AN OBJECT OF ITS OWN (the owner's first trial: the shot only had the ready-made kinds, and
    building a scene is what the AI is there for). A subject with `kind: 'custom'` carries
    `parts` on itself: up to `MAX_PARTS` solids, each `{shape, at (its middle), size [wide,
    high, deep], axis?, turn? [x, y, z] degrees, tone?, color?}`. `partsOf(subject)` is what
    anything is drawn from and `subjectBox(subject)` the box around it (turned parts
    included: `turnPoint` is three.js's own order of turns, in plain JS); picking, the name
    over it, `subjectSize` and `fitCamera` use those, never `kindOf(...).parts` directly. It
    is ONE subject: placed, turned, sized, coloured and animated as a whole, so no keyframe
    name was added. `addSubject {parts}` / `addScene {subjects: [{parts}]}` make one,
    `setSubject {subject, parts}` rebuilds it; parts that cannot be used are refused in words
    (`checkParts`), not dropped quietly. Giving it another kind drops its parts. The drawing
    tells a changed object by its LIST (a new list = built again), so always hand over a new
    list, never change one in place. By hand an object can only be placed, not built: the
    Clip tab says so (`.scene-own`) and "Add" does not offer the kind.
  - `setCamera {fit: true | subject | [subjects]}` ("See everything", `.scene-fit`) aims the
    camera at the ball around those subjects and moves it back until the ball is in the
    picture, keeping angle and lens; `{reset: true}` ("Reset camera", `.scene-reset`) is the
    camera of a new shot. `{still: true}` ("Clear move", `.scene-still`, greyed while the
    camera has no keyframes) takes the camera's MOVE away: every `cam.*` keyframe of the
    shot goes and the camera stays as it is at the playhead (`withoutCameraMove` in ops.ts),
    one undo step. Reset does that too: before, a reset on a moving camera only wrote
    keyframes at the playhead, and the owner had no way to frame a shot of mine afresh
    without removing keyframes one setting at a time. The haze towards the horizon starts further out when the camera
    stands far back, or a large set seen whole was lost in it.
  - A new KIND of stand-in is an entry in `SUBJECT_KINDS` (a list of parts: box, ball, cyl,
    cone); a new camera setting is a field in `CAM_FIELDS` with its range and label, a line in
    `cameraPose`, and a slider in ScenePanel. A timeline for another editor leaves 3D shots
    out and says so (`left.scenes`).
  - MEASURED: eight seconds at Full HD with camera and a subject moving the whole way (240
    pictures) exported in about 8 s here. Every picture is handed to main at once, as for
    animated titles; a shot of minutes with a move from end to end has not been tried.
  - TIP AND LEAN (2026-12-29, for the first whole short: a lid had to open and boulders to
    roll). A subject has `tip` (degrees forward about its own left-right line; below 0 = back)
    and `lean` (degrees to its left about its own front-back line); missing = 0, and 0 is
    never written down (`cleanSubject`). Both are in `SUB_FIELDS`, so they are sliders in the
    Clip tab, keyframes (`<id>.tip`), and part of `setSubject` / `setSubjectPath` for nothing.
    Drawn in scene3d.ts as `rotation.set(tip, turn, -lean, 'YXZ')`: turned to where it faces
    first, then tipped and leaned about its own lines, around its own zero point. So WHERE AN
    OBJECT'S ZERO POINT IS decides what a tip does: a ball that rolls has its parts around
    [0, 0, 0] and stands at y = its radius (360 degrees of tip for every 3.14 x its width of
    way); a lid is an object of its own whose zero point is the hinge. `subjectBox`, picking
    and the names over the picture do NOT know tip and lean (they use the upright box): good
    enough to click on, wrong for a thing lying flat.
  - A GREY BOX (2026-12-29; `scene.grey`, `subject.keep`, `greyOf` in shared/scene.ts). The first
    short's generated shots copied the stand-ins far too closely: an edit-type video model
    repaints what it is given, so a boulder built from a ball and a box came back as a rock
    with a box in it. Other people's way round that, which the owner asked for: hand the model
    a GREY clip that carries only cuts, camera, place and size, give the look in pictures, and
    say so in the prompt. `grey: true` on a shot draws everything in the grey its colour's
    lightness gives (`greyOf`: between `GREY_FROM` and `GREY_FROM + GREY_SPAN`, so a dark cliff
    and a pale floor still differ), LIT (as if shade were at least 0.8: without light a grey
    thing on grey ground has no shape), with no outlines and no metre lines; a subject with
    `keep: true` has its own colour. Neither is written down when off. Both are part of
    `signature()` in scene3d.ts, so the scene is built again when one changes. It is what the
    preview shows, so it is what exports. Clip tab: `.scene-grey` under "Look of the shot",
    `.scene-keep` on the picked subject (only while the shot is a grey box). Commands:
    `setScene {grey}`, `addScene {grey}`, `setSubject {keep}`; `getScene` gives
    `look.greyBox`, `keepsColor` per subject and a sentence. WHAT AN AI IS TOLD about when to
    use which look, and that a stand-in gets the real thing's outline and no false detail, is
    in the `setScene` line of `ACTIONS_HELP`. The first use: the whole ten-shot short exported
    as ONE grey clip and given to a reference-to-video model with a character sheet, a
    picture of the place and a picture of the chest, and one long prompt (what the film is;
    what each reference is for and what each coloured shape stands for; what stays the same in
    every shot; the shots with their times, camera first; the look; the sounds; what must not
    appear, the grey shapes first).
  - A WHOLE SHORT is a row of 3D shots, one clip a shot, each with the whole set in it (a
    shot has no knowledge of the one before; what must be the same in the next shot is put
    in again where the last one left it). A figure in a POSE (running, arms up, reaching) is
    an object built in that pose for that shot; what moves in a shot is the whole figure
    (place, turn, tip, lean), not its limbs. The first one made this way, ten shots and 33
    seconds, was built in under a minute of commands; its marker sections carry each shot's
    description and the prompt for a video model.
  - TWO CHATS, ONE EDITOR (2026-12-29, it happened): every chat's tools reach whichever
    editor is open on port 3275 and whatever project is open in it. While one chat was
    exporting shot after shot, another chat opened another project in the same window, and
    the rest of the exports were made from THAT project under the first one's file names.
    Nothing was changed there, by luck: the remaining steps only exported. Anything that
    drives the editor over more than a few seconds must look at which project is open
    (`/state`: `file`) before every step that writes or exports, and stop when it changed.
    Not built: the tools refusing by themselves when the project changed under them.
  - NOT BUILT: building an object from parts by hand in the window, parts that move within an
    object (limbs: a figure that walks or lifts an arm during a shot), the owner's own models
    (from Blender or elsewhere), a set shared between shots, several cameras in one shot,
    depth of field, a view from above for laying a scene out, a picture for the guide. `@types/three` was not downloaded (it brings several
    packages with it: ask first).
- Cut at scene changes (2026-12-29; `shared/scenes.ts`, `main/scenes.ts`, `cutAtScenes` in actions.ts,
  `tests/scenes-test.mjs`): the first whole film generated from a grey-box previz came back as ONE
  clip of ten shots, and the owner could not tell where to cut it; the plan's markers were close
  but the model's cuts had drifted by up to a tenth of a second. `cutAtScenes {ids?, sensitivity?}`
  (right-click a clip: "Cut at scene changes", `cutScenes()`) cuts a video-file clip and its
  linked sound where its PICTURE cuts. One undo step for everything; nothing moves.
  - MAIN only measures: `sceneChanges(file, start, length)` (IPC `scenes:changes`) runs ffmpeg
    over the stretch the clip uses (`scale=320:-2,select='gte(scene,0)',metadata=print`) and
    returns every frame's time IN THE FILE with its "scene" score. Remembered for the session,
    written nowhere. It reads `media.path`, never a lighter copy.
  - WHAT A CUT IS is decided in `findCuts` (plain JS): one frame that changes a lot while the
    frames around it change little: at least `least`, at least `over` times the middle value of
    the six frames either side, and the largest within `SCENE_GAP`. That is what keeps fast
    action and a shaking camera whole. The numbers of `SCENE_LEVELS` were MEASURED (the comment
    at the top of shared/scenes.ts says on what): change them only with new measurements, and
    leave "medium" the choice a person gets, because the menu has no setting.
  - WHERE THE CLIP IS CUT is `cutTimesFor`: file time -> clip time through `localAtOffset` (so
    speed and ramps follow), then the FIRST timeline frame at or after it (`ceil`), so a piece
    never starts with a frame of the shot before. The cuts are applied from the last to the
    first with `splitAt(p, t, [id])`, because the clip keeps its id for its first piece.
  - The looking is awaited, so the clips are cut as they are AFTERWARDS: one that was removed or
    changed meanwhile is passed over.
  - A test film's stretches are cut by FRAME COUNT (`trim=end_frame`): a length in seconds
    rounded up gave a frame too many and looked like a wrong cut. And the first clip placed sets
    the project's rate: the suite puts a 30-a-second clip down first, so the 24-a-second film's
    cuts fall between the project's frames.
  - NOT BUILT: a setting for the sensitivity in the window, dissolves, a clip that plays
    backwards, a key, progress for a long file (the status line only says it is looking).
- Footage with few key pictures, black after Play, and a drag the picture did not follow
  (2026-12-19; engine.ts `sync` and `paint`, main/proxy.ts `keyGap`, `tests/playback-test.mjs`).
  The owner found the program picture black after pressing Play, coming back "later" or after
  the playhead was put somewhere else, and dragging the playhead sluggish, on a strong PC too.
  Video from AI generators (and some phones) often has ONE key picture for a whole clip of five
  or ten seconds, so a jump deep into a clip is decoded from the clip's start: at Full HD about
  a second, at 4K about two (measured here). Three things, each measured before and after:
  1. PLAYING (`sync`, the branch `active && playing`). It used to send a player to the playhead
     whenever it was more than 0.25 s off, also while its last jump was still on its way. With
     jumps that take longer than 0.25 s the player arrived behind, was sent again, and the
     picture was black for as long as the clip lasted (4 s watched: 12 to 16 jumps, dark
     throughout; now one jump, never dark). The rules now, kept per player in `chase`: NEVER
     send a player that is still on its way (6 s, then it counts as hung); measure how long
     each jump took (`cost`) and send the next one that far AHEAD of the playhead (`lead`, at
     most 3 s), where it waits, paused, for the playhead (`wait`); a picture player that is up
     to 2.5 s behind is not sent at all but runs faster (up to 4 times) until it is back, which
     decodes only the frames in between; one that is ahead by more than 0.1 s stands still
     until the playhead is there. Sound players keep the old rule (0.25 s, then a jump), minus
     jumping while on the way. `playbackRate` is set in ONE place per pass (`setSpeed`).
  2. A PICTURE STANDS IN WHILE PLAYING TOO. `held` used to be thrown away during playback, so
     any wait was a black frame. It is now refreshed four times a second while playing, and
     shown when the player has no frame, if it is from within 3 s of the wanted moment in the
     file or was drawn less than 5 s ago (so not a picture from an earlier visit at a cut).
  3. DRAGGING (`sync`, stopped). `sync` runs before the drawing in each pass. It asked for the
     next spot in the very pass in which the last request was done, which put the player back
     "on its way" before its picture was drawn or kept: on a quick drag the screen showed 1 or
     2 pictures in a second and a half, with ANY footage, lighter copies included (now 77 to 91
     with a copy; 4 to 22 from a one-key file, which is the decoding). A picture that has not
     been drawn yet (`shown`, set in `paint`) now gets one pass first (`owed`). COUNT WHAT IS
     DRAWN, NOT WHAT THE PLAYER HAS: proxy-test's "different pictures" reads the players' state
     and reported 15 to 33 while the screen stood still; playback-test hashes a small copy of
     the canvas on every refresh. Use that way for anything about how the preview feels.
  And such a file now counts as HEAVY (`keyGap`: ffprobe reads the packets' labels of the first
  30 s, nothing is decoded; from `KEY_GAP` = 4 s between key pictures, at 720 lines and up, 3 s
  and longer; `MediaWeight.keyGap`, the reason "a key picture only every N seconds"), so the
  banner offers lighter copies for it. Not done: the source monitor (one plain player, not
  this code), and making the offer louder for someone who said "Do not ask".
- Keys on the buttons (2026-12-09; `tests/firstlook-test.mjs`): the same tester asked for "Razor (C)"
  instead of a key that only shows on hover. A button shows its key when it has `data-key`
  (`hintFor(id, keys) || undefined`); styles.css draws it with `button[data-key]::after`, so the
  button's textContent is unchanged (tests and menus find buttons by their text). It follows the
  owner's own keys; `store.showKeys` (kept by main as `hideKeys` in userData's settings.json: `ui:getShowKeys` /
  `ui:setShowKeys`; NOT localStorage, which is written a while later and lost a change made just
  before a hard close; the tick at the top of
  Help) hides them all through `.app.no-keys`. On the top bar only Split and Text carry one: with
  Fit and Export too the bar no longer fitted the window (the suite checks both rows still fit).
  A new tool or main button: give it `data-key`, and never hard-code a key in a hint.
- No AI on the computer (2026-12-09; `noAi` in store.ts, `tests/firstlook-test.mjs`): the tester had
  neither Claude Code nor Codex. `noAi(state)` is true when main has answered (`agentLoaded`),
  neither program was found, no chat is watching and no AI has said or asked anything this
  session. Then: the right-hand side opens on Help (App.tsx, once at startup), the AI panel shows
  `.ai-none` ("No AI is connected, and you do not need one") instead of "New notes go to" and the
  token count, the Notes tab says notes are the owner's own list and hides the rules list while
  it is empty, a note has no "Remember", and the note box no tick. A program that is not
  installed cannot be chosen in "New notes go to". Keep new AI-only controls behind `noAi` the
  same way: a person without an AI must never meet a button that cannot work. The suite tells
  the test copy to behave as on such a PC with `window.api.testNoAi(true)` (test copies only;
  `hideAgents` in main/agent.ts) and must switch it back (it does, in a `finally`).
- Drags that scroll the timeline (2026-12-09; `edgeScroll` in Timeline.tsx, `tests/edge-test.mjs`): the owner,
  zoomed in, could not select from the middle of an edit to its end: the selection box stopped
  at the edge of the view. `edgeScroll(downEvent, move, vertical?)` gives `track(ev)` and `stop()`;
  a drag calls `track` after its own move handler and `stop` on mouse-up. Within `EDGE_PX` of the
  left or right end of the view (or past it) it scrolls `.tl-scroll` on a timer, faster the
  further the mouse is, and RUNS THE DRAG'S MOVE HANDLER AGAIN with the last mouse position, so
  the drag goes on over what comes into view. So a move handler must work out where the mouse is
  on the TIMELINE: through `timeAtClientX` / the lanes' own rectangle (the selection box, the
  playhead, In / Out, captions), or by adding `scrolled(startScroll)` to a pixel distance (a
  clip, a marker). Not wired: the slip tool (nothing moves), keyframe diamonds, the volume line.
  Nothing scrolls until the mouse has moved 4 pixels from where it was pressed. A new drag on
  the timeline should use it the same way.
- The stabilizer and "wobbly" (2026-12-09): the tester found the result wobbly and said to test
  on a better clip before changing anything. Tried with the suite's own settings on made-up
  handheld shots (a pan, sway, jitter and slight turning): Medium takes the frame-to-frame change
  from 8.3 to 1.2. With a large thing moving in front it only gets to 2.4, and with strong shake,
  turning, blur and a thing in front together it barely helps (6.8 to 6.1). Six variations of the
  detect settings (shakiness, stepsize, mincontrast) changed none of these by more than a few
  percent, so the settings were LEFT AS THEY ARE: it is the limit of steadying by the
  background, not a wrong number. The Clip tab now says so under a steadied clip
  (`.steady-tip`). Not tried on real handheld footage: ask for the tester's clip.

- Playing a clip backwards (2026-12-10; `shared/reverse.ts`, `main/reverse.ts`, `renderer/src/reverse.ts`,
  `components/Reverse.tsx`, `tests/reverse-test.mjs`): the owner looked for a Reverse switch under
  Speed and there was none. `clip.reverse = true`, for footage and sound from a file (`canReverse`:
  not a picture, a title, a shape, a freeze frame or a sequence stand-in).
  THE IDEA: a reversed clip reads its file in a MIRROR (file moment = `mirrorOf(media)` - mirror
  moment; for a video the mirror is a whole number of the file's own frames). The clip's `in`
  counts in the mirror, so `sourceAt`, speed, speed ramps, trims, splits, slips, cuts and
  transitions work unchanged and none of that code knows about Reverse. Switching it rewrites
  `in` once (`reverseIn`: the same sum both ways), so the clip keeps its stretch of footage:
  go through `withReverse` / `setReverse`, NEVER set the field by hand. ANYTHING THAT READS THE
  FILE ITSELF at a clip's time must turn the mirror moment back (`fileIn(c, m)`, or `mirrorOf(m)`
  minus the moment): the thumbnails and waveform (`mirror` in visuals.ts / ClipArt), the loudness
  of a clip (`rawLoudness`, the Sound tab's key), a freeze frame taken from a reversed clip
  (`insertFreeze`: the still is NOT reversed and gets the middle of the very frame that showed),
  the timeline file for another editor (the clip goes along playing forwards over the same
  stretch, and `left` says so). Words do not survive: captions, transcript tokens and ducking's
  speech ranges pass a reversed clip over (it counts as one stretch of sound).
  THE COPIES (`userData/cache/reverse`, 12 GB, never next to the footage): a browser cannot play
  a file backwards and ffmpeg's `reverse` holds every frame in memory, so main reads the stretch
  in PIECES, the last piece first, each turned round and piped as plain pictures into ONE encoder
  (memory = one piece; every frame once; nothing to join). A piece is read from half a frame
  before its first frame and each frame is filed by the slot its time falls in (`fps ...
  round=down`), so a time a hair off cannot drop or double a frame; a slot the file has no
  picture for (sound that runs on after the picture) gets the nearest frame. Three kinds:
  `view` (the preview: short side at most 1080, 8-bit H.264, a key picture every 12 frames),
  `full` (an export: the file's size, bit depth and colour labels, crf 12; made when an export
  first needs it) and `sound` (48 kHz WAV, the recording's channels, used by preview AND export;
  a clip with noise reduction is reversed from its CLEANED sound, so that one copy is both). The
  stretch is what the clip uses plus 2 s each side, in steps of 2 s (`reverseRange`), so small
  trims keep the work; its first frame is the mirror moment `start`.
  PREVIEW: `engine.element` plays the copy through the same `shift` a steadied copy uses
  (`sourceAt(c, t) - shift`); until the copy is ready the clip shows nothing and is silent, and
  `lagging` is set while it is being made, so a picture for an AI or a test waits. `getPlayers`
  says `back`. EXPORT: `reversedProject` (first thing in `runExport`, and in `measureMix`)
  swaps every reversed clip for an ORDINARY clip on a temporary media item of its copy (`in`
  counted from the copy's first frame) and makes missing copies first; the exporter itself knows
  nothing about Reverse, so nested sequences, transitions, colour and the mixer need no case.
  Anything new that renders a project with ffmpeg must go through it too. While an export
  waits for a copy the status line says so ("Turning ... round for the export… 40%": the
  `note` passed to `reversedProject`, sent to the window as `export:note`), and Stop works
  during that wait (`cancelExport` sets `stopAsked` and calls `giveUpForExport`, which kills
  the picture copy in flight only when the export asked for it; a copy the preview asked for is
  left alone). The export's other waits (steadying, cleaning) still cannot be stopped early.
  REFUSED IN WORDS: Stabilize and Reverse on one clip (both ways round; vidstab's path belongs to
  the forward file), a video with see-through parts. NOT BUILT: those two.
  THE KEY AND THE MENU (2026-12-11, the owner asked for both): the command `reverse` in
  keymap.ts (Shift + R by default) and "Play backwards" in `clipMenu` both call
  `toggleReverse()` (actions.ts): `setReverse({})` on the SELECTION plus a line in the status
  bar. With several clips selected, some already backwards, the switch turns them ALL backwards
  and the next press all forwards (`on` = not every one is reversed yet); the Clip tab's tick
  does the same. One undo step each.
  `setReverse {ids?, on?}` (left out = switch; linked sound turns with the picture),
  `reverseStatus {ids?}`. The suite reads two grey patches that number every frame: preview and
  export must show the SAME frame at every checked moment (plain, double speed, a ramp, across
  the piece boundary, 29.97, a 10-bit file), and the exported sound turned round again must be
  the forward clip's sound to the sample. A check's detail must not hold the word "Error":
  tests/run.mjs reads any line with it as a failure (a passing check once failed its suite).
- Exports made by the graphics card (2026-12-11; `main/encoders.ts`, `components/MadeBy.tsx`,
  `tests/gpu-test.mjs`): the owner asked for the choice other editors have, processor or
  graphics card. ONLY THE LAST STEP of an export changes: the picture is put together by the
  same filter graph, and `buildExportArgs` ends with the card's encoder (`opts.card`: its
  arguments, quality included, and the pixel layout it takes) instead of libx264 / libx265.
  - WHICH CARD WORKS IS FOUND BY TRYING (`findCards`): for NVIDIA (nvenc), AMD (amf) and Intel
    (qsv), H.264 and H.265 each, a tiny encode with the very settings an export would use
    (`BASES`, best first: an older card or driver refuses some, so plainer sets follow). ffmpeg
    lists all of these encoders on every PC; the name proves nothing. Once per session;
    `getExportEncoder {again: true}` tries afresh. Several working: NVIDIA, then AMD, then Intel.
  - QUALITY: every card runs at a fixed quantizer worked out from the editor's crf (`STEP`,
    `cardArgs`). Do NOT switch to a "quality with a bitrate ceiling" mode without giving a
    bitrate: on NVIDIA that quietly capped the file and softened the picture. What was measured
    and what was only reasoned is in the comment at the top of encoders.ts: AMD H.264 and
    H.265 measured against the processor (same or better picture; H.264 files 1.1 to 1.6 times
    the size, H.265 1.4 to 4 times); NVIDIA H.264 from one trial outside the suite; NVIDIA
    H.265 and all of Intel NOT measured. When a tester reports sizes or pictures, update STEP
    and that comment together.
  - WHO DECIDES: `ExportOutput.encoder` ('gpu' | 'cpu' | 'auto') for one export, else the
    owner's setting, kept by main in settings.json PER KIND of file (`exportWith: {h264?,
    hevc?}`), else `CARD_BY_DEFAULT`: the card for H.264, the PROCESSOR for H.265 (a card's
    H.265 is about as large as the processor's H.264, and H.265 is chosen for small files).
    A TEST COPY defaults to the processor for both, so every other suite measures the same
    thing on every computer; only gpu-test asks for the card. Always the processor: ProRes,
    sound alone, and a sequence rendered for use inside another (`seeThrough`: its file has a
    second picture stream and must not depend on the computer). Lighter copies, steadied
    copies and backwards copies stay as they are (quick already).
  - WHEN THE CARD GIVES UP (a driver fault, a picture larger than the card takes, every encoder
    of the card in use by another program): `runExport` makes the SAME export again with the
    processor, says so in the status line, and returns `encoder: {used: 'cpu', name,
    fellBack: <ffmpeg's words>}`. Stop is not a failure: no second run (`stopAsked`; a Stop
    that arrives while the export is still getting ready now starts nothing).
  - WHAT THE OWNER SEES: the row "Made by" (`.made-by`, one per kind of file about to be made)
    in both halves of the Export window, ONLY where a card can make that kind: someone
    without one never meets it. It reads its state from main itself (`window.api.exportCards`
    / `setExportUse`), so the windows pass nothing on. After an export: a line under
    "Exported" (`encodedByText`), the batch list's "· graphics card", and the status line,
    which now also says how an export ENDED once it showed anything (it used to stay on
    "Exporting…" after an export with a backwards clip).
  - Commands: `exportTo {encoder}` / `exportBatch {encoder}` (results carry `madeBy` and,
    after a fall-back, `note`), `getExportEncoder`, `setExportEncoder {use, format?}` (the
    owner's setting: only when asked).
  - gpu-test pretends through `window.api.testCards('none' | 'broken' | 'real')` (test copies
    only): no card at all, and a card that passes for working and then fails. With a real
    card it compares the card's file with the processor's frame for frame; on a computer
    without one those checks are passed over and the log says SKIP. A check's detail must not
    print ffmpeg's own words (they hold "Error", which tests/run.mjs reads as a failure).
  - NOT BUILT: Mac (videotoolbox), AV1, a card for the lighter copies, decoding on the card.
- Folding the groups of settings (2026-12-10; `components/Section.tsx`, `tests/fold-test.mjs`):
  the owner could not hide a group in the Clip tab and had to scroll past all of them.
  Every heading of a side panel is now `<SectionHead>Words</SectionHead>` (it renders the same
  `div.insp-section` as before, with the same text: tests find headings by their words). A
  click folds the group, Alt + click every group of that panel (`.side` or `.rightcol`).
  THE PANELS STAY FLAT: a group's settings are not inside the heading, they are the elements
  after it up to the next heading, so folding marks those with `data-folded` (hidden by one
  CSS rule) and a MutationObserver on the parent marks what the panel adds later (a mask set
  while "Mask" is folded). Do not wrap a group in a container for this: suites walk
  `nextElementSibling` from a heading, and the headings are sticky inside the whole panel.
  What is folded is `store.folded` (keys = the heading in small letters, `sectionKey`), kept
  in localStorage `vedit-folded`: a habit of the person, for every clip and project, never in
  a project and never an undo step. SOMEONE WHO HAS NEVER FOLDED ANYTHING (nothing kept yet)
  finds Blend mode, Mask and Stabilize folded (`FOLDED_FOR_BEGINNERS` in store.ts; the owner
  said yes to this on 2026-12-10). A TEST COPY starts with everything open instead
  (`window.api.isTest`, which main passes to the page as `--vedit-test`): suites click on
  those settings. `foldSections {beginner: true}` gives what a new user finds. A heading whose words change, or that two panels share,
  gets `id` ("caption styles", "luts on this clip"; Help's are "help: <title>"). `open`
  forces a group open: Help passes it while its search box is in use, or a search would find
  nothing in a folded group. A NEW group of settings: use `SectionHead`, never a bare
  `div.insp-section` (ExportBatch's list headings are the one exception: they are not groups
  of settings). `foldSections {sections, fold?}` / `{all: false}`. A suite that folds must end
  with `foldSections {all: false}`: the test copy remembers too, and other suites click on
  settings that would be hidden. Note for tests: a sticky heading that is stuck at the top
  counts as "in view", so `scrollIntoView` does not move it; fold-test's `press` shows how.
  Not built: a mark on a folded heading that its group is in use (a folded "Mask" does not
  say that the clip has a mask).
- The start screen (2026-12-10; the owner said yes to building it as designed: New project / Open
  / Recent / Pair with an AI, optional. `components/StartScreen.tsx`, `shared/start.ts`,
  `shared/product.ts`, `tests/welcome-test.mjs`): `store.startScreen` puts it over the whole
  editor. It adds NOTHING of its own: its buttons call `newProject`, `open`, `restoreRecovery`
  and switch the right-hand side to the AI panel. WHETHER IT IS UP AT THE START is asked once,
  before the page draws, so the editor never flashes up first: preload's
  `window.api.startAtLaunch` (`ipcRenderer.sendSync('start:atLaunch')`), which main answers
  with: not when the owner unticked "Show this when the editor starts" (`noStart` in userData's
  settings.json), not on the first load when the editor was started with a project file, and
  NOT IN A TEST COPY unless a suite asked (`window.api.testStart(true)`, then a reload):
  every suite clicks on the editor, and a screen lying over it would break them all. For the
  same reason `settings = readSettings()` now runs BEFORE `createWindow()`. It goes away with
  its buttons, with Esc, and BY ITSELF when a project is opened or changed some other way (the
  component watches file, undo steps, media and clips: a project file double-clicked in
  Windows, an AI at work). While it is up, App.tsx's key handler lets no key through to the
  editor. RECENT PROJECTS are main's: `recent.json` in userData (`noteRecent` on open and on
  save; at most `MAX_RECENT`), NEVER in `user/` next to the program, which travels with the
  editor and into nothing that is passed on: a list of where someone's projects are must not.
  The screen shows a folder's NAME only (`folderName`), the whole path is the row's hint, so
  a picture of the start screen does not show a user name; still, take guide pictures of it
  with test projects only. A file that is gone is marked (`gone()` gives up after 1.5 s so a
  network drive that does not answer cannot hold the screen up). `showStart {on?}`; the top
  bar's Open… has a right-click menu with the same list and "Show the start screen" (the way
  back to it). The mark at its top is the editor's icon (`Mark`: an `<img>` of assets/mark.svg, which is
  MADE from the one drawing; see "The icon and the front page").
  `PRODUCT` and `TAGLINE` in shared/product.ts are the editor's name and its one line for the
  window, the page title and this screen: a new name is changed THERE and in package.json's
  "productName" (make-app reads that for the exe and the folder). Not on it on purpose: a
  choice of picture shape (the first clip put on the timeline sets the size, so a choice made
  here would be overruled by the first drop).
- The look, "Flatbed" (2026-12-10; the owner chose it on 2026-12-08 and said "put them in"): the
  colours are the variables at the top of renderer/src/styles.css. Blue-grey surfaces (`--bg`,
  `--panel`, `--panel2`, `--line`, `--well` for sunk parts such as text boxes and bars), a
  soft blue `--accent` that is LIGHT, so words on an accent background are dark
  (`--on-accent`; never `#fff` on `var(--accent)`), `--accent-deep` where white words sit
  on blue (a progress bar, the menu item under the mouse), and one colour per kind of clip:
  `--video`, `--audio`, `--title`, `--image` (pictures), `--shape`; adjustment layers are
  slate stripes, captions stay yellow. A new surface or control uses these variables, not a
  hex colour of its own: a plain grey (#2a2d33 and the like) looks dirty next to the
  blue-grey. Real colours stay as they are: the colour wheel, the meters' green / yellow /
  red, markers, notes, the drawn scene on the style cards. THE PLAYHEAD is `--playhead`, a
  light blue (2026-12-10: it was red at first, because soft blue is lost on blue video clips; the
  owner found red odd in a blue UI). So that it still shows on a blue clip the
  line always has a dark edge (`box-shadow: 0 0 0 1px` on `.playhead` and `.mark-playhead`):
  keep that edge if the colour is ever changed again. Colours drawn on a canvas are in Meters.tsx, Mixer.tsx and ExportDialog.tsx;
  the window's own background is `backgroundColor` in main/index.ts.

## The name (2026-12-11)

The editor is called **Kumi Studio** (the owner's choice; until then it was simply "Video
Editor"). The name is in two places and nowhere else in the code: `PRODUCT` in
`src/shared/product.ts` (window, start screen, page title, the prompt of the helper, the line
in a saved LUT) and `"productName"` in package.json (the program file, the folder, and the
editor's data folder `%APPDATA%\<name>`, which Electron names after it). `tools/vedit-mcp.mjs`
has it once more as `NAME`, because that file runs without the rest.

- NOT renamed, on purpose: the project files' ending `.vedit`, the `vedit` tools and their MCP
  server name (chats are connected under it), `~/.vedit`, `VEDIT_*`, package.json's `"name"`,
  and the folder the source lives in on the PC it is built on.
- WHAT THE OLD NAME KEPT MOVES OVER ONCE (`adoptEarlierData` in main/paths.ts, called first
  thing in main/index.ts): the first time a copy under the new name starts, the whole
  `%APPDATA%\Video Editor` becomes `%APPDATA%\Kumi Studio` (settings, recent projects,
  versions, recovery copy, caches). Never by a test copy. Only while the new folder holds
  nothing of its own (test copies' `test-<port>` folders do not count). Only in ONE step:
  Windows refuses to rename a folder with an open file in it, so while an older copy is open
  nothing moves at all, and that start is a fresh one (READ ME FIRST.txt and the guide tell
  people to close the old editor first). A later name goes into `EARLIER_NAMES`.
  ON THE PC THE EDITOR IS BUILT ON this means: starting ANY copy under the new name that is not
  a test copy (the packaged one, or `electron .`) takes the data folder away from an older
  "Video Editor" copy, which then starts as if new. Do that only when the owner has moved over.
- ONE DATA FOLDER HOWEVER IT IS STARTED (2026-12-11; `src/main/place.ts`, `tests/place-test.mjs`,
  the end of `tests/start-test.mjs`). A program that is installed as a Windows package (the
  Claude desktop app is one) gives everything it starts a PRIVATE copy of %APPDATA%, kept under
  %LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming and laid over the real folder. An editor
  started from inside such a program (a chat's `open_editor`, a link in the chat, an AI's
  shell) kept its settings, recent list, version history and caches THERE, an editor started
  by double-click in the real %APPDATA%\<name>; neither saw what the other wrote, and
  uninstalling the package deletes its private copy. `settle()` is now the FIRST thing a start
  does (before the data folder is looked at, before the single-instance lock):
  - `inside` writes one empty file into AppData and looks under which package it landed
    (null = the real place); the file is taken away again.
  - A PACKAGED copy that is inside starts itself again through `explorer.exe "<the program>"`
    (tried: what Explorer starts is outside every package) and ends with `process.exit` before
    it has made anything (`hopOut`). Explorer passes nothing on, so the project it was asked to
    open travels in `~/.vedit/hop.json` (the home folder is not private); the new start reads
    and deletes it (`arrived`), which is also what stops a second hop, and what the first start
    waits for (12 s; after that it goes on inside, as before the fix). The project then goes
    along as the EXTRA DATA of the single-instance lock, so an editor that is already open gets
    it too (`second-instance` reads the command line, then that). A copy run from the source
    folder does not hop (Explorer cannot pass the folder to electron.exe).
  - A start that is outside calls `adoptEarlierData` as before and then `joinFolder(real,
    private)` for this name and every earlier one under every package. It does nothing while an
    editor has the real folder open (its "lockfile" is there) or while anything in the private
    folder is open (the first step renames that folder to "<name>.joining", which Windows
    refuses then): never half. What only the private place has moves; recent.json and each
    history/<project>/index.json are put together; cache files are kept once (the editor's "cache" and Chromium's "Cache" are ONE folder to
    Windows; `kindOf` tells Chromium's part of it, Cache_Data, from the editor's caches, which
    are put together: the first build replaced the whole folder and dropped one place's previews); where both
    places have a file of the owner's, the one from the place USED LAST stays (the newest file
    at the top of each folder decides) and the other goes to "set aside\<when>" in the real
    folder; of Chromium's own files (`INTERNAL`) the same place's simply stay. A test copy's
    folder (test-<port>) stays in the private place. NOTHING OF THE OWNER'S IS DELETED: keep it
    so, and a new kind of file in the data folder that two places could both hold gets its own
    way of joining there (a list: put together; anything else: set aside).
  - Never for a test copy. A test copy started with VEDIT_TEST_HOP pretends to be inside and
    starts itself directly instead of through Explorer: that is how start-test tries the note
    and the hand-over, with an editor open and with none.
  When you look at a person's data folder from an AI's shell that runs inside such a program,
  the listing is the two places laid over each other; the same path typed into an ordinary
  terminal shows the real one. Anything new that must be the same for every start goes in the
  data folder or in `~/.vedit`, never in a second place of its own.
- The suites find the test copy's data folder through `TEST_DATA` in tests/paths.mjs (it reads
  the name from package.json): never write `%APPDATA%\<a name>` into a suite.
- A chat that was connected to a packaged copy is connected to that FOLDER
  (`...\resources\tools\vedit-mcp.mjs`): a folder with a new name means connecting again.
- STILL TO DO for the name: a search of the trade mark registers (only a web search was done: no software called Kumi
  Studio was found; "Kimu" is an unrelated AI video editor with a similar-looking name).

## The icon and the front page (2026-12-11)

- THE MARK is a lone star cut in two, on a blue-grey tile. The two halves are the pair in the
  name, the cut is what an editor does, and the star is a nod to Texas, which the owner wanted
  somewhere in the look (a Texan NAME was looked at and turned down: the name stays).
  IT IS DRAWN IN ONE PLACE, `packaging/icon/mark.cjs` (`markSvg(size)`; a small icon is drawn
  plainer: no edge line, a larger star, a wider cut, or the cut is gone at 16 pixels).
  `packaging/icon/make-icon.cjs` makes every picture of it and is run with Electron, because it
  needs a browser to turn the drawing into pixels:
  `node_modules\electron\dist\electron.exe packaging\icon\make-icon.cjs [a folder for a sheet]`.
  It writes `src/renderer/public/icon.ico` (16, 24, 32, 48 as plain bitmaps; 64, 128, 256 as
  PNG), `src/renderer/src/assets/mark.svg` (the start screen) and the name beside the mark,
  `docs/kumi-studio-dark.png` / `docs/kumi-studio-light.png`. Those four files are KEPT in the
  source (a build does not need to draw). After changing the drawing: run the script with a
  folder, LOOK at the sheet it leaves there at every size on dark and on light, then build.
  Never edit one of the made files by hand: icon-test holds mark.svg against the drawing.
- WHERE IT SHOWS. The window and the taskbar: `icon: ICON` in main/index.ts, the file
  `out/renderer/icon.ico` (the build copies `public/` there). The start screen: `Mark`. And
  for a packaged copy the PROGRAM FILE ITSELF, which is where Explorer, the taskbar's menu,
  Task Manager and "Open with" read a program's icon and name. Until 2026-12-11 a copy called
  itself "Electron" there and wore Electron's icon.
- `packaging/exe-resources.mjs` (`setExeLook(file, {ico, strings, version})`, `exeLook(file)`)
  writes icon and words into the program file WITHOUT a downloaded tool: it reads the file's
  resources (the section ".rsrc"; the format is Microsoft's "PE Format"), swaps the icon
  pictures and the words, and writes that section back. What it promises, and icon-test checks:
  every byte of the program before the resources is Electron's; every other resource (cursors,
  the manifest) is carried over unchanged; words it was not asked for are kept; doing it twice
  gives the same file; the result is read back BEFORE it takes the old file's place. When the
  new icon needs more room than the section has (it does: about 12 KB), the one section after
  it (".reloc") moves along and the three numbers that point at it are corrected; ANY OTHER
  LAYOUT IS REFUSED in words, and so is a SIGNED program (changing it would break the
  signature: a person decides that; Electron's own electron.exe is not signed, checked on
  45.3.3). make-app calls it right after the rename (FileDescription, ProductName,
  InternalName, OriginalFilename, CompanyName "the <name> authors", the editor's version, a
  LegalCopyright that names the editor AND says the file is Electron with Electron's own
  copyright line, Comments "Built on Electron <version>") and then STARTS THE PROGRAM ONCE as a
  script runner; a copy whose program does not start is not made. THIRD-PARTY.txt says the
  same in a sentence: keep it true. After an Electron update, run icon-test and make one copy:
  both say at once if the new program file is laid out differently.
- Windows remembers the icons it has shown. A copy put in the place of an older one can wear
  the old icon in Explorer for a while (until the folder is refreshed or Windows is restarted);
  the taskbar and the window are right at once. That is Windows, not a fault in the copy.
- THE FRONT PAGE is the top of README.md, between `<!-- workshop -->` markers, so the
  packaged guide does not get it (its plain heading is in the `<!-- packaged` block right
  after). The name picture is a `<picture>` with the dark one for a dark page; the download
  link is `../../releases/latest/download/Kumi.Studio.<version>.Windows.zip`, which starts
  the zip itself (the owner, sent to the release page, took "Source code" by mistake) and
  works on GitHub without the account's name in it. It is a BUTTON: the picture
  `docs/download-button.svg` (the editor's accent colour, written by hand; the owner could
  not find the plain link in a row of five). THE LINK AND THE BUTTON'S SECOND LINE NAME THE
  VERSION AND THE SIZE, and since 0.1.9 the line under the button links the setup program by
  its name and size too: with every release, change all of them in the same push, PUSH ONLY
  WHEN THE RELEASE IS PUBLISHED (until then the new names answer "not found"), and try the
  button and the link once it is.
  THE TABLE "What is in it" IS A PROMISE: when a feature goes or changes, change its row.
  It is written as plain `<table>` rows: GitHub draws an empty strip above a table whose
  heading row is empty. THE PAGE ON GITHUB IS READ BY PEOPLE WHO DOWNLOADED THE ZIP, not only
  by people in the source folder: the front page says the download's own guide is the one to
  go by where the two differ, and "Open it" names both ways. After a change to the top of
  README.md, LOOK at it on GitHub (logo on a dark and a light page, table, links).
  `docs/editor.png` is made by `tests/front-shot.mjs` against a FRESHLY STARTED test copy (the
  AI panel keeps a session's lines): it draws three landscapes and a little music with ffmpeg,
  stages a short edit, and takes the picture. What the person did is run in the page, what the
  AI did goes through the bridge, so the AI panel in the picture lists the AI's part and
  nothing else. The example is written to the computer's shared Videos folder ("Over the
  hills"), because the top bar and the status line show where the project is saved and a temp
  folder's path names whoever is signed in. LOOK at the picture before it goes into docs/.
  Footage for a picture needs a key picture at least every second (`-g 15`): the timeline's
  small pictures are made from key pictures, and a clip with one key picture shows none.
- THE GUIDE'S OTHER 24 PICTURES (retaken 2026-12-11 with the name and the look) are pictures
  the suites and four small scripts take anyway. To take them again, send what the suites
  write to a NEUTRAL folder, because the status line and the AI panel show where a test
  project is and the usual temp folder has a user name in its path:
  `VEDIT_TEST_OUT=C:/Users/Public/Documents/<a folder>` in front of `node tests/run.mjs
  area-test srt-test curves-test guides-test lut-test marks-test maskmove-test menus-test
  mixer-test noise-test proxy-test sequences-test sides-test ramp-test stabilize-test
  templates-test versions-test`, then with a freshly started test copy `node
  tests/effects-shot.mjs`, `layers-shot.mjs`, `seethrough-shot.mjs`, `wheels-shot.mjs` (same
  variable, and `VEDIT_PORT=3276`). Which shot is which picture, where the names differ:
  area = area-mask, effects = effects-panel, layers = layers-panel, lut = luts-tab, markers =
  marks-section, mask-drawn = marks-drawn, mask-pen = marks-pen, mask-moving = maskmove,
  seethrough = seethrough-doc, speed-ramp = ramp, stabilize = stabilize-clip-tab, wheels =
  wheels-panel; the rest carry the picture's own name. LOOK at each before it goes into
  `docs/`, the bottom line first, and hold it against the words the guide puts under it.
  A suite that loads the window anew (proxy-test, templates-test) presses Discard on the
  "did not close normally" bar afterwards: left there, the bar is in every later suite's
  pictures (two of the old guide pictures had it). A picture script that scrolls a group of
  settings into place lets go of the heading's "sticky" for the scroll (see effects-shot).
- PROJECT FILES have an icon of their own since 0.1.9: `fileSvg` in the same mark.cjs (a
  sheet with a folded corner wearing the star), written by make-icon to
  `src/renderer/public/project.ico`. See "Project files, and the setup program".
- NOT DONE: a search of the trade mark registers.

## Project files, and the setup program (2026-12-12)

The owner asked for both: a double-click on a project opens it in the editor, and a setup
program beside the zip.

- THE ENTRY IN WINDOWS (`src/main/filetype.ts`, `tests/filelink-test.mjs`). Windows keeps,
  per Windows user, which program opens which kind of file. The editor writes its own entry
  with `reg.exe` (no library, no administrator), all under HKCU\Software\Classes: `.vedit`
  -> the kind's id (`LINK_KIND`: the name without blanks + ".Project"), and under that id the
  words Explorer shows, `DefaultIcon` (`fileIcon()` in paths.ts: `resources/project.ico` in a
  packaged copy, a REAL file because the registry names it) and `shell\open\command` =
  `"<the program>" "%1"`. Opening itself was there already (`projectArg`, the second-instance
  hand-over). ONLY ON THE OWNER'S YES: `settings.fileLink` ('yes' | 'no', missing = not asked)
  in userData's settings.json. The start screen asks once (`.start-link`), only while nothing
  is set; Help has "Project files in Windows" (`.help-link`) with the state in a sentence
  (`fileLinkWords` in shared/start.ts) and a button each way. A copy with 'yes' puts the
  entry right at each start when its folder was moved (the folder can sit anywhere), which
  also means: of two copies that both said yes, the one started last has the double-click.
  `linkState()` = 'ours' | 'other' (another copy; its folder's NAME) | 'none', and
  `elsewhere` when the person chose another program by hand in Windows ("Open with",
  "Always"): Windows guards that choice, the editor cannot change it and says so in words.
  Explorer is told through one PowerShell line (SHChangeNotify) so icons follow at once; when
  that may not run, only the hurry is lost. Commands: `getFileLink`, `setFileLink {on}` (a
  setting of the person: only when asked).
  A TEST COPY writes an entry of its OWN (`.vedit-test<port>`, id "...Test<port>"), never
  the real one, and does not ask on the start screen unless a suite says so
  (`window.api.testFileLink({ask, forget})`). The suite holds the real entry against a
  snapshot from before. A NEW value in the entry is written in filetype.ts AND in
  `setupScript` (below): the two must stay the same entry.
- THE SETUP PROGRAM (`packaging/make-setup.mjs`, `packaging/get-nsis.mjs`,
  `tests/setup-test.mjs`). Made with NSIS 3.10, used directly (the owner chose it over
  electron-builder: one download of 2.4 MB, and the folder make-app makes stays the one thing
  that is checked). `node packaging/get-nsis.mjs` fetches it once into `dist/nsis` (it keeps
  the file only when its checksum is the expected one; ask before the download on another
  PC). `node packaging/make-setup.mjs [--from <folder make-app made>] [--out <dir>]` writes
  `<name> <version> Setup.exe`. What it does and never does is at the top of that file; in
  short: for ONE Windows user (`$LOCALAPPDATA\Programs\<name>`, no administrator); exactly
  the folder's files WITHOUT its `user` (an installed copy keeps a person's things in
  %APPDATA%\<name>: `userDirs`) and with `READ ME.txt` in place of READ ME FIRST.txt
  (`packaging/READ ME (installed).txt`; make-app fills it into `resources/setup/`, which is
  why that small folder is in the zip too); Start menu, desktop shortcut and the entry for
  project files as three ticks; an entry under Apps in Windows' settings. The uninstaller
  deletes the files it installed ONE BY ONE and a folder only when empty: never `RMDir /r`.
  A newer setup first runs the older install's own uninstaller with `/KEEP` (files only).
  Both refuse while the editor is open (exit code 3 without questions). The uninstaller
  takes the entry for project files out only when it names this install. Packed with ZLIB on
  purpose: NSIS's LZMA part is under another licence (CPL) with duties of its own.
  THIRD-PARTY.txt has a paragraph about it: keep it true when the NSIS version or what the
  script uses of it (pages, plug-ins, compression) changes.
  Switches for a setup without questions: `/S`, `/NOSHORTCUTS`, `/NOLINK`, and `/D=<folder>`
  LAST and WITHOUT quotes (NSIS's rule, blanks or not; the suite's `runLine` shows how to
  pass that from Node). setup-test builds small setup programs of made-up files under
  ANOTHER name and id, installs into a temp folder without shortcuts, and checks at the end
  that a real install and the real `.vedit` entry are as they were. Shortcuts are the one
  thing no suite creates (they would land on the desktop of whoever runs the tests).
  The same suites run against an installed copy: `VEDIT_TEST_APP=<...\Kumi Studio.exe>`.
- IT IS NOT SIGNED, like the zip: Windows shows its blue box for the setup program, and a
  browser may hold the download back as "not commonly downloaded", which it does not do for
  a zip. The download page must say so. The zip stays the first download.
- A RELEASE now has THREE files: the zip, the setup program, FFmpeg's source (make-setup
  refuses while that archive is missing, as `--zip` does). GitHub will write the setup's
  name with dots too.
- NOT BUILT: a choice of language, a setup for all users of a PC, taking the settings along
  when uninstalling, a check for a newer version.

## What is public, and what stays on this PC (2026-12-10)

The source is to go on GitHub, so the editor's folder holds two kinds of things. `.gitignore` is
the ONE list of what is not public, and `node packaging/check-public.mjs` reads that same list,
walks everything else and REFUSES (exit 1, every find named) when a public file holds this PC's
user name, a path into someone's user folder, one of the words in `private/words.txt` (names
of people, companies and footage that must never go out: that file is itself private, so the
check can look for them without the public source naming them), or when `docs/` holds a
picture the guide does not show. Run it before anything is pushed, and after every session that
added a test, a picture or a note.

- Not public: `node_modules`, `out`, `dist` (made here; NSIS is fetched into it); `tools/ffprobe` and `tools/whisper`
  (fetched per PC); `user/` (a person's own styles, shortcuts, rules ...); `PLAN.md` (working
  notes, with the words of the owner and of testers in them); `private/` (working pictures,
  the word list); `tests/real/` (suites that read real footage, and the name of the sample
  project they make).
- A suite NEVER names a place on one computer. `tests/paths.mjs` gives `ROOT`, `FFMPEG` and
  `FFPROBE`, worked out from where that file is; what a suite writes goes to
  `%TEMP%/vedit-tests`. A suite that needs footage MAKES it (ffmpeg's test pictures and tones).
  One that can only be run with somebody's real footage goes in `tests/real/`; `tests/run.mjs`
  looks there too, and where that folder is missing it passes those suites over and names them,
  so the public source still tests itself. Do not add to `tests/real` when a made-up clip would do.
- Sample words in suites, in the guide and in the tools' descriptions are neutral ("Blue Jay",
  "a rare camera"): never a real product, customer, place or the trade of whoever works on the
  editor.
- In notes and comments, say what was asked for and why, in your own words. Do not quote a
  person, and do not describe one PC (its drives, its programs, its user).
- `docs/` holds the guide's pictures and nothing else; they are taken with test footage only
  and LOOKED AT before they go in (see the packaged copy above).

## Rules

- Never relink media automatically; offer it (a person may keep the same project in more than one place).
- Don't move or delete the user's footage. Package Project copies, never moves.
- Write the whole file in one go (write to a temp file and rename) so the app never reads half a file.
- `save` on a never-saved project opens a Save dialog for the user and waits; use `saveTo` with a path.

## Testing the editor itself

Start the app with the environment variable `VEDIT_TEST=1` to enable two extra bridge endpoints,
`POST /input` (real mouse and keyboard events) and `POST /eval` (run code in the page). They are off
in normal use. Add `VEDIT_PORT=3276` to run a test copy beside the user's open editor without touching
it (the tools read the same variable).

edge-test and a busy PC (2026-12-10): it failed in two full runs out of five, each time in a
different check, and passed every time alone. Both checks assumed a speed or a still mouse: how
far the timeline scrolls back in 2.6 s (it now holds the mouse until it is back), and "a press
without a move does not scroll" (the owner's own mouse passing over the test window IS a move:
it now tries once more and says so in its log). When a suite fails only in a full run, look for
that kind of assumption before looking for a bug.

proxy-test and a busy PC (2026-12-11): its check "while the playhead is dragged ... the picture
keeps up" wants 15 different pictures in 1.5 s. In a full run during which another video
program was importing files it counted 14 and the suite failed; by itself, twice straight
after, it counted 33. It measures the computer as much as the editor: when it is the only
failure, run it again alone before looking for a bug.

Nothing the editor reads when it STARTS may change during a test run (2026-12-11): some suites
close the test copy and start it again (styles-test for the recovery copy, start-test), and a
copy started from the source folder reads package.json each time. The name in package.json was
changed while a full run was going; the restarted copy came up under the new name, with
another data folder, and styles-test failed on three checks that had nothing wrong with them.
During a run: no `npm run build`, and no edits to package.json, to tests/ or to tools/.
A NEW DATA FOLDER for the test copy (a new name does that) means every cache is empty: a check
that only held because a cache was warm shows up then (visuals-test counted the Media list's
small pictures at once; it now waits for them).

audio-test and the level meter (2026-12-11): in one full run on a PC that was in use, the first
of its three meter readings ("music alone") came out 9 dB too high, as loud as the voice and the
music together, and the two readings after it were right; alone it passed twice straight after.
The reading starts playback right after a jump of the playhead, so look there first if it
happens again (does a moment of the OLD place sound?), before suspecting the gain.

A window that another window COVERS COMPLETELY (2026-12-10): Windows calls it hidden, and
Chromium then stops drawing it and stalls its players, whatever `backgroundThrottling` says.
Three suites failed that way on a run where the owner's own editor lay over the test copy
(proxy-test: a copy "never" ready; noise-test: "no sound output", then a failed undo;
ramp-test: "preview within NaN frames"), and the same would happen to an AI's pictures while
the editor sits behind a chat. main/index.ts now starts every copy with
`disable-features=CalculateNativeWinOcclusion`. If a suite fails only while something lies over
the test window, look there first.
