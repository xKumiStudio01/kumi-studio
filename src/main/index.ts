import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell, Menu } from 'electron'
import fs from 'node:fs'
import { CaptionLayer, ExportRange, Project } from '../shared/project'
import { cancelTranscribe, speechEngine, transcribe, whisperDir } from './transcribe'
import { expandDropped, handleMediaProtocol, probe, registerMediaScheme } from './media'
import { mediaPoster, mediaVisuals, VisualsRequest } from './visuals'
import { readStyles, writeStyles, readKeys, writeKeys, readExportPresets, writeExportPresets, readTemplates, writeTemplates, readGuides, writeGuides, readRules, writeRules, readVideoStyles, writeVideoStyles } from './styles'
import { addLut, listLuts, readLut, removeLut, saveLut, setLutProject } from './luts'
import { addProjectVersion, deleteVersion, listVersions, nameVersion, noteClosed, noteOpened, noteOutside, readVersion, setHistoryPace, startHistory, VersionWhy } from './history'
import { CARD_BY_DEFAULT, encodedByText, type CardKind, type ExportOutput, type ExportUse } from '../shared/export-presets'
import type { StyleLibrary, TextPicture } from '../shared/project'
import { ProjectWatcher, readProject, serialize } from './files'
import { searchForMedia } from './relink'
import { packageProject } from './package'
import { cancelExport, runExport } from './export'
import { cardNames, pretendCards } from './encoders'
import { audioChannels, measureFile, measureMix } from './loudness'
import { sceneChanges } from './scenes'
import { ensureClean } from './clean'
import { ensureProxy, mediaWeight, stopProxies } from './proxy'
import { ensureStable, stopStable } from './stabilize'
import { ensureReversed, stopReverse } from './reverse'
import type { ReverseKind } from '../shared/reverse'
import type { StabilizeLevel } from '../shared/stabilize'
import type { DenoiseLevel } from '../shared/audio'
import { Bridge, startBridge } from './bridge'
import { cleanRules } from '../shared/rules'
import { PRODUCT } from '../shared/product'
import { adoptFolder } from './paths'
import { linkState, setLink } from './filetype'
import { arrived, inside, joinFolder, privateRoots, settle } from './place'
import { FileLink, MAX_RECENT, RecentProject, StartInfo, withRecent, withoutRecent } from '../shared/start'
import { AGENT_NAMES, AgentKind, findAgent, hideAgents, loginScript, notePrompt, runAgent } from './agent'

// a project file named on the command line ("Kumi Studio.exe" "C:\...\my film.vedit")
const projectArg = (argv: string[]): string | null => {
  const file = argv.slice(1).find((a) => /\.vedit$/i.test(a) && fs.existsSync(a))
  return file ? path.resolve(file) : null
}
// One data folder however the editor is started (place.ts): a start from inside another
// program's private place starts again outside and ENDS HERE; what the editor kept under its
// earlier name moves over; what earlier starts left in a private place is brought home.
const placed = settle(projectArg(process.argv))
// what to open at the start: named on the command line, or handed on by the start that sent this one
const startAsked = projectArg(process.argv) ?? projectArg(['', placed.open || ''])
// A test copy (started with VEDIT_PORT) keeps its own data folder so it can never disturb the real one.
if (process.env.VEDIT_PORT) app.setPath('userData', path.join(app.getPath('userData'), `test-${process.env.VEDIT_PORT}`))

// One editor at a time (per data folder, so a test copy is separate). A second start, such as a
// double click on the program or on a project file, hands over to the editor that is open.
// A window that another window covers completely is treated by Windows as hidden: Chromium then
// stops drawing it, a picture taken of it comes back empty and playing stalls. The editor is
// often behind the chat the owner is talking to the AI in (and the test copy behind the
// owner's editor), and the AI's pictures must still be of what is there now. So: keep drawing when covered.
// (backgroundThrottling: false on the window is not enough for a window that is FULLY covered.)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// (a start that was sent on by another has its project in startAsked, not on its command line:
// it goes along as the extra data a second start hands over)
const firstCopy = app.requestSingleInstanceLock(startAsked ? { open: startAsked } : undefined)
if (!firstCopy) app.quit()
// (goes through the usual Open, so unsaved work is asked about first)
const openInWindow = (file: string) => win?.webContents.executeJavaScript(`window.__vedit?.run("open", ${JSON.stringify(file)})`).catch(() => {})
app.on('second-instance', (_e, argv, _dir, more) => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
  const handed = (more as { open?: unknown } | null)?.open
  const file = projectArg(argv) ?? projectArg(['', typeof handed === 'string' ? handed : ''])
  if (file) openInWindow(file)
})

registerMediaScheme()

// A problem in the background must never stop the editor with an error box (the box freezes the
// whole app until it is clicked). Write it to a log and tell the user in the status bar instead.
process.on('uncaughtException', (err) => {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'errors.log'), `${new Date().toISOString()} ${err?.stack || err}
`)
  } catch {
    /* nothing more we can do */
  }
  win?.webContents
    .executeJavaScript(`window.__vedit?.status(${JSON.stringify(`Background problem (the editor keeps running): ${String(err?.message || err).slice(0, 160)}`)})`)
    .catch(() => {})
})

// Unsaved work is copied here every couple of seconds. If the app closes without the usual
// "save changes?" step (a crash, a power cut, the process being ended), the next start offers it back.
const recoveryFile = () => path.join(app.getPath('userData'), 'recovery.json')
const clearRecovery = () => {
  try {
    fs.unlinkSync(recoveryFile())
  } catch {
    /* nothing to clear */
  }
}

let win: BrowserWindow | null = null
let forceClose = false

// ---- the editor's own AI helper: which program gets the notes ----
type Helper = 'off' | AgentKind
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
// (hideKeys: the buttons do not show their keys. Kept here, written at once, and not in the page's
// own storage: that is saved a while later, and a change made just before the editor was closed
// the hard way was lost.)
// notesNow: each note goes to the AI the moment it is saved. Missing = notes are HELD until the
// owner presses "Send notes" (the default since 0.1.6: a whole edit is reviewed first, then the list is handed over).
// noStart: the start screen does not come up when the editor starts (the tick at its bottom).
// exportWith: who makes the video file of an export, where the owner chose, per kind of file
// ('cpu' = the processor, 'gpu' = the graphics card). Not chosen = CARD_BY_DEFAULT (in a test
// copy: the processor, so the suites measure the same thing on every computer).
// fileLink: what the owner answered when asked whether a double-click on a project file should
// start the editor (main/filetype.ts). 'yes' = this copy keeps the entry in Windows right, also
// after its folder was moved; 'no' = never asked again; missing = not asked yet.
type Settings = { aiHelper: Helper; hideKeys?: boolean; notesNow?: boolean; noStart?: boolean; exportWith?: Partial<ExportUse>; fileLink?: 'yes' | 'no' }
const exportUse = (kind: CardKind): 'gpu' | 'cpu' => settings.exportWith?.[kind] ?? (process.env.VEDIT_TEST ? 'cpu' : CARD_BY_DEFAULT[kind])
const picked = (v: unknown): 'gpu' | 'cpu' | undefined => (v === 'gpu' || v === 'cpu' ? v : undefined)
function readSettings(): Settings {
  try {
    const s = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
    return { aiHelper: s.aiHelper === 'claude' || s.aiHelper === 'codex' ? s.aiHelper : 'off', ...(s.hideKeys === true ? { hideKeys: true } : {}), ...(s.notesNow === true ? { notesNow: true } : {}), ...(s.noStart === true ? { noStart: true } : {}), ...(s.fileLink === 'yes' || s.fileLink === 'no' ? { fileLink: s.fileLink } : {}), ...(picked(s.exportWith?.h264) || picked(s.exportWith?.hevc) ? { exportWith: { ...(picked(s.exportWith.h264) ? { h264: picked(s.exportWith.h264) } : {}), ...(picked(s.exportWith.hevc) ? { hevc: picked(s.exportWith.hevc) } : {}) } } : {}) }
  } catch {
    return { aiHelper: 'off' }
  }
}
function writeSettings(): void {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
}
let settings: Settings = { aiHelper: 'off' }

// ---- The start screen (shared/start.ts): the projects opened or saved lately, newest first.
// Kept in this Windows user's data folder, NEVER in "user" next to the program: that folder
// travels with the editor, and a list of where someone's projects are must not.
const recentFile = () => path.join(app.getPath('userData'), 'recent.json')
function readRecent(): RecentProject[] {
  try {
    const v = JSON.parse(fs.readFileSync(recentFile(), 'utf8'))
    if (!Array.isArray(v)) return []
    return v
      .filter((r) => r && typeof r.file === 'string' && r.file)
      .map((r) => ({ file: String(r.file), name: String(r.name || path.basename(r.file, '.vedit')), at: String(r.at || '') }))
      .slice(0, MAX_RECENT)
  } catch {
    return []
  }
}
function writeRecent(list: RecentProject[]): void {
  try {
    fs.mkdirSync(path.dirname(recentFile()), { recursive: true })
    fs.writeFileSync(recentFile(), JSON.stringify(list.map(({ file, name, at }) => ({ file, name, at })), null, 2))
  } catch {
    // (a list that cannot be written is not worth stopping a save for)
  }
}
// opened: always goes to the top with today's date. saved: only when it is not there already
// (Live sync saves after every edit).
function noteRecent(file: string, name: string, opened: boolean): void {
  const list = readRecent()
  if (!opened && list[0]?.file === file && list[0].name === name) return
  writeRecent(withRecent(list, file, name, new Date().toISOString()))
}
// Is a project's file gone? A drive that does not answer (a network place that is switched off)
// must not hold the start screen up: after a second and a half the file counts as there, and
// opening it then says what is wrong.
const gone = (file: string): Promise<boolean> =>
  Promise.race([
    fs.promises.access(file).then(
      () => false,
      () => true
    ),
    new Promise<boolean>((r) => setTimeout(() => r(false), 1500))
  ])
async function startInfo(): Promise<StartInfo> {
  const list = readRecent()
  const missing = await Promise.all(list.map((r) => gone(r.file)))
  return { atStart: !settings.noStart, version: app.getVersion(), home: homePage(), recent: list.map((r, i) => (missing[i] ? { ...r, missing: true } : r)), link: await fileLink() }
}
// Where the editor lives: "homepage" in the package.json the editor runs from (make-app writes
// it into a packaged copy). Help's "About this editor" names it and can open it. The page never
// hands an address over: main opens this one address or nothing.
function homePage(): string {
  try {
    const home = String(JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8')).homepage || '').replace(/\/+$/, '')
    return /^https:\/\/[^\s/]+\/\S+$/.test(home) ? home : ''
  } catch {
    return ''
  }
}
// Project files and Windows (filetype.ts). The start screen asks ONCE, and only while nothing is
// set; a test copy never asks unless a suite says so (its entry is one of its own, see there).
let testLink = false
async function fileLink(): Promise<FileLink> {
  const can = process.platform === 'win32'
  const now = can ? await linkState() : { state: 'none' as const }
  const answer = settings.fileLink ?? null
  return { can, ...now, answer, ask: can && !answer && now.state === 'none' && !now.elsewhere && (!process.env.VEDIT_TEST || testLink) }
}
async function answerFileLink(on: boolean): Promise<FileLink & { done: boolean }> {
  const done = await setLink(on)
  settings = { ...settings, fileLink: on ? 'yes' : 'no' }
  writeSettings()
  return { ...(await fileLink()), done }
}
let pageLoads = 0 // how often the window's page has started (the first time may come with a project to open)
let testStart = false // a test copy shows the start screen like any other copy (it does not by itself: suites click on the editor)
let bridge: Bridge | null = null
let running: { kind: AgentKind; cancel: () => void } | null = null
const agentTotals = { runs: 0, tokens: 0 }
let needsLogin: AgentKind | null = null

const page = (code: string) => win?.webContents.executeJavaScript(code).catch(() => {})
const feed = (kind: string, text: string) => page(`window.__vedit.activity(${JSON.stringify(kind)}, ${JSON.stringify(text)})`)
function agentState() {
  return {
    helper: settings.aiHelper,
    send: settings.notesNow ? ('now' as const) : ('hold' as const),
    available: { claude: !!findAgent('claude'), codex: !!findAgent('codex') },
    busy: running?.kind ?? null,
    needsLogin,
    runs: agentTotals.runs,
    tokens: agentTotals.tokens
  }
}
const pushAgentState = () => page(`window.__vedit.agent(${JSON.stringify(agentState())})`)

// Called when the user saved a note and no chat is watching for it.
async function handleNotes(): Promise<void> {
  const kind = settings.aiHelper
  if (kind === 'off' || running || !bridge || !win) return
  const exe = findAgent(kind)
  if (!exe) {
    feed('ai', `${AGENT_NAMES[kind]} was not found on this computer, so the note is waiting. Install it, or pick the other AI in this panel.`)
    // (nobody took them: the page shows them as waiting again, with Send notes)
    page(`window.__vedit.notesBack(${JSON.stringify(bridge.takeNotes())})`)
    return
  }
  const ids = bridge.takeNotes()
  const state = await win.webContents.executeJavaScript('window.__vedit.getState()').catch(() => null)
  const notes = ((state?.project?.notes || []) as { id: string; time: number; text: string; resolved: boolean }[]).filter(
    (n) => ids.includes(n.id) && !n.resolved
  )
  page(`window.__vedit.notesSent(${JSON.stringify(ids)})`)
  if (!notes.length) return
  const run = runAgent(kind, exe, notePrompt(notes, cleanRules(readRules())))
  running = { kind, cancel: run.cancel }
  pushAgentState()
  feed('note', `Sent ${notes.length === 1 ? 'your note' : `${notes.length} notes`} to ${AGENT_NAMES[kind]}. It is starting up…`)
  const result = await run.done
  running = null
  if (result.ok) agentTotals.runs++
  agentTotals.tokens += result.tokens
  const used = result.tokens ? ` (${result.tokens.toLocaleString('en-US')} tokens)` : ''
  if (result.ok) {
    needsLogin = null
    feed('ai', `${AGENT_NAMES[kind]} finished${used}: ${result.text.slice(0, 500)}`)
  } else if (result.needsLogin) {
    needsLogin = kind
    feed('ai', `${AGENT_NAMES[kind]} is not signed in yet, so it could not start. Use "Sign in" at the top of this panel (one time), then send the note again.`)
  } else {
    feed('ai', `${AGENT_NAMES[kind]} stopped${used}: ${result.text.slice(0, 500)}`)
  }
  pushAgentState()
  if (bridge.pendingNotes()) handleNotes() // notes left while it was busy
}

const watcher = new ProjectWatcher((file, before) => {
  noteOutside(file, before) // (what the project was before this change from outside stays in its version history)
  win?.webContents.send('project:external-change', file)
})

const MEDIA_FILTERS = [
  { name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'mxf', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'png', 'jpg', 'jpeg', 'webp', 'gif'] },
  { name: 'All files', extensions: ['*'] }
]
const PROJECT_FILTERS = [{ name: `${PRODUCT} project`, extensions: ['vedit'] }]

// the editor's icon, as the built page carries it (src/renderer/public/icon.ico; the drawing is
// packaging/icon/mark.cjs)
const ICON = path.join(__dirname, '../renderer/icon.ico')

function createWindow(): void {
  win = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#141a24',
    title: PRODUCT,
    // (the editor's own icon on the window and the taskbar. A packaged copy carries it in its
    // program file as well; a copy run from the source folder would show Electron's without this.)
    ...(fs.existsSync(ICON) ? { icon: ICON } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      additionalArguments: process.env.VEDIT_TEST ? ['--vedit-test'] : [], // (the page asks: window.api.isTest)
      backgroundThrottling: false // keep drawing when the window is behind others, so the AI's pictures are current
    }
  })
  Menu.setApplicationMenu(null)

  win.on('close', async (e) => {
    if (forceClose || !win) return
    e.preventDefault()
    const dirty = await win.webContents.executeJavaScript('window.__vedit?.getState().dirty').catch(() => false)
    if (!dirty) {
      clearRecovery()
      forceClose = true
      win.close()
      return
    }
    // (a test copy can answer the question itself, so closing can be tested without a person)
    const preset = process.env.VEDIT_TEST && process.env.VEDIT_TEST_CLOSE ? Number(process.env.VEDIT_TEST_CLOSE) : null
    const { response } =
      preset !== null
        ? { response: preset }
        : await dialog.showMessageBox(win, {
            type: 'question',
            buttons: ['Save', "Don't save", 'Cancel'],
            defaultId: 0,
            cancelId: 2,
            message: 'Save changes to this project before closing?'
          })
    if (response === 2) return
    if (response === 0) {
      const saved = await win.webContents.executeJavaScript('window.__vedit.run("save")').catch(() => false)
      if (!saved) return
    }
    // "Don't save" on a project that was never saved to a file would lose it for good, so that one is
    // kept as a backup and offered once at the next start. Everything else: nothing to recover.
    const neverSaved = response === 1 && (await win.webContents.executeJavaScript('window.__vedit.getState().file === null').catch(() => false))
    if (neverSaved) {
      try {
        const kept = JSON.parse(fs.readFileSync(recoveryFile(), 'utf8'))
        fs.writeFileSync(recoveryFile(), JSON.stringify({ ...kept, closedUnsaved: true }), 'utf8')
      } catch {
        /* no copy yet (the project was only just started) */
      }
    } else clearRecovery()
    forceClose = true
    win.close()
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function registerIpc(): void {
  // A test copy never opens the real "Import media" window (nothing could close it again): a test
  // says beforehand which files the next one "chooses" (window.api.testImport), and asks afterwards
  // how often the window was asked for.
  let testPick: string[] | null = null
  let testAsked = 0
  if (process.env.VEDIT_TEST)
    ipcMain.handle('media:testImport', (_e, paths?: string[]) => {
      if (Array.isArray(paths)) testPick = paths
      return testAsked
    })
  ipcMain.handle('media:import', async () => {
    if (process.env.VEDIT_TEST) {
      testAsked++
      const paths = testPick || []
      testPick = null
      return probeMany(paths)
    }
    const r = await dialog.showOpenDialog(win!, { title: 'Import media', properties: ['openFile', 'multiSelections'], filters: MEDIA_FILTERS })
    if (r.canceled) return []
    return probeMany(r.filePaths)
  })
  ipcMain.handle('media:probe', (_e, paths: string[]) => probeMany(paths))
  ipcMain.handle('media:expand', (_e, paths: string[]) => expandDropped(paths))
  // thumbnails and waveforms for the timeline, and a quick picture for the Media list
  ipcMain.handle('media:visuals', (_e, req: VisualsRequest) => mediaVisuals(req))
  ipcMain.handle('media:poster', (_e, req: VisualsRequest) => mediaPoster(req))

  ipcMain.handle('project:open', async (_e, file?: string) => {
    if (!file) {
      const r = await dialog.showOpenDialog(win!, { title: 'Open project', properties: ['openFile'], filters: PROJECT_FILTERS })
      if (r.canceled) return null
      file = r.filePaths[0]
    }
    const { project, missing } = await readProject(file)
    if (watcher.current && watcher.current !== file) noteClosed(watcher.current, watcher.lastWritten) // (the project that was open before)
    watcher.lastWritten = serialize(project, file)
    watcher.watch(file)
    noteOpened(file, watcher.lastWritten)
    app.addRecentDocument(file)
    noteRecent(file, project.name, true)
    return { file, project, missing }
  })

  ipcMain.handle('project:reload', async (_e, file: string) => readProject(file))
  // the window started a new, empty project: the file that was open is not open any more
  ipcMain.handle('project:closed', () => {
    noteClosed(watcher.current, watcher.lastWritten) // (its last saved state stays in its version history)
    watcher.watch(null)
    watcher.lastWritten = ''
  })

  ipcMain.handle('project:save', async (_e, project: Project, file: string | null, saveAs: boolean) => {
    if (!file || saveAs) {
      const r = await dialog.showSaveDialog(win!, {
        title: 'Save project',
        defaultPath: file || `${project.name}.vedit`,
        filters: PROJECT_FILTERS
      })
      if (r.canceled || !r.filePath) return null
      file = r.filePath
    }
    if (watcher.current && watcher.current !== file) noteClosed(watcher.current, watcher.lastWritten) // (saved under another name: the old file's last state is kept)
    await watcher.write(file, serialize(project, file))
    watcher.watch(file)
    noteRecent(file, project.name, false)
    return file
  })

  ipcMain.handle('media:exists', async (_e, paths: string[]) => {
    const fs = await import('node:fs')
    return paths.map((p) => fs.existsSync(p))
  })

  ipcMain.handle('dialog:pickFolder', async (_e, title: string) => {
    const r = await dialog.showOpenDialog(win!, { title, properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle('relink:search', (_e, folder: string, wanted: { mediaId: string; name: string; size?: number }[]) =>
    searchForMedia(folder, wanted)
  )

  ipcMain.handle('relink:pickFile', async (_e, name: string) => {
    const r = await dialog.showOpenDialog(win!, { title: `Locate ${name}`, properties: ['openFile'], filters: MEDIA_FILTERS })
    if (r.canceled) return null
    return (await probeMany([r.filePaths[0]]))[0] || null
  })

  ipcMain.handle('project:package', async (_e, project: Project, includeUnused: boolean, destDir?: string, sourceFile?: string | null) => {
    if (!destDir) {
      const dest = await dialog.showOpenDialog(win!, {
        title: 'Choose where to put the packaged project (e.g. your USB drive)',
        properties: ['openDirectory', 'createDirectory']
      })
      if (dest.canceled) return null
      destDir = dest.filePaths[0]
    }
    return packageProject(project, destDir, includeUnused, (p) => win?.webContents.send('package:progress', p), sourceFile || null)
  })

  ipcMain.handle('export:pickPath', async (_e, suggested: string, ext = 'mp4') => {
    const kinds: Record<string, string> = { mp4: 'MP4 video', mov: 'QuickTime movie', wav: 'WAV sound', mp3: 'MP3 sound', srt: 'Captions (SubRip)', vtt: 'Captions (WebVTT)', txt: 'Text', xml: 'Timeline for Premiere / DaVinci (Final Cut XML)' }
    const r = await dialog.showSaveDialog(win!, { title: 'Export', defaultPath: suggested, filters: [{ name: kinds[ext] || 'File', extensions: [ext] }] })
    return r.canceled ? null : r.filePath
  })
  ipcMain.handle('exportPresets:get', () => readExportPresets())
  ipcMain.handle('exportPresets:set', (_e, list: unknown[]) => writeExportPresets(list))
  ipcMain.handle('videoStyles:get', () => readVideoStyles())
  ipcMain.handle('videoStyles:set', (_e, list: unknown[]) => writeVideoStyles(list))
  ipcMain.handle('rules:get', () => readRules())
  ipcMain.handle('rules:set', (_e, list: unknown[]) => writeRules(list))
  ipcMain.handle('templates:get', () => readTemplates())
  ipcMain.handle('templates:set', (_e, list: unknown[]) => writeTemplates(list))
  // LUT files: the library of ready-made looks (see luts.ts)
  ipcMain.handle('luts:list', () => listLuts().map(({ name, where, size }) => ({ name, where, size })))
  ipcMain.handle('luts:read', (_e, name: string) => readLut(name))
  ipcMain.handle('luts:remove', (_e, name: string) => removeLut(name))
  ipcMain.handle('luts:save', (_e, name: string, text: string, replace?: boolean) => saveLut(String(name || ''), String(text || ''), !!replace))
  ipcMain.handle('luts:add', async (_e, file?: string) => {
    if (!file) {
      const r = await dialog.showOpenDialog(win!, { title: 'Add a LUT file', properties: ['openFile', 'multiSelections'], filters: [{ name: 'LUT files', extensions: ['cube'] }] })
      if (r.canceled) return []
      return r.filePaths.map((f) => addLut(f))
    }
    return [addLut(file)]
  })
  ipcMain.handle('guides:get', () => readGuides())
  ipcMain.handle('guides:set', (_e, list: unknown[]) => writeGuides(list))
  // the captions as a file of their own (.srt, .vtt) or as plain text: only those three kinds can be written this way
  ipcMain.handle('captions:write', async (_e, file: string, text: string) => {
    if (!/\.(srt|vtt|txt)$/i.test(String(file))) throw new Error('A captions file ends in .srt, .vtt or .txt.')
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, text, 'utf8')
    return file
  })

  // the timeline as a file for another editor (shared/timeline-xml.ts): only .xml can be written this way
  ipcMain.handle('timeline:write', async (_e, file: string, text: string) => {
    if (!/\.xml$/i.test(String(file))) throw new Error('A timeline file for another editor ends in .xml.')
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, text, 'utf8')
    return file
  })

  // version history (see history.ts)
  ipcMain.handle('history:list', (_e, file: string) => listVersions(file))
  ipcMain.handle('history:add', (_e, file: string, project: Project, o?: { why?: VersionWhy; name?: string; at?: number }) =>
    addProjectVersion(file, project, o?.why === 'before' ? 'before' : 'kept', o?.name, process.env.VEDIT_TEST ? o?.at : undefined)
  )
  ipcMain.handle('history:read', (_e, file: string, id: string) => readVersion(file, id))
  ipcMain.handle('history:name', (_e, file: string, id: string, name: string) => nameVersion(file, id, name))
  ipcMain.handle('history:delete', (_e, file: string, id: string) => deleteVersion(file, id))
  if (process.env.VEDIT_TEST) ipcMain.handle('history:pace', (_e, seconds: number) => setHistoryPace(seconds))
  ipcMain.handle(
    'export:run',
    (_e, project: Project, outputPath: string, range?: ExportRange | null, textImages?: Record<string, TextPicture>, captionLayer?: CaptionLayer | null, loudness?: number | null, output?: ExportOutput) => {
      // A line for the window while the export waits or says who makes the file. Once one was
      // shown, the export also says how it ended, so the status line never stays on "Exporting…".
      let said = false
      const note = (text: string) => {
        said = true
        win?.webContents.send('export:note', text)
      }
      return runExport(project, { outputPath, crf: 18, range: range || null, textImages, captionLayer, loudness: loudness ?? null, output, encoder: output?.encoder === 'gpu' || output?.encoder === 'cpu' ? output.encoder : exportUse(output?.format === 'hevc' ? 'hevc' : 'h264') }, (f) => win?.webContents.send('export:progress', f), note).then(
        (r) => {
          if (said) note(`Exported "${path.basename(r.outputPath)}"${r.encoder?.fellBack ? `. ${encodedByText(r.encoder)}` : r.encoder?.used === 'gpu' ? ` with the graphics card (${r.encoder.name}).` : '.'}`)
          return r
        },
        (e) => {
          if (said) note(/Export canceled/.test(String(e?.message || e)) ? 'Export stopped.' : 'The export did not finish.')
          throw e
        }
      )
    }
  )
  // how loud a piece of a file is, and how loud the whole mix would export
  ipcMain.handle('audio:measureFile', (_e, file: string, start: number, duration: number, channels?: string | null) => measureFile(file, start, duration, channels))
  ipcMain.handle('audio:channels', (_e, file: string) => audioChannels(file))
  // how much the picture changes from frame to frame over a stretch of a file (for "Cut at scene changes")
  ipcMain.handle('scenes:changes', (_e, file: string, start: number, length: number) => sceneChanges(file, start, length))
  // heavy footage: how heavy a file is to edit with, and its lighter copy ("proxy") for the preview
  ipcMain.handle('media:weight', (_e, file: string) => mediaWeight(file))
  ipcMain.handle('media:proxy', (_e, file: string) => ensureProxy(file, (fraction) => win?.webContents.send('media:proxyProgress', { file, fraction })))
  // a clip that plays backwards: the backwards copy of the stretch it uses (see reverse.ts)
  ipcMain.handle('media:reverse', async (_e, key: string, file: string, from: number, to: number, kind: ReverseKind, denoise: string) => {
    const r = await ensureReversed(file, from, to, kind === 'sound' ? 'sound' : 'view', (denoise || '') as DenoiseLevel | '', (fraction) => win?.webContents.send('media:reverseProgress', { key, fraction }))
    return { path: r.path, seconds: r.seconds }
  })
  // stabilizing: the steadied copy of a stretch of a file for the preview (see stabilize.ts)
  ipcMain.handle('media:stabilize', async (_e, key: string, file: string, from: number, to: number, level: StabilizeLevel, ref: number | null, fps: number) => {
    const r = await ensureStable(file, from, to, level, ref, fps, (fraction) => win?.webContents.send('media:stableProgress', { key, fraction }))
    return { path: r.copy, start: r.start, zoom: r.zoom }
  })
  // noise reduction: the cleaned copy of a file's sound (made in the background, kept in the app's cache)
  ipcMain.handle('audio:clean', (_e, file: string, level: DenoiseLevel) => ensureClean(file, level, (fraction) => win?.webContents.send('audio:cleanProgress', { file, level, fraction })))
  ipcMain.handle('audio:measureMix', (_e, project: Project, range?: ExportRange | null) => measureMix(project, range || null))

  // speech to text for captions (runs on this computer)
  ipcMain.handle('speech:engine', () => {
    const e = speechEngine()
    return e ? { ok: true, model: e.modelName, folder: whisperDir() } : { ok: false, model: '', folder: whisperDir() }
  })
  ipcMain.handle('speech:transcribe', (_e, mediaId: string, mediaPath: string, vocab: string) =>
    transcribe(mediaPath, vocab || '', (fraction) => win?.webContents.send('speech:progress', { mediaId, fraction }))
  )
  ipcMain.handle('speech:cancel', () => cancelTranscribe())

  // Font family names installed on this computer, for the text controls.
  let fontCache: string[] | null = null
  ipcMain.handle('fonts:list', async () => {
    if (fontCache) return fontCache
    if (process.platform !== 'win32') return (fontCache = [])
    const { execFile } = await import('node:child_process')
    const cmd = 'Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }'
    return new Promise<string[]>((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 15000 }, (err, out) => {
        fontCache = err ? [] : [...new Set(out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))]
        resolve(fontCache)
      })
    })
  })

  ipcMain.handle('note:saveImage', async (_e, projectFile: string, noteId: string, dataUrl: string) => {
    const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl)
    if (!m) return null
    const dir = path.join(path.dirname(projectFile), 'Notes')
    await fs.promises.mkdir(dir, { recursive: true })
    const name = `${noteId.replace(/[^A-Za-z0-9_-]/g, '_')}.${m[1] === 'png' ? 'png' : 'jpg'}`
    await fs.promises.writeFile(path.join(dir, name), Buffer.from(m[2], 'base64'))
    return `Notes/${name}`
  })

  ipcMain.handle('note:capture', async (_e, projectFile: string, noteId: string, rect: { x: number; y: number; width: number; height: number }) => {
    if (!win) return null
    const r = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
    if (r.width < 2 || r.height < 2) return null
    const img = await win.webContents.capturePage(r)
    const dir = path.join(path.dirname(projectFile), 'Notes')
    await fs.promises.mkdir(dir, { recursive: true })
    const name = `${noteId.replace(/[^A-Za-z0-9_-]/g, '_')}.png`
    await fs.promises.writeFile(path.join(dir, name), img.toPNG())
    return `Notes/${name}`
  })
  ipcMain.handle('export:cancel', () => cancelExport())
  // the graphics cards that can make an export's video file here (found by trying them), and what the owner chose
  const useNow = (): ExportUse => ({ h264: exportUse('h264'), hevc: exportUse('hevc') })
  ipcMain.handle('export:cards', async (_e, again?: boolean) => ({ cards: await cardNames(!!again), use: useNow() }))
  // (use: null = as if the owner had never chosen for this kind of file)
  ipcMain.handle('export:setUse', (_e, kind: CardKind, use: 'gpu' | 'cpu' | null) => {
    if (kind !== 'h264' && kind !== 'hevc') return useNow()
    const { exportWith: was, ...rest } = settings
    const next: Partial<ExportUse> = { ...was }
    if (picked(use)) next[kind] = picked(use)
    else delete next[kind]
    settings = Object.keys(next).length ? { ...rest, exportWith: next } : rest
    writeSettings()
    return useNow()
  })
  if (process.env.VEDIT_TEST) ipcMain.handle('export:testCards', (_e, mode: 'real' | 'none' | 'broken') => pretendCards(mode))
  // Sequences used inside the one being exported are made into video files first; they go here.
  // Old ones are cleared as new ones are asked for, and all of them when the editor closes.
  const nestDir = path.join(app.getPath('temp'), `vedit-nests-${process.pid}`)
  ipcMain.handle('export:nestPath', (_e, id: string) => {
    fs.mkdirSync(nestDir, { recursive: true })
    for (const name of fs.readdirSync(nestDir)) {
      try {
        const file = path.join(nestDir, name)
        if (Date.now() - fs.statSync(file).mtimeMs > 2 * 3600 * 1000) fs.rmSync(file, { force: true })
      } catch {
        /* in use: left for next time */
      }
    }
    return path.join(nestDir, `${String(id).replace(/[^A-Za-z0-9_-]/g, '_')}_${Date.now()}.mp4`)
  })
  app.on('will-quit', () => {
    stopProxies() // (a lighter copy that is half made is given up; it is made again next time)
    stopStable()
    stopReverse()
    noteClosed(watcher.current, watcher.lastWritten) // (the project's last saved state stays in its version history)
    try {
      fs.rmSync(nestDir, { recursive: true, force: true })
    } catch {
      /* nothing to clear */
    }
  })

  ipcMain.handle('agent:get', () => agentState())
  // (a test copy only: behave as on a PC where neither Claude Code nor Codex is installed)
  if (process.env.VEDIT_TEST)
    ipcMain.handle('agent:testHide', (_e, on: boolean) => {
      hideAgents(!!on)
      return agentState()
    })
  ipcMain.handle('agent:setHelper', (_e, kind: Helper) => {
    settings = { ...settings, aiHelper: kind === 'claude' || kind === 'codex' ? kind : 'off' }
    writeSettings()
    if (bridge?.pendingNotes()) handleNotes()
    return agentState()
  })
  // how the owner's notes go to an AI: 'now' = each one as it is saved, anything else = held until Send notes
  ipcMain.handle('agent:setSend', (_e, mode: string) => {
    const { notesNow: _was, ...rest } = settings
    settings = mode === 'now' ? { ...rest, notesNow: true } : rest
    writeSettings()
    return agentState()
  })
  ipcMain.handle('agent:stop', () => running?.cancel())
  // The start screen. Whether it is up when the window opens is asked ONCE, before the page draws
  // (so the editor does not flash up first): not when the owner switched it off, not when the
  // editor was started with a project to open, and not in a test copy unless a suite asks.
  ipcMain.on('start:atLaunch', (e) => {
    const first = pageLoads++ === 0
    e.returnValue = !settings.noStart && (!process.env.VEDIT_TEST || testStart) && !(first && startAsked)
  })
  ipcMain.handle('start:get', () => startInfo())
  ipcMain.handle('start:setShown', (_e, on: boolean) => {
    const { noStart: _was, ...rest } = settings
    settings = on ? rest : { ...rest, noStart: true }
    writeSettings()
    return !settings.noStart
  })
  // (a test copy says which page it would open and opens none)
  ipcMain.handle('home:open', () => {
    const home = homePage()
    if (home && !process.env.VEDIT_TEST) void shell.openExternal(home)
    return home
  })
  ipcMain.handle('fileLink:get', () => fileLink())
  ipcMain.handle('fileLink:set', (_e, on: boolean) => answerFileLink(!!on))
  if (process.env.VEDIT_TEST)
    ipcMain.handle('fileLink:test', (_e, o: { ask?: boolean; forget?: boolean }) => {
      if (o?.ask !== undefined) testLink = !!o.ask
      if (o?.forget) {
        const { fileLink: _was, ...rest } = settings
        settings = rest
        writeSettings()
      }
      return fileLink()
    })
  ipcMain.handle('start:forget', (_e, file: string) => {
    writeRecent(withoutRecent(readRecent(), String(file)))
    return startInfo()
  })
  if (process.env.VEDIT_TEST) {
    ipcMain.handle('start:test', (_e, on: boolean) => {
      testStart = !!on
      return testStart
    })
    // (the take-over of an earlier name's data folder, tried on folders the suite made)
    ipcMain.handle('start:testAdopt', (_e, now: string, earlier: string[]) => adoptFolder(now, earlier))
    // (place.ts, tried on folders the suite made: which place a start writes to, bringing a
    // private place home, and the note one start leaves for the next)
    ipcMain.handle('start:testInside', (_e, appData: string, packages: string) => inside(appData, privateRoots(packages)))
    ipcMain.handle('start:testJoin', (_e, real: string, priv: string) => joinFolder(real, priv))
    ipcMain.handle('start:testArrived', (_e, file: string) => arrived(file))
  }
  // whether the buttons show their keys (the tick at the top of Help)
  ipcMain.handle('ui:getShowKeys', () => !settings.hideKeys)
  ipcMain.handle('ui:setShowKeys', (_e, on: boolean) => {
    const { hideKeys: _was, ...rest } = settings
    settings = on ? rest : { ...rest, hideKeys: true }
    writeSettings()
    return !settings.hideKeys
  })
  ipcMain.handle('agent:login', (_e, kind: AgentKind) => {
    const exe = findAgent(kind)
    if (exe) shell.openPath(loginScript(kind, exe))
    needsLogin = null
    return agentState()
  })

  ipcMain.handle('recovery:save', async (_e, data: unknown) => {
    const file = recoveryFile()
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file + '.tmp', JSON.stringify(data), 'utf8')
    await fs.promises.rename(file + '.tmp', file)
  })
  ipcMain.handle('recovery:get', async () => {
    try {
      return JSON.parse(await fs.promises.readFile(recoveryFile(), 'utf8'))
    } catch {
      return null
    }
  })
  ipcMain.handle('recovery:clear', () => clearRecovery())

  // saved looks for titles and captions (kept with the editor, not in a project)
  ipcMain.handle('styles:get', () => readStyles())
  ipcMain.handle('styles:set', (_e, lib: StyleLibrary) => writeStyles(lib))
  ipcMain.handle('keys:get', () => readKeys())
  ipcMain.handle('keys:set', (_e, keys: Record<string, string[]>) => writeKeys(keys))

  ipcMain.handle('shell:showItem', (_e, p: string) => shell.showItemInFolder(p))
  ipcMain.handle('devtools:toggle', () => win?.webContents.toggleDevTools())
}

async function probeMany(paths: string[]) {
  const out = []
  for (const p of paths) {
    try {
      out.push(await probe(p))
    } catch (e) {
      console.error('probe failed', p, e)
    }
  }
  return out
}

app.whenReady().then(() => {
  if (!firstCopy) return
  handleMediaProtocol()
  settings = readSettings() // (before the window: its page asks at once whether the start screen is up)
  registerIpc()
  createWindow()
  const startFile = startAsked
  if (startFile) win?.webContents.once('did-finish-load', () => openInWindow(startFile))
  bridge = startBridge(() => win, handleNotes)
  startHistory(() => ({ file: watcher.current, text: watcher.lastWritten }))
  setLutProject(() => watcher.current)
  // The owner said yes to "a double-click on a project starts the editor": when this copy's
  // folder was moved, or another copy took the entry, put it right. (Never a test copy.)
  if (settings.fileLink === 'yes' && !process.env.VEDIT_TEST && !process.env.VEDIT_PORT)
    void linkState().then((l) => (l.state !== 'ours' ? setLink(true) : false))
})

app.on('window-all-closed', () => app.quit())
