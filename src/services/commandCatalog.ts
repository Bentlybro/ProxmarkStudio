/**
 * The Proxmark3 command reference, generated from the embedded client's
 * doc/commands.json by scripts/build-commands.mjs. Loaded lazily: it is large
 * and only the Commands pages need it.
 */

export interface CommandOption {
  short: string | null
  long: string | null
  /** Value placeholder such as "hex" or "dec"; null for an on/off flag. */
  value: string | null
  choices: string[] | null
  text: string
  required: boolean
}

export interface CommandPositional {
  value: string
  required: boolean
  repeat: boolean
}

export interface CommandExample {
  cmd: string
  note: string
}

export interface CommandSpec {
  name: string
  description: string
  usage: string
  offline: boolean
  options: CommandOption[]
  positionals: CommandPositional[]
  examples: CommandExample[]
}

export interface CommandCatalog {
  commit: string
  extractedOn: string | null
  commands: CommandSpec[]
  byName: Map<string, CommandSpec>
}

let catalogPromise: Promise<CommandCatalog> | null = null

/** These end the client session, which the app manages itself. */
const HIDDEN = new Set(['exit', 'quit'])

export function loadCatalog(): Promise<CommandCatalog> {
  catalogPromise ??= import('@/data/commands.json').then((module) => {
    const data = module.default as Omit<CommandCatalog, 'byName'>
    const commands = data.commands.filter((command) => !HIDDEN.has(command.name))
    return { ...data, commands, byName: new Map(commands.map((command) => [command.name, command])) }
  })
  return catalogPromise
}

// ------------------------------------------------------------------ grouping

export type SectionId = 'device' | 'lf' | 'hf' | 'data' | 'other'

export interface CommandGroup {
  /** Command prefix, e.g. "hf mf". */
  id: string
  label: string
  section: SectionId
  commands: CommandSpec[]
}

/** Friendly names for the families people look for most. */
const GROUP_LABELS: Record<string, string> = {
  general: 'General',
  hw: 'Device',
  'hw bwm': 'Battery & wireless (PM5)',
  'hw bwm ble': 'Bluetooth (PM5)',
  prefs: 'Client preferences',
  mem: 'Device flash memory',
  'mem spiffs': 'Device file system',
  lf: 'Low frequency (general)',
  'lf em': 'EM4x (EM4100, EM4305…)',
  'lf t55xx': 'T5577 / T55xx blanks',
  'lf hid': 'HID Prox',
  'lf indala': 'Indala',
  'lf hitag': 'Hitag',
  'lf awid': 'AWID',
  'lf fdxb': 'FDX-B (animal chips)',
  'lf io': 'ioProx',
  'lf keri': 'Keri',
  'lf paradox': 'Paradox',
  'lf viking': 'Viking',
  'lf gallagher': 'Gallagher',
  'lf nexwatch': 'NexWatch',
  'lf pyramid': 'Pyramid',
  hf: 'High frequency (general)',
  'hf mf': 'MIFARE Classic',
  'hf mfu': 'MIFARE Ultralight / NTAG',
  'hf mfdes': 'MIFARE DESFire',
  'hf mfp': 'MIFARE Plus',
  'hf 14a': 'ISO 14443-A (generic)',
  'hf 14b': 'ISO 14443-B',
  'hf 15': 'ISO 15693 (vicinity)',
  'hf iclass': 'iCLASS / PicoPass',
  'hf legic': 'LEGIC',
  'hf felica': 'FeliCa',
  'hf ntag424': 'NTAG 424 DNA',
  'hf seos': 'SEOS',
  'hf topaz': 'Topaz',
  'hf st25ta': 'ST25TA',
  'hf emrtd': 'Passports (eMRTD)',
  'hf fido': 'FIDO / U2F',
  data: 'Signal & data buffer',
  analyse: 'Analysis tools',
  reveng: 'CRC tools (RevEng)',
  trace: 'Traces',
  wiegand: 'Wiegand formats',
  emv: 'Bank cards (EMV)',
  nfc: 'NFC records',
  piv: 'PIV cards',
  smart: 'Smart cards (ISO 7816)',
  script: 'Scripts',
  mqtt: 'MQTT',
  mad: 'MIFARE application directory',
}

export const SECTIONS: { id: SectionId; label: string; hint: string }[] = [
  { id: 'device', label: 'Device', hint: 'Status, antennas, battery, memory' },
  { id: 'lf', label: 'Low frequency · 125 kHz', hint: 'Prox fobs, EM4100, HID, T5577' },
  { id: 'hf', label: 'High frequency · 13.56 MHz', hint: 'MIFARE, NTAG, iCLASS, NFC' },
  { id: 'data', label: 'Data & analysis', hint: 'Signals, traces, CRCs, Wiegand' },
  { id: 'other', label: 'Other', hint: 'Bank cards, smart cards, scripts' },
]

function sectionOf(name: string): SectionId {
  if (!name.includes(' ')) return 'other'
  const top = name.split(' ')[0]
  if (top === 'hw' || top === 'prefs' || top === 'mem') return 'device'
  if (top === 'lf') return 'lf'
  if (top === 'hf') return 'hf'
  if (['data', 'analyse', 'reveng', 'trace', 'wiegand'].includes(top)) return 'data'
  return 'other'
}

/** Families kept as one group however deep their commands go. */
const FLAT_GROUPS = new Set(['prefs', 'nfc', 'script', 'trace', 'wiegand', 'emv', 'piv', 'smart', 'mqtt', 'mad'])

/** "hf mf autopwn" -> "hf mf"; "hw bwm ble status" -> "hw bwm ble"; "lf search" -> "lf". */
export function groupIdOf(name: string): string {
  const words = name.split(' ')
  if (words.length === 1) return 'general'
  if (words.length === 2 || FLAT_GROUPS.has(words[0])) return words[0]
  const two = words.slice(0, 2).join(' ')
  const three = words.slice(0, 3).join(' ')
  return words.length > 3 && GROUP_LABELS[three] ? three : two
}

export function groupLabel(id: string): string {
  if (GROUP_LABELS[id]) return GROUP_LABELS[id]
  const parts = id.split(' ')
  const last = parts[parts.length - 1] ?? id
  return last.length <= 3 ? last.toUpperCase() : last[0].toUpperCase() + last.slice(1)
}

const GROUP_ORDER = [
  'general', 'hw', 'hw bwm', 'hw bwm ble', 'mem', 'mem spiffs', 'prefs',
  'lf', 'lf em', 'lf t55xx', 'lf hid',
  'hf', 'hf mf', 'hf mfu', 'hf 14a', 'hf mfdes', 'hf iclass',
  'data', 'analyse', 'trace',
]

export function buildGroups(commands: CommandSpec[]): CommandGroup[] {
  const groups = new Map<string, CommandGroup>()
  for (const command of commands) {
    const id = groupIdOf(command.name)
    let group = groups.get(id)
    if (!group) {
      group = { id, label: groupLabel(id), section: sectionOf(command.name), commands: [] }
      groups.set(id, group)
    }
    group.commands.push(command)
  }
  // Each section opens with its everyday groups, then the rest A-Z by label.
  const rank = (id: string) => {
    const index = GROUP_ORDER.indexOf(id)
    return index === -1 ? GROUP_ORDER.length : index
  }
  return [...groups.values()].sort((a, b) => rank(a.id) - rank(b.id) || a.label.localeCompare(b.label))
}

// ------------------------------------------------------------------ text

/** First sentence of a description, for list rows. */
export function summary(command: CommandSpec): string {
  const text = command.description || command.usage
  const match = text.match(/^(.+?[.!?])(\s|$)/)
  const first = (match ? match[1] : text).trim()
  return first.length > 140 ? `${first.slice(0, 137)}…` : first
}

/** Option text without the "optional - " noise the client adds. */
export function optionText(option: CommandOption): string {
  return option.text.replace(/^optional\s*-\s*/i, '')
}

export function optionKey(option: CommandOption): string {
  return option.long ?? option.short ?? ''
}

export function optionLabel(option: CommandOption): string {
  const key = optionKey(option).replace(/^-+/, '')
  return key.length === 1 ? optionKey(option) : key.replace(/-/g, ' ')
}

const VALUE_HINTS: Record<string, string> = {
  hex: 'Hex bytes, e.g. 0A1B2C',
  dec: 'Number',
  fn: 'File name',
  bin: 'Binary, e.g. 0101',
  str: 'Text',
  txt: 'Text',
}

export function valueHint(value: string | null): string {
  if (!value) return ''
  return VALUE_HINTS[value.toLowerCase()] ?? value
}

// ------------------------------------------------------------------ search

export function searchCommands(commands: CommandSpec[], query: string): CommandSpec[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const scored: { command: CommandSpec; score: number }[] = []
  for (const command of commands) {
    const name = command.name.toLowerCase()
    const label = groupLabel(groupIdOf(command.name)).toLowerCase()
    const description = command.description.toLowerCase()
    let score = 0
    let matchedAll = true
    for (const term of terms) {
      if (name.split(' ').includes(term)) score += 6
      else if (name.includes(term)) score += 4
      else if (label.includes(term)) score += 3
      else if (description.includes(term)) score += 1
      else {
        matchedAll = false
        break
      }
    }
    if (!matchedAll) continue
    if (name === query.toLowerCase().trim()) score += 20
    else if (name.startsWith(query.toLowerCase().trim())) score += 8
    // Shorter names are usually the more general command.
    scored.push({ command, score: score - name.split(' ').length * 0.1 })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 60).map((item) => item.command)
}

// ------------------------------------------------------------------ command line

export type FormValues = Record<string, string | boolean>

export function positionalKey(index: number) {
  return `#${index}`
}

function quote(value: string): string {
  return /[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value
}

/** Builds the command line from form values, in the order the client lists options. */
export function buildCommandLine(command: CommandSpec, values: FormValues): string {
  const parts = [command.name]
  for (const option of command.options) {
    const key = optionKey(option)
    const value = values[key]
    if (option.value === null) {
      if (value === true) parts.push(key)
    } else if (typeof value === 'string' && value.trim()) {
      parts.push(key, quote(value.trim()))
    }
  }
  command.positionals.forEach((positional, index) => {
    const value = values[positionalKey(index)]
    // Repeating positionals (several hex frames) are typed space separated.
    if (typeof value === 'string' && value.trim()) {
      parts.push(positional.repeat ? value.trim() : quote(value.trim()))
    }
  })
  return parts.join(' ')
}

/** Splits a command line like the client does: whitespace, honouring "quotes". */
export function tokenize(line: string): string[] {
  const tokens: string[] = []
  const pattern = /"((?:\\.|[^"\\])*)"|(\S+)/g
  for (const match of line.matchAll(pattern)) {
    tokens.push(match[1] !== undefined ? match[1].replace(/\\"/g, '"') : match[2])
  }
  return tokens
}

/**
 * Reads a command line back into form values, so tapping an example fills the
 * form. Returns null when the line uses something the form cannot represent.
 */
export function parseCommandLine(command: CommandSpec, line: string): FormValues | null {
  const tokens = tokenize(line.trim())
  const nameWords = command.name.split(' ')
  if (tokens.slice(0, nameWords.length).join(' ') !== command.name) return null
  const rest = tokens.slice(nameWords.length)
  const values: FormValues = {}
  const find = (flag: string) => command.options.find((option) => option.short === flag || option.long === flag)
  const positionalValues: string[] = []

  for (let index = 0; index < rest.length; index++) {
    const token = rest[index]
    if (/^--?[A-Za-z0-9@*]/.test(token)) {
      const option = find(token)
      if (option) {
        if (option.value === null) values[optionKey(option)] = true
        else {
          const next = rest[++index]
          if (next === undefined) return null
          const key = optionKey(option)
          // Repeatable options such as "-k A -k B" are not representable.
          if (typeof values[key] === 'string') return null
          values[key] = next
        }
        continue
      }
      // Bundled short flags: "-1uc" -> -1 -u -c; the last may take a value ("-el 256").
      if (/^-[A-Za-z0-9@*]{2,}$/.test(token)) {
        const flags = [...token.slice(1)].map((char) => find(`-${char}`))
        const last = flags[flags.length - 1]
        const leading = flags.slice(0, -1)
        if (last && leading.every((option) => option && option.value === null)) {
          for (const option of leading) values[optionKey(option!)] = true
          if (last.value === null) values[optionKey(last)] = true
          else {
            const next = rest[++index]
            if (next === undefined) return null
            values[optionKey(last)] = next
          }
          continue
        }
      }
      return null
    }
    positionalValues.push(token)
  }

  if (positionalValues.length) {
    if (!command.positionals.length) return null
    const last = command.positionals.length - 1
    positionalValues.forEach((value, index) => {
      const target = Math.min(index, last)
      const key = positionalKey(target)
      values[key] = typeof values[key] === 'string' ? `${values[key]} ${value}` : value
    })
  }
  return values
}

/** Required options and arguments the form is still missing. */
export function missingRequired(command: CommandSpec, values: FormValues): string[] {
  const missing: string[] = []
  for (const option of command.options) {
    if (!option.required) continue
    const value = values[optionKey(option)]
    if (option.value === null ? value !== true : !(typeof value === 'string' && value.trim())) {
      missing.push(optionLabel(option))
    }
  }
  command.positionals.forEach((positional, index) => {
    const value = values[positionalKey(index)]
    if (positional.required && !(typeof value === 'string' && value.trim())) missing.push(positional.value)
  })
  return missing
}

/** Light validation for the common value types; returns a hint or ''. */
export function validateValue(value: string | null, input: string): string {
  const text = input.trim()
  if (!text || !value) return ''
  const type = value.toLowerCase()
  if (type === 'hex' && !/^[0-9a-f\s]+$/i.test(text)) return 'Use hex digits 0-9 and A-F'
  if (type === 'dec' && !/^-?\d+$/.test(text)) return 'Use a whole number'
  if (type === 'bin' && !/^[01]+$/.test(text)) return 'Use 0 and 1 only'
  return ''
}

// ------------------------------------------------------------------ behaviour hints

const WRITE_VERB =
  /^(clone|write|wrbl|wipe|cwipe|restore|setuid|csetuid|cload|gload|gsave|gen3\w*|lock|format|setkey|changekey|protect|personalize|wrpwd|setpwd|erase|upgrade|setcap|vchg)$/

function lastWord(name: string): string {
  const words = name.split(' ')
  return words[words.length - 1] ?? ''
}

/** True for commands that change a card or the device. */
export function writesSomething(command: CommandSpec): boolean {
  return WRITE_VERB.test(lastWord(command.name))
}

/** True for commands that keep running until the user stops them. */
export function runsUntilStopped(command: CommandSpec): boolean {
  const words = command.name.split(' ')
  const verb = words[words.length - 1] ?? ''
  return ['sim', 'sniff', 'watch'].includes(verb)
    || /press .{0,20}(button|enter)|until .{0,20}(abort|stop)/i.test(command.description)
}
