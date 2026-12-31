// Drives the MCP server the way Claude Code / Codex would: node mcp-test.mjs '<json array of [tool, args]>'
import { ROOT } from './paths.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const SCR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const app = process.env.VEDIT_TEST_APP
const tool = app ? path.join(path.dirname(app), 'resources/tools/vedit-mcp.mjs') : ROOT + '/tools/vedit-mcp.mjs'
const server = spawn(app || process.execPath, [tool], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: app ? {...process.env, ELECTRON_RUN_AS_NODE:'1'} : process.env
})
let buf = ''
const waiting = new Map()
server.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i)
    buf = buf.slice(i + 1)
    if (!line.trim()) continue
    const msg = JSON.parse(line)
    waiting.get(msg.id)?.(msg)
  }
})
let seq = 0
const rpc = (method, params) =>
  new Promise((resolve) => {
    const id = ++seq
    waiting.set(id, resolve)
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
console.log('initialize ->', init.result.serverInfo.name, init.result.protocolVersion)
server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
const list = await rpc('tools/list', {})
console.log('tools ->', list.result.tools.map((t) => t.name).join(', '))

const calls = JSON.parse(process.argv[2] || '[]')
let n = 0
for (const [name, args] of calls) {
  const t0 = Date.now()
  const r = await rpc('tools/call', { name, arguments: args || {} })
  console.log(`\n== ${name} ${JSON.stringify(args || {})}  (${Date.now() - t0} ms)${r.result?.isError ? '  ERROR' : ''}`)
  for (const c of r.result?.content || [{ type: 'text', text: JSON.stringify(r.error) }]) {
    if (c.type === 'image') {
      const file = path.join(SCR, 'shots', `mcp-${name}-${++n}.${c.mimeType.includes('png') ? 'png' : 'jpg'}`)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, Buffer.from(c.data, 'base64'))
      console.log(`[image ${c.mimeType} ${Math.round(c.data.length * 0.75 / 1024)} KB -> ${file}]`)
    } else console.log(c.text)
  }
}
server.stdin.end()
