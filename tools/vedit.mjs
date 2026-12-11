#!/usr/bin/env node
// Command-line access to the running editor, for Claude Code / Codex (the MCP server
// in vedit-mcp.mjs offers the same things as tools).
//   node tools/vedit.mjs state                      -> JSON: open file, playhead, In/Out range, selection, project
//   node tools/vedit.mjs screenshot [dir]           -> path of a PNG of the editor window
//   node tools/vedit.mjs frame [seconds] [dir]      -> path of a JPEG of the program picture at that time
//   node tools/vedit.mjs action <name> [json]       -> run an editor action (see src/renderer/src/actions.ts)
//   node tools/vedit.mjs say "<text>"               -> show a line in the "Working with AI" panel
//   node tools/vedit.mjs ask "<question>" [json-array-of-options] [wait-seconds]   -> ask the user in the app
//   node tools/vedit.mjs answer <id> [wait-seconds] -> keep waiting for an answer
//   node tools/vedit.mjs wait-notes [seconds]       -> wait (default 1 hour) until the user leaves a note; prints the new notes
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const info = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.vedit', process.env.VEDIT_PORT ? `bridge-${process.env.VEDIT_PORT}.json` : 'bridge.json'), 'utf8'))
const base = `http://127.0.0.1:${info.port}`
const headers = { Authorization: `Bearer ${info.token}`, 'Content-Type': 'application/json' }
const post = (route, body) => fetch(`${base}${route}`, { method: 'POST', headers, body: JSON.stringify(body) })
const shots = path.join(os.tmpdir(), 'vedit-shots')

const [cmd, a, b, c] = process.argv.slice(2)
let res
if (cmd === 'state') res = await fetch(`${base}/state`, { headers })
else if (cmd === 'screenshot') res = await fetch(`${base}/screenshot${a ? `?dir=${encodeURIComponent(a)}` : ''}`, { headers })
else if (cmd === 'frame')
  res = await fetch(`${base}/frame?dir=${encodeURIComponent(b || shots)}${a !== undefined && a !== '' ? `&time=${Number(a)}` : ''}`, { headers })
else if (cmd === 'action') res = await post('/action', { name: a, args: b ? JSON.parse(b) : null })
else if (cmd === 'say') res = await post('/activity', { text: a })
else if (cmd === 'ask') res = await post('/ask', { question: a, options: b ? JSON.parse(b) : [], wait: c ? Number(c) : 45 })
else if (cmd === 'wait-notes') {
  // The editor answers within 4 minutes at most, so keep asking until a note arrives or time is up.
  const until = Date.now() + (a ? Number(a) : 3600) * 1000
  for (;;) {
    const left = Math.max(0, Math.round((until - Date.now()) / 1000))
    res = await fetch(`${base}/wait-notes?wait=${Math.min(240, left)}`, { headers })
    if (!res.ok || left <= 0) break
    const body = await res.clone().json()
    if (body.status === 'notes') break
  }
} else if (cmd === 'answer') res = await fetch(`${base}/answer?id=${encodeURIComponent(a)}&wait=${b ? Number(b) : 45}`, { headers })
else {
  console.error('usage: vedit.mjs state | screenshot [dir] | frame [seconds] [dir] | action <name> [json] | say <text> | ask <question> [options-json] [wait] | answer <id> [wait]')
  process.exit(2)
}
const text = await res.text()
console.log(text)
process.exit(res.ok ? 0 : 1)
