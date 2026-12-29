import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { CaptionLayer, ExportRange, MediaItem, Project, RelinkCandidate, Transcript, StyleLibrary, TextPicture } from '../shared/project'
import type { VersionInfo } from '../main/history'
import type { FileLink, StartInfo } from '../shared/start'

export interface AgentState {
  helper: 'off' | 'claude' | 'codex' // who gets new notes
  send: 'hold' | 'now' // notes wait for "Send notes", or each goes the moment it is saved
  available: { claude: boolean; codex: boolean } // installed on this computer
  busy: null | 'claude' | 'codex' // working on a note right now
  needsLogin: null | 'claude' | 'codex'
  runs: number
  tokens: number // real tokens used by the runs the editor started
}

const api = {
  isTest: process.argv.includes('--vedit-test'), // a test copy (VEDIT_TEST): it starts with every group of settings open
  importMedia: (): Promise<MediaItem[]> => ipcRenderer.invoke('media:import'),
  // (test copies only) the files the next Import window "chooses"; returns how often it was asked for
  testImport: (paths?: string[]): Promise<number> => ipcRenderer.invoke('media:testImport', paths),
  probe: (paths: string[]): Promise<MediaItem[]> => ipcRenderer.invoke('media:probe', paths),
  expandDropped: (paths: string[]): Promise<{ files: string[]; folders: { name: string; files: string[] }[] }> => ipcRenderer.invoke('media:expand', paths),
  mediaVisuals: (req: unknown): Promise<null | { sprite?: string; tw?: number; th?: number; count?: number; step?: number; peaks?: Uint8Array; rate?: number }> =>
    ipcRenderer.invoke('media:visuals', req),
  mediaPoster: (req: unknown): Promise<string | null> => ipcRenderer.invoke('media:poster', req),
  exists: (paths: string[]): Promise<boolean[]> => ipcRenderer.invoke('media:exists', paths),
  pathForFile: (f: File): string => webUtils.getPathForFile(f),

  openProject: (file?: string): Promise<{ file: string; project: Project; missing: string[] } | null> =>
    ipcRenderer.invoke('project:open', file),
  reloadProject: (file: string): Promise<{ project: Project; missing: string[] }> => ipcRenderer.invoke('project:reload', file),
  projectClosed: (): Promise<void> => ipcRenderer.invoke('project:closed'),
  saveProject: (project: Project, file: string | null, saveAs = false): Promise<string | null> =>
    ipcRenderer.invoke('project:save', project, file, saveAs),
  onExternalChange: (cb: (file: string) => void) => {
    const h = (_: unknown, file: string) => cb(file)
    ipcRenderer.on('project:external-change', h)
    return () => { ipcRenderer.removeListener('project:external-change', h) }
  },

  pickFolder: (title: string): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder', title),
  searchForMedia: (folder: string, wanted: { mediaId: string; name: string; size?: number }[]): Promise<RelinkCandidate[]> =>
    ipcRenderer.invoke('relink:search', folder, wanted),
  locateFile: (name: string): Promise<MediaItem | null> => ipcRenderer.invoke('relink:pickFile', name),

  packageProject: (project: Project, includeUnused: boolean, dest?: string, sourceFile?: string | null) =>
    ipcRenderer.invoke('project:package', project, includeUnused, dest, sourceFile),
  onPackageProgress: (cb: (p: { file: string; done: number; total: number }) => void) => {
    const h = (_: unknown, p: { file: string; done: number; total: number }) => cb(p)
    ipcRenderer.on('package:progress', h)
    return () => { ipcRenderer.removeListener('package:progress', h) }
  },

  pickExportPath: (suggested: string, ext = 'mp4'): Promise<string | null> => ipcRenderer.invoke('export:pickPath', suggested, ext),
  getExportPresets: (): Promise<unknown[]> => ipcRenderer.invoke('exportPresets:get'),
  setExportPresets: (list: unknown[]): Promise<string> => ipcRenderer.invoke('exportPresets:set', list),
  getVideoStyles: (): Promise<unknown[]> => ipcRenderer.invoke('videoStyles:get'),
  setVideoStyles: (list: unknown[]): Promise<string> => ipcRenderer.invoke('videoStyles:set', list),
  getRules: (): Promise<unknown[]> => ipcRenderer.invoke('rules:get'),
  setRules: (list: unknown[]): Promise<string> => ipcRenderer.invoke('rules:set', list),
  getTemplates: (): Promise<unknown[]> => ipcRenderer.invoke('templates:get'),
  setTemplates: (list: unknown[]): Promise<string> => ipcRenderer.invoke('templates:set', list),
  // LUT files (ready-made looks): the library kept with the editor
  listLuts: (): Promise<{ name: string; where: 'editor' | 'project'; size: number }[]> => ipcRenderer.invoke('luts:list'),
  readLut: (name: string): Promise<{ name: string; size: number; data: Float32Array; title?: string } | null> => ipcRenderer.invoke('luts:read', name),
  addLut: (file?: string): Promise<{ name: string; size: number; already: boolean }[]> => ipcRenderer.invoke('luts:add', file),
  removeLut: (name: string): Promise<void> => ipcRenderer.invoke('luts:remove', name),
  saveLut: (name: string, text: string, replace?: boolean): Promise<{ name: string; size: number; file: string; replaced: boolean }> => ipcRenderer.invoke('luts:save', name, text, replace),
  getGuides: (): Promise<unknown[]> => ipcRenderer.invoke('guides:get'),
  setGuides: (list: unknown[]): Promise<string> => ipcRenderer.invoke('guides:set', list),
  writeCaptions: (file: string, text: string): Promise<string> => ipcRenderer.invoke('captions:write', file, text),
  writeTimeline: (file: string, text: string): Promise<string> => ipcRenderer.invoke('timeline:write', file, text),
  // version history: earlier states of the open project, kept by the editor (see main/history.ts)
  versions: (file: string): Promise<{ folder: string; versions: VersionInfo[] }> => ipcRenderer.invoke('history:list', file),
  addVersion: (file: string, project: Project, o?: { why?: 'kept' | 'before'; name?: string; at?: number }): Promise<VersionInfo | null> => ipcRenderer.invoke('history:add', file, project, o),
  readVersion: (file: string, id: string): Promise<{ info: VersionInfo; project: Project; missing: string[] }> => ipcRenderer.invoke('history:read', file, id),
  nameVersion: (file: string, id: string, name: string): Promise<VersionInfo> => ipcRenderer.invoke('history:name', file, id, name),
  deleteVersion: (file: string, id: string): Promise<number> => ipcRenderer.invoke('history:delete', file, id),
  versionPace: (seconds: number): Promise<void> => ipcRenderer.invoke('history:pace', seconds),
  runExport: (
    project: Project,
    outputPath: string,
    range?: ExportRange | null,
    textImages?: Record<string, TextPicture>,
    captionLayer?: CaptionLayer | null,
    loudness?: number | null,
    output?: import('../shared/export-presets').ExportOutput
  ): Promise<{ outputPath: string; loudness?: { before: number | null; gain: number; limited: boolean }; encoder?: import('../shared/export-presets').EncodedBy }> =>
    ipcRenderer.invoke('export:run', project, outputPath, range, textImages, captionLayer, loudness, output),
  // which graphics cards can make an export's video file on this computer, and whether the owner wants that
  exportCards: (again?: boolean): Promise<{ cards: import('../shared/export-presets').ExportCards; use: import('../shared/export-presets').ExportUse }> => ipcRenderer.invoke('export:cards', !!again),
  setExportUse: (kind: 'h264' | 'hevc', use: 'gpu' | 'cpu' | null): Promise<import('../shared/export-presets').ExportUse> => ipcRenderer.invoke('export:setUse', kind, use),
  testCards: (mode: 'real' | 'none' | 'broken'): Promise<void> => ipcRenderer.invoke('export:testCards', mode), // (test copies only)
  measureFile: (file: string, start: number, duration: number, channels?: string | null): Promise<{ lufs: number | null; peak: number | null; range?: number; sides?: [number | null, number | null] }> =>
    ipcRenderer.invoke('audio:measureFile', file, start, duration, channels || null),
  audioChannels: (file: string): Promise<number> => ipcRenderer.invoke('audio:channels', file),
  sceneChanges: (file: string, start: number, length: number): Promise<[number, number][]> => ipcRenderer.invoke('scenes:changes', file, start, length),
  mediaWeight: (file: string): Promise<import('../shared/proxy').MediaWeight> => ipcRenderer.invoke('media:weight', file),
  makeProxy: (file: string): Promise<string> => ipcRenderer.invoke('media:proxy', file),
  onProxyProgress: (cb: (p: { file: string; fraction: number }) => void) => {
    const h = (_e: unknown, p: { file: string; fraction: number }) => cb(p)
    ipcRenderer.on('media:proxyProgress', h)
    return () => { ipcRenderer.removeListener('media:proxyProgress', h) }
  },
  // a clip that plays backwards: the backwards copy of the stretch of the file it uses (kind: "view" = picture, "sound")
  reverse: (key: string, file: string, from: number, to: number, kind: string, denoise: string): Promise<{ path: string; seconds: number }> => ipcRenderer.invoke('media:reverse', key, file, from, to, kind, denoise),
  onReverseProgress: (cb: (p: { key: string; fraction: number }) => void) => {
    const h = (_e: unknown, p: { key: string; fraction: number }) => cb(p)
    ipcRenderer.on('media:reverseProgress', h)
    return () => { ipcRenderer.removeListener('media:reverseProgress', h) }
  },
  // stabilizing: the steadied copy of a stretch of a file (key: the window's own name for this piece of work)
  stabilize: (key: string, file: string, from: number, to: number, level: string, ref: number | null, fps: number): Promise<{ path: string; start: number; zoom: number }> =>
    ipcRenderer.invoke('media:stabilize', key, file, from, to, level, ref, fps),
  onStableProgress: (cb: (p: { key: string; fraction: number }) => void) => {
    const h = (_e: unknown, p: { key: string; fraction: number }) => cb(p)
    ipcRenderer.on('media:stableProgress', h)
    return () => { ipcRenderer.removeListener('media:stableProgress', h) }
  },
  cleanSound: (file: string, level: string): Promise<string> => ipcRenderer.invoke('audio:clean', file, level),
  onCleanProgress: (cb: (p: { file: string; level: string; fraction: number }) => void) => {
    const h = (_e: unknown, p: { file: string; level: string; fraction: number }) => cb(p)
    ipcRenderer.on('audio:cleanProgress', h)
    return () => { ipcRenderer.removeListener('audio:cleanProgress', h) }
  },
  measureMix: (project: Project, range?: ExportRange | null): Promise<{ lufs: number | null; peak: number | null; range?: number; seconds: number }> =>
    ipcRenderer.invoke('audio:measureMix', project, range),
  speechEngine: (): Promise<{ ok: boolean; model: string; folder: string }> => ipcRenderer.invoke('speech:engine'),
  transcribe: (mediaId: string, mediaPath: string, vocab: string): Promise<Transcript> => ipcRenderer.invoke('speech:transcribe', mediaId, mediaPath, vocab),
  cancelTranscribe: () => ipcRenderer.invoke('speech:cancel'),
  onSpeechProgress: (cb: (p: { mediaId: string; fraction: number }) => void) => {
    const h = (_: unknown, p: { mediaId: string; fraction: number }) => cb(p)
    ipcRenderer.on('speech:progress', h)
    return () => { ipcRenderer.removeListener('speech:progress', h) }
  },
  listFonts: (): Promise<string[]> => ipcRenderer.invoke('fonts:list'),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  nestPath: (id: string): Promise<string> => ipcRenderer.invoke('export:nestPath', id),
  // a line for the status bar while an export waits for something (a clip being turned round)
  onExportNote: (cb: (text: string) => void) => {
    const h = (_: unknown, text: string) => cb(String(text || ''))
    ipcRenderer.on('export:note', h)
    return () => { ipcRenderer.removeListener('export:note', h) }
  },
  onExportProgress: (cb: (f: number) => void) => {
    const h = (_: unknown, f: number) => cb(f)
    ipcRenderer.on('export:progress', h)
    return () => { ipcRenderer.removeListener('export:progress', h) }
  },

  // Saves a picture of part of the window (the frame with the circle) next to the project; returns its relative path.
  captureNote: (projectFile: string, noteId: string, rect: { x: number; y: number; width: number; height: number }): Promise<string | null> =>
    ipcRenderer.invoke('note:capture', projectFile, noteId, rect),
  saveNoteImage: (projectFile: string, noteId: string, dataUrl: string): Promise<string | null> =>
    ipcRenderer.invoke('note:saveImage', projectFile, noteId, dataUrl),
  // Hands notes to an AI that is watching for them (or queues them for when one starts watching).
  sendNotes: (ids: string[]) => ipcRenderer.send('notes:send', ids),
  answerQuestion: (id: string, answer: string) => ipcRenderer.send('ask:answer', id, answer),

  getAgent: (): Promise<AgentState> => ipcRenderer.invoke('agent:get'),
  // the start screen (shared/start.ts)
  startAtLaunch: ipcRenderer.sendSync('start:atLaunch') === true, // it is up when the window opens (asked once, before the page draws)
  getStart: (): Promise<StartInfo> => ipcRenderer.invoke('start:get'), // the projects opened lately, the version, the owner's choice
  setStartShown: (on: boolean): Promise<boolean> => ipcRenderer.invoke('start:setShown', on),
  forgetRecent: (file: string): Promise<StartInfo> => ipcRenderer.invoke('start:forget', file), // (off the list; the file stays)
  openHome: (): Promise<string> => ipcRenderer.invoke('home:open'), // the editor's own page, in the browser (Help, "About this editor")
  // project files and Windows: does a double-click on a project start the editor (main/filetype.ts)
  getFileLink: (): Promise<FileLink> => ipcRenderer.invoke('fileLink:get'),
  setFileLink: (on: boolean): Promise<FileLink & { done: boolean }> => ipcRenderer.invoke('fileLink:set', on),
  testFileLink: (o: { ask?: boolean; forget?: boolean }): Promise<FileLink> => ipcRenderer.invoke('fileLink:test', o), // (test copies only)
  testStart: (on: boolean): Promise<boolean> => ipcRenderer.invoke('start:test', on), // (test copies only: come up like any other copy)
  testAdopt: (now: string, earlier: string[]): Promise<string | null> => ipcRenderer.invoke('start:testAdopt', now, earlier), // (test copies only)
  // (test copies only: place.ts on folders a suite made)
  testInside: (appData: string, packages: string): Promise<string | null> => ipcRenderer.invoke('start:testInside', appData, packages),
  testJoin: (real: string, priv: string): Promise<{ from: string; kept: 'private' | 'real'; moved: number; merged: number; aside: number } | null> =>
    ipcRenderer.invoke('start:testJoin', real, priv),
  testArrived: (file: string): Promise<{ open: string | null } | null> => ipcRenderer.invoke('start:testArrived', file),
  getShowKeys: (): Promise<boolean> => ipcRenderer.invoke('ui:getShowKeys'),
  setShowKeys: (on: boolean): Promise<boolean> => ipcRenderer.invoke('ui:setShowKeys', on),
  testNoAi: (on: boolean): Promise<AgentState> => ipcRenderer.invoke('agent:testHide', on), // (test copies only)
  setAiHelper: (kind: 'off' | 'claude' | 'codex'): Promise<AgentState> => ipcRenderer.invoke('agent:setHelper', kind),
  setNoteSending: (mode: 'hold' | 'now'): Promise<AgentState> => ipcRenderer.invoke('agent:setSend', mode),
  stopAgent: () => ipcRenderer.invoke('agent:stop'),
  agentLogin: (kind: 'claude' | 'codex'): Promise<AgentState> => ipcRenderer.invoke('agent:login', kind),

  saveRecovery: (data: { file: string | null; project: Project; savedAt: number }) => ipcRenderer.invoke('recovery:save', data),
  getRecovery: (): Promise<{ file: string | null; project: Project; savedAt: number; closedUnsaved?: boolean } | null> => ipcRenderer.invoke('recovery:get'),
  getStyles: (): Promise<StyleLibrary> => ipcRenderer.invoke('styles:get'),
  setStyles: (lib: StyleLibrary): Promise<string> => ipcRenderer.invoke('styles:set', lib),
  getKeys: (): Promise<Record<string, string[]>> => ipcRenderer.invoke('keys:get'),
  setKeys: (keys: Record<string, string[]>): Promise<string> => ipcRenderer.invoke('keys:set', keys),
  clearRecovery: () => ipcRenderer.invoke('recovery:clear'),

  showItem: (p: string) => ipcRenderer.invoke('shell:showItem', p),
  toggleDevTools: () => ipcRenderer.invoke('devtools:toggle')
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
