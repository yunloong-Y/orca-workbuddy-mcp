#!/usr/bin/env node
// WorkBuddy MCP stdio bridge for Orca.
//
// Orca launches this as a stdio MCP server. WorkBuddy exposes its MCP tools through a
// local Streamable-HTTP gateway whose URL and bearer token are allocated per session and
// handed to child processes via CODEBUDDY_MCP_CONFIG. This bridge reads that config at
// runtime and forwards every JSON-RPC message from Orca (stdin) to the gateway (HTTP),
// writing responses back to stdout. No URL or token is baked into the plugin manifest.

function fail(msg) {
  process.stderr.write(`[workbuddy-bridge] ${msg}\n`)
  process.exit(1)
}

function gateway() {
  const raw = process.env.CODEBUDDY_MCP_CONFIG
  if (!raw) {
    fail('CODEBUDDY_MCP_CONFIG is not set — start Orca from a WorkBuddy terminal so the session gateway config is inherited.')
  }
  let servers
  try {
    servers = JSON.parse(raw).mcpServers || {}
  } catch (e) {
    fail(`CODEBUDDY_MCP_CONFIG is not valid JSON: ${e}`)
  }
  const entry =
    servers['connector-proxy'] ||
    Object.values(servers).find((s) => s && typeof s.url === 'string' && s.type === 'http')
  if (!entry || typeof entry.url !== 'string' || !/^https?:\/\//.test(entry.url)) {
    fail('No HTTP MCP gateway found in CODEBUDDY_MCP_CONFIG.')
  }
  const headers = {}
  for (const [k, v] of Object.entries(entry.headers || {})) {
    if (typeof k === 'string' && typeof v === 'string') headers[k] = v
  }
  return { url: entry.url, headers }
}

let gw
try {
  gw = gateway()
} catch (e) {
  fail(String(e))
}

const baseHeaders = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  ...gw.headers,
}

async function forward(body) {
  const res = await fetch(gw.url, {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify(body),
  })
  const text = await res.text()
  // Streamable HTTP may respond as SSE (`data: {...}`) or a plain JSON object.
  // Collect all SSE data lines for one event before parsing: a JSON-RPC message can
  // span several `data:` lines, and its string fields may contain real newlines.
  const dataLines = []
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('data:')) {
      dataLines.push(trimmed.slice(5).trim())
    } else if (trimmed.startsWith('{')) {
      dataLines.push(trimmed)
    }
  }
  const payload = dataLines.join('\n')
  try {
    // Re-serialize so the stdout line is always one physical line (MCP stdio framing).
    return JSON.stringify(JSON.parse(payload))
  } catch {
    return payload.replace(/\r?\n/g, ' ')
  }
}

let buffer = ''
let pending = 0
let ended = false

function finish() {
  if (ended && pending === 0) process.exit(0)
}

async function handle(line) {
  let req
  try {
    req = JSON.parse(line)
  } catch {
    return
  }
  // JSON-RPC notifications have no `id` and expect no response; don't forward them.
  if (!req || typeof req !== 'object' || !('id' in req)) return
  pending += 1
  try {
    const out = await forward(req)
    if (out) process.stdout.write(out + '\n')
  } catch (e) {
    const id = req && typeof req === 'object' ? req.id ?? null : null
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: String(e) } }) + '\n'
    )
  } finally {
    pending -= 1
    finish()
  }
}

process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buffer += chunk
  let idx
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim()
    buffer = buffer.slice(idx + 1)
    if (line) void handle(line)
  }
})
process.stdin.on('end', () => {
  ended = true
  finish()
})
