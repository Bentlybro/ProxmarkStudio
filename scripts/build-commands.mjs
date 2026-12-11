#!/usr/bin/env node
// Builds src/data/commands.json from the Proxmark3 client's own command
// reference (doc/commands.json), pinned to the client commit the app embeds,
// so the Commands page always matches what the embedded client accepts.
//
// Usage: node scripts/build-commands.mjs [--commit <sha>] [--input <file>]

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'src/data/commands.json')

function arg(name) {
  const index = process.argv.indexOf(name)
  return index > -1 ? process.argv[index + 1] : undefined
}

async function embeddedCommit() {
  const buildRs = await readFile(resolve(ROOT, 'src-tauri/build.rs'), 'utf8')
  const match = buildRs.match(/"([0-9a-f]{40})"/)
  if (!match) throw new Error('Could not find the client commit in src-tauri/build.rs')
  return match[1]
}

async function loadSource(commit) {
  const input = arg('--input')
  if (input) return JSON.parse(await readFile(input, 'utf8'))
  const url = `https://raw.githubusercontent.com/RfidResearchGroup/proxmark3/${commit}/doc/commands.json`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url} -> HTTP ${response.status}`)
  return response.json()
}

const FLAG = String.raw`--?[A-Za-z0-9@*][\w-]*`

/** "-k, --key <hex> Known key" -> { short, long, value, choices, text } */
function parseOption(line) {
  const match = line.match(new RegExp(`^((?:${FLAG})(?:,\\s*${FLAG})*)\\s*(<[^>]*>)?\\s*(.*)$`))
  if (!match) return null
  const names = match[1].split(/,\s*/)
  const short = names.find((name) => /^-[^-]/.test(name)) ?? null
  const long = names.find((name) => name.startsWith('--')) ?? null
  let text = match[3].trim()
  let choices = null
  // "--clk <dec> <16|32|40|64> clock" lists the allowed values second.
  const listed = text.match(/^<([^>]+\|[^>]+)>\s*(.*)$/)
  if (listed) {
    choices = listed[1].split('|').map((value) => value.trim()).filter(Boolean)
    text = listed[2]
  }
  const value = match[2] ? match[2].slice(1, -1).trim() || 'value' : null
  if (!choices && value && value.includes('|')) {
    choices = value.split('|').map((item) => item.trim()).filter(Boolean)
  }
  return { short, long, value, choices, text }
}

/**
 * Reads the usage line. Flags outside any [...] are required; a <value> that
 * does not follow a flag is a positional argument ("hf 14a raw <hex>").
 */
function parseUsage(name, usage) {
  const required = new Set()
  const positionals = []
  let depth = 0
  // What the last meaningful token was, so "..." and <value> attach correctly.
  let last = 'none'
  const rest = usage.startsWith(name) ? usage.slice(name.length) : usage
  const tokens = rest.match(/\[|\]|\.\.\.|<[^>]*>|--?[A-Za-z0-9@*][\w-]*|[^\s[\]]+/g) ?? []
  for (const token of tokens) {
    if (token === '[') {
      depth++
      last = 'bracket'
    } else if (token === ']') {
      depth = Math.max(0, depth - 1)
      // A flag's value never crosses a bracket; "[<hex>]..." still repeats.
      if (last !== 'positional') last = 'bracket'
    } else if (token === '...') {
      if (last === 'positional') positionals.at(-1).repeat = true
    } else if (token.startsWith('-')) {
      if (depth === 0) required.add(token)
      last = 'flag'
    } else if (token.startsWith('<')) {
      if (last === 'flag') {
        last = 'flag-value'
        continue
      }
      const value = token.slice(1, -1).trim() || 'value'
      const known = positionals.find((item) => item.value === value)
      if (known) known.repeat = true
      else positionals.push({ value, required: depth === 0, repeat: false })
      last = 'positional'
    } else {
      last = 'text'
    }
  }
  return { required, positionals }
}

function parseNote(note) {
  const [cmd, ...rest] = note.split(/\s+->\s+/)
  return { cmd: cmd.trim(), note: rest.join(' -> ').trim() }
}

function clean(text) {
  return text.replace(/\s+/g, ' ').trim()
}

const commit = arg('--commit') ?? (await embeddedCommit())
const source = await loadSource(commit)
const commands = []
const seen = new Set()

/** The command a usage line describes: "hw status [-h] ..." -> "hw status". */
function usageName(usage) {
  const words = []
  for (const word of usage.trim().split(/\s+/)) {
    if (/^[[<-]/.test(word)) break
    words.push(word)
  }
  return words.join(' ')
}

for (const [key, raw] of Object.entries(source.commands)) {
  if (!raw.usage) continue
  let name = key
  let entry = raw
  // The extractor files the first command of every menu under "<menu> help"
  // (its help text is the menu listing followed by that command's own help),
  // so recover the real command from its usage line.
  if (key === 'help' || key.endsWith(' help')) {
    name = usageName(raw.usage)
    if (!name || name === key || source.commands[name] || seen.has(name)) continue
    const own = (raw.description ?? '').split(/available offline:\s*(?:yes|no)\s*/i)
    entry = {
      ...raw,
      description: own.length > 1 ? own.at(-1) : '',
      offline: /available offline:\s*yes/i.test(raw.description ?? ''),
    }
  }
  seen.add(name)
  const { required, positionals } = parseUsage(name, entry.usage)
  const options = []
  for (const line of entry.options ?? []) {
    const option = parseOption(line.trim())
    if (!option || option.long === '--help' || /^this help/i.test(option.text)) continue
    options.push({
      ...option,
      text: clean(option.text),
      required: [option.short, option.long].some((flag) => flag && required.has(flag)),
    })
  }
  commands.push({
    name,
    description: clean(entry.description ?? ''),
    usage: clean(entry.usage),
    offline: Boolean(entry.offline),
    options,
    positionals,
    examples: (entry.notes ?? []).map(parseNote).filter((example) => example.cmd.startsWith(name)),
  })
}

commands.sort((a, b) => a.name.localeCompare(b.name))

await mkdir(dirname(OUT), { recursive: true })
await writeFile(
  OUT,
  JSON.stringify({
    commit,
    extractedOn: source.metadata?.extracted_on ?? null,
    commands,
  }),
)
console.log(`Wrote ${commands.length} commands for client ${commit.slice(0, 10)} to ${OUT}`)
