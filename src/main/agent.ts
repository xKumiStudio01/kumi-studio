import { ChildProcess, execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import { toolsDir, workDir } from './paths'
import { Rule, rulesText } from '../shared/rules'
import { PRODUCT } from '../shared/product'

// The editor's own AI helper. When the user saves a note and no chat is watching, the editor
// starts Claude Code or Codex itself (their command-line programs, in the background), hands it
// the note, and the AI works on the open project through the vedit tools (tools/vedit-mcp.mjs).
// So a note gets picked up at any time, with no chat window open.
export type AgentKind = 'claude' | 'codex'
export const AGENT_NAMES: Record<AgentKind, string> = { claude: 'Claude Code', codex: 'Codex' }

export interface AgentResult {
  ok: boolean
  text: string // the AI's closing sentence, or the error
  tokens: number // tokens reported by the program, without cached re-reads (0 if unknown)
  needsLogin: boolean
}

const exists = (p: string) => {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}
const subdirs = (dir: string): string[] => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(dir, d.name))
  } catch {
    return []
  }
}
const newest = (files: string[]): string | null =>
  files
    .filter(exists)
    .map((f) => ({ f, t: fs.statSync(f).mtimeMs }))
    .sort((a, b) => b.t - a.t)[0]?.f || null

function onPath(name: string): string | null {
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    return (process.platform === 'win32' ? lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) : lines[0]) || null
  } catch {
    return null
  }
}

// Where the program is on this computer: a normal install first, then the copy that comes with
// the Claude / Codex desktop app.
// (tests: a test copy can be told to behave as on a PC with neither program, see noai-test)
let hidden = false
export const hideAgents = (on: boolean): void => {
  hidden = on
}
export function findAgent(kind: AgentKind): string | null {
  if (hidden) return null
  const home = os.homedir()
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
  if (kind === 'claude') {
    const fixed = [path.join(home, '.local', 'bin', 'claude.exe'), path.join(home, '.local', 'bin', 'claude'), path.join(roaming, 'npm', 'claude.cmd')]
    const bundled = subdirs(path.join(local, 'Claude-Data'))
      .flatMap((d) => subdirs(path.join(d, 'claude-code')))
      .flatMap(subdirs)
      .map((d) => path.join(d, 'claude.exe'))
    return onPath('claude') || fixed.find(exists) || newest(bundled)
  }
  const fixed = [path.join(roaming, 'npm', 'codex.cmd')]
  const bundled = subdirs(path.join(local, 'OpenAI', 'Codex', 'bin')).map((d) => path.join(d, 'codex.exe'))
  return onPath('codex') || fixed.find(exists) || newest(bundled)
}

const mcpScript = () => path.join(toolsDir(), 'vedit-mcp.mjs')
// The tools run on the editor's own runtime, so Node.js does not have to be installed.
const mcpEnv = (): Record<string, string> => ({
  ELECTRON_RUN_AS_NODE: '1',
  ...(process.env.VEDIT_PORT ? { VEDIT_PORT: process.env.VEDIT_PORT } : {})
})

function buildArgs(kind: AgentKind): string[] {
  if (kind === 'claude') {
    const cfg = path.join(app.getPath('userData'), 'agent-mcp.json')
    fs.mkdirSync(path.dirname(cfg), { recursive: true })
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { vedit: { command: process.execPath, args: [mcpScript()], env: mcpEnv() } } }, null, 2))
    // Only the editor's tools are allowed: it cannot run commands or edit files on the computer.
    return ['-p', '--output-format', 'stream-json', '--verbose', '--mcp-config', cfg, '--strict-mcp-config', '--allowedTools', 'mcp__vedit', '--max-turns', '60']
  }
  const env = Object.entries(mcpEnv())
    .map(([k, v]) => `${k}="${v}"`)
    .join(', ')
  return [
    'exec',
    '--skip-git-repo-check',
    '--ignore-user-config', // only the editor's tools, not every tool set up in the user's Codex
    '--json',
    '-s',
    'read-only',
    '-C',
    workDir(),
    '-c',
    `mcp_servers.vedit.command='${process.execPath}'`,
    '-c',
    `mcp_servers.vedit.args=['${mcpScript()}']`,
    '-c',
    `mcp_servers.vedit.env={ ${env} }`,
    '-c',
    'mcp_servers.vedit.tool_timeout_sec=320',
    // nobody is there to click "approve" in a background run; this covers the editor's tools only
    '-c',
    'mcp_servers.vedit.default_tools_approval_mode="approve"'
  ]
}

export function runAgent(kind: AgentKind, exe: string, prompt: string): { done: Promise<AgentResult>; cancel: () => void } {
  const env: NodeJS.ProcessEnv = { ...process.env }
  // If the editor itself was started from inside a Claude session, don't pass that session on.
  if (env.CLAUDECODE) for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC)/i.test(k)) delete env[k]
  delete env.ELECTRON_RUN_AS_NODE

  let args = buildArgs(kind)
  const viaShell = /\.(cmd|bat)$/i.test(exe)
  if (viaShell) args = args.map((a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
  let proc: ChildProcess
  let canceled = false
  const done = new Promise<AgentResult>((resolve) => {
    let text = ''
    let error = ''
    let tokens = 0
    let buf = ''
    let errTail = ''
    try {
      proc = spawn(viaShell ? `"${exe}"` : exe, args, { cwd: workDir(), env, windowsHide: true, shell: viaShell })
    } catch (e) {
      return resolve({ ok: false, text: (e as Error).message, tokens: 0, needsLogin: false })
    }
    const timer = setTimeout(() => {
      error = 'Stopped after 15 minutes.'
      proc.kill()
    }, 15 * 60 * 1000)

    const onEvent = (ev: any) => {
      if (kind === 'claude') {
        if (ev.type !== 'result') return
        const u = ev.usage || {}
        // not counting cached re-reads of the same text, which are billed at a small fraction
        tokens = (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0)
        if (ev.is_error) error = String(ev.result || ev.subtype || 'failed')
        else text = String(ev.result || '')
      } else {
        if (ev.type === 'item.completed' && ev.item?.type === 'agent_message') text = String(ev.item.text || '')
        else if (ev.type === 'turn.completed')
          tokens += Math.max(0, (ev.usage?.input_tokens || 0) - (ev.usage?.cached_input_tokens || 0)) + (ev.usage?.output_tokens || 0)
        else if (ev.type === 'error') error = String(ev.message || 'failed')
        else if (ev.type === 'turn.failed') error = String(ev.error?.message || 'failed')
      }
    }
    proc.stdout!.on('data', (d: Buffer) => {
      buf += d.toString()
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (!line.startsWith('{')) continue
        try {
          onEvent(JSON.parse(line))
        } catch {
          /* not an event line */
        }
      }
    })
    proc.stderr!.on('data', (d: Buffer) => {
      errTail = (errTail + d.toString()).slice(-1500)
    })
    proc.on('error', (e) => {
      clearTimeout(timer)
      resolve({ ok: false, text: e.message, tokens, needsLogin: false })
    })
    proc.on('close', (code) => {
      clearTimeout(timer)
      if (canceled) return resolve({ ok: false, text: 'Stopped.', tokens, needsLogin: false })
      if (!error && code !== 0 && !text) error = errTail.trim().split(/\r?\n/).slice(-3).join(' ') || `exited with code ${code}`
      const needsLogin = /not logged in|please run \/login|login required|not authenticated|401 unauthorized/i.test(error + ' ' + errTail)
      resolve(error ? { ok: false, text: error, tokens, needsLogin } : { ok: true, text, tokens, needsLogin: false })
    })
    proc.stdin!.on('error', () => {})
    proc.stdin!.end(prompt) // the prompt goes in through stdin, so no quoting problems
  })
  return {
    done,
    cancel: () => {
      canceled = true
      proc?.kill()
    }
  }
}

// Opens a console window on the program's own sign-in. The user signs in; the editor never sees it.
export function loginScript(kind: AgentKind, exe: string): string {
  const file = path.join(app.getPath('userData'), `sign-in-${kind}.cmd`)
  const cmd = kind === 'claude' ? 'auth login' : 'login'
  fs.writeFileSync(
    file,
    `@echo off\r\necho Signing in to ${AGENT_NAMES[kind]} so ${PRODUCT} can call it.\r\necho.\r\n"${exe}" ${cmd}\r\necho.\r\necho You can close this window when it says you are signed in.\r\npause\r\n`
  )
  return file
}

// (`rules`: the owner's rules for every video, shared/rules.ts; they are part of what the helper is told)
// What an AI is told when several notes arrive in one go (the same words are in tools/vedit-mcp.mjs
// for a chat that is watching: keep the two alike).
export const BATCH = `These notes were sent TOGETHER, after the user went through the edit: they are one list of revisions, not separate jobs.
- Read every note and the whole timeline before you change anything, then decide the order.
- If one note removes or replaces a part that another note asks you to improve, do the removal and say in the other note's reply that the part is gone.
- A change that makes the video shorter or longer moves everything after it, and the notes move with the edit: before working on a note, call get_notes again for where it is now instead of trusting the time listed here.
- If two notes ask for opposite things, ask_user which one counts.`
export function notePrompt(notes: { id: string; time: number; text: string }[], rules: Rule[] = []): string {
  const list = notes.map((n) => `- [${n.id}] at ${n.time.toFixed(2)}s: "${n.text}"`).join('\n')
  const standing = rulesText(rules)
  return `You are helping edit a video in ${PRODUCT}, a video editor that is open on the user's screen right now. The user just left ${notes.length === 1 ? 'a note' : `${notes.length} notes`} in it. They are NOT in a chat with you, so everything you want to tell them must go through the vedit tools.

Notes to handle:
${list}
${notes.length > 1 ? `\n${BATCH}\n` : ''}${standing ? `\n${standing}\n` : ''}
How to work:
1. Call get_timeline, then get_notes to see the notes (some come with a picture of the frame and a circled area).
2. Before each step, call say with one short plain sentence so the user can follow along in the app.
3. Do what each note asks with run_action. Times are in seconds.
4. Check the result: get_timeline, or get_frame when the note is about how the picture looks.
5. Call reply_note for every note listed above and say in plain words what you changed. Set resolved to true only when it is done and checked.

If a note is unclear or could mean two different things, call ask_user (then get_answer). If there is still no answer after two tries, write your question in reply_note and stop.
If a note says how the owner wants something done in every video from now on ("always", "never", "from now on", "every time"), do it here and ALSO keep it with run_action addRule {text: one plain sentence}, and say in reply_note that you will remember it. Do not make a rule out of a wish that is only about this video.
If the editor has no action for what a note asks, say so in reply_note instead of improvising.
Only use the vedit tools. Do not edit files or the editor's own code, never relink media, and never move or delete footage.
Finish with one short sentence saying what you did.`
}
