<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Hourglass,
  Play,
  PlugZap,
  RotateCcw,
  Square,
  Star,
} from 'lucide-vue-next'
import CommandOutput from '@/components/CommandOutput.vue'
import { useSettingsStore } from '@/stores/settings'
import { useConnectionStore } from '@/stores/connection'
import { useCommandsStore } from '@/stores/commands'
import { useToastStore } from '@/stores/toast'
import { executeStream, sendInput } from '@/services/pm3'
import { stripAnsi } from '@/utils/ansi'
import { copyText, errorMessage } from '@/utils/format'
import {
  buildCommandLine,
  groupIdOf,
  groupLabel,
  loadCatalog,
  missingRequired,
  optionKey,
  optionLabel,
  optionText,
  parseCommandLine,
  positionalKey,
  runsUntilStopped,
  validateValue,
  valueHint,
  writesSomething,
  type CommandCatalog,
  type CommandOption,
  type CommandSpec,
  type FormValues,
} from '@/services/commandCatalog'

const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const connection = useConnectionStore()
const store = useCommandsStore()
const toast = useToastStore()

const catalog = shallowRef<CommandCatalog | null>(null)
const values = ref<FormValues>({})
/** Set when the user types into the command line directly. */
const manualLine = ref<string | null>(null)
const showAll = ref(false)
const running = ref(false)
const output = ref('')
const resultNote = ref<{ ok: boolean; text: string } | null>(null)
const copied = ref(false)
let rawOutput = ''

const COLLAPSED_COUNT = 6

const command = computed<CommandSpec | null>(() => {
  const name = String(route.query.name ?? '')
  return catalog.value?.byName.get(name) ?? null
})

const groupName = computed(() => (command.value ? groupLabel(groupIdOf(command.value.name)) : ''))

/** Required first, then the rest in the client's order. */
const orderedOptions = computed<CommandOption[]>(() => {
  const options = command.value?.options ?? []
  return [...options.filter((option) => option.required), ...options.filter((option) => !option.required)]
})

const visibleOptions = computed(() => {
  const options = orderedOptions.value
  if (showAll.value || options.length <= COLLAPSED_COUNT + 2) return options
  // Never hide something the user has filled in or must fill in.
  return options.filter(
    (option, index) => index < COLLAPSED_COUNT || option.required || isSet(option),
  )
})

const hiddenCount = computed(() => orderedOptions.value.length - visibleOptions.value.length)

const builtLine = computed(() => (command.value ? buildCommandLine(command.value, values.value) : ''))
const line = computed(() => manualLine.value ?? builtLine.value)
const missing = computed(() =>
  command.value && manualLine.value === null ? missingRequired(command.value, values.value) : [],
)
const writes = computed(() => (command.value ? writesSomething(command.value) : false))
const continuous = computed(() => (command.value ? runsUntilStopped(command.value) : false))
const favorite = computed(() => (command.value ? store.isFavorite(command.value.name) : false))

const canRun = computed(
  () => connection.isConnected && !running.value && !store.running && line.value.trim().length > 0 && !missing.value.length,
)

function isSet(option: CommandOption) {
  const value = values.value[optionKey(option)]
  return option.value === null ? value === true : typeof value === 'string' && value.trim().length > 0
}

function setValue(key: string, value: string | boolean) {
  values.value = { ...values.value, [key]: value }
  manualLine.value = null
}

function onLineInput(event: Event) {
  const text = (event.target as HTMLInputElement).value
  manualLine.value = text === builtLine.value ? null : text
}

/** Loads a command line into the form when it can, otherwise as a hand-edited line. */
function loadLine(text: string) {
  if (!command.value) return
  const parsed = parseCommandLine(command.value, text)
  if (parsed) {
    values.value = parsed
    manualLine.value = null
    showAll.value = showAll.value || orderedOptions.value.some(
      (option, index) => index >= COLLAPSED_COUNT && parsed[optionKey(option)] !== undefined,
    )
  } else {
    manualLine.value = text
  }
}

function resetForm() {
  values.value = {}
  manualLine.value = null
}

async function run() {
  if (!canRun.value || !command.value) return
  const text = line.value.trim()
  running.value = true
  store.running = true
  rawOutput = ''
  output.value = ''
  resultNote.value = null
  store.remember(command.value.name, text)
  try {
    const result = await executeStream(text, (chunk) => {
      rawOutput += chunk
      output.value = stripAnsi(rawOutput)
    })
    if (!output.value.trim() && result.output) output.value = result.output
    const seconds = (result.durationMs / 1000).toFixed(result.durationMs < 10000 ? 1 : 0)
    resultNote.value =
      result.status === 0
        ? { ok: true, text: settings.t('commands.finished', { time: `${seconds} s` }) }
        : { ok: false, text: settings.t('commands.failed') }
  } catch (error) {
    resultNote.value = { ok: false, text: errorMessage(error) }
    if (/not open|no proxmark|session/i.test(errorMessage(error))) await connection.refreshSession()
  } finally {
    running.value = false
    store.running = false
  }
}

/** Long-running commands stop on Enter, like the button on the device. */
async function stop() {
  try {
    await sendInput('\n')
  } catch (error) {
    toast.error(settings.t('common.error'), errorMessage(error))
  }
}

async function copyLine() {
  await copyText(line.value)
  copied.value = true
  window.setTimeout(() => (copied.value = false), 1400)
}

function clearOutput() {
  rawOutput = ''
  output.value = ''
  resultNote.value = null
}

function back() {
  if (window.history.state?.back) router.back()
  else void router.replace({ name: 'commands' })
}

// Load the reference, then the page state from the query.
watch(
  // A string key, so tidying the query (dropping "run") does not reset the page.
  () => (route.name === 'command' ? `${route.query.name ?? ''}\n${route.query.line ?? ''}` : null),
  async (key) => {
    if (key === null) return
    const autorun = route.query.run === '1'
    catalog.value ??= await loadCatalog()
    resetForm()
    clearOutput()
    showAll.value = false
    if (typeof route.query.line === 'string' && route.query.line) loadLine(route.query.line)
    if (autorun && command.value) {
      // Drop the flag so going back and forth does not run it again.
      await router.replace({ query: { ...route.query, run: undefined } })
      if (!missing.value.length) void run()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  // Leaving the page must not leave a simulation running on the device.
  if (running.value) void sendInput('\n').catch(() => {})
})
</script>

<template>
  <div class="page command-page">
    <button class="back btn btn--ghost btn--sm" @click="back">
      <ArrowLeft :size="14" />
      {{ settings.t('commands.back') }}
    </button>

    <p v-if="!catalog" class="muted-note">{{ settings.t('commands.loading') }}</p>

    <div v-else-if="!command" class="empty-state">
      <div class="empty-title">{{ settings.t('commands.notFound') }}</div>
      <p class="empty-body mono">{{ route.query.name }}</p>
      <p class="empty-body">{{ settings.t('commands.notFoundBody') }}</p>
    </div>

    <template v-else>
      <header class="head">
        <div class="head__text">
          <span class="head__group">{{ groupName }}</span>
          <h1 class="head__name mono">{{ command.name }}</h1>
        </div>
        <button
          class="icon-btn icon-btn--bordered"
          :class="{ 'star--on': favorite }"
          :title="favorite ? settings.t('commands.unstar') : settings.t('commands.star')"
          @click="store.toggleFavorite(command.name)"
        >
          <Star :size="15" :fill="favorite ? 'currentColor' : 'none'" />
        </button>
      </header>

      <p class="description">{{ command.description }}</p>

      <div v-if="writes || continuous" class="notes">
        <div v-if="writes" class="note note--warn">
          <AlertTriangle :size="14" />
          <span>{{ settings.t('commands.writes') }}</span>
        </div>
        <div v-if="continuous" class="note">
          <Hourglass :size="14" />
          <span>{{ settings.t('commands.untilStopped') }}</span>
        </div>
      </div>

      <div class="layout">
        <div class="layout__form">
          <!-- Options -->
          <section v-if="command.options.length || command.positionals.length" class="panel slot-options">
            <div class="panel-head">
              <h3 class="panel-title">{{ settings.t('commands.options') }}</h3>
              <button
                v-if="Object.keys(values).length || manualLine !== null"
                class="btn btn--ghost btn--sm"
                @click="resetForm"
              >
                <RotateCcw :size="13" />
                {{ settings.t('commands.resetForm') }}
              </button>
            </div>
            <div class="panel-body">
              <div class="fields">
                <!-- Positional arguments -->
                <label v-for="(positional, index) in command.positionals" :key="`#${index}`" class="field">
                  <span class="field-label">
                    {{ positional.value }}
                    <span v-if="positional.required" class="req">{{ settings.t('commands.required') }}</span>
                  </span>
                  <input
                    class="input input--mono"
                    :value="(values[positionalKey(index)] as string) ?? ''"
                    :placeholder="positional.repeat ? settings.t('commands.spaceSeparated') : valueHint(positional.value)"
                    autocapitalize="off"
                    spellcheck="false"
                    @input="setValue(positionalKey(index), ($event.target as HTMLInputElement).value)"
                  />
                </label>

                <template v-for="option in visibleOptions" :key="optionKey(option)">
                  <!-- On/off flag -->
                  <button
                    v-if="option.value === null"
                    type="button"
                    class="flag"
                    :class="{ 'flag--on': values[optionKey(option)] === true }"
                    @click="setValue(optionKey(option), values[optionKey(option)] !== true)"
                  >
                    <span class="switch" :class="{ 'switch--on': values[optionKey(option)] === true }" />
                    <span class="flag__text">
                      <span class="flag__title">
                        {{ optionText(option) || optionLabel(option) }}
                        <span v-if="option.required" class="req">{{ settings.t('commands.required') }}</span>
                      </span>
                      <span class="flag__key mono">{{ optionKey(option) }}</span>
                    </span>
                  </button>

                  <!-- Value with fixed choices -->
                  <label v-else-if="option.choices" class="field">
                    <span class="field-label">
                      {{ optionLabel(option) }}
                      <span v-if="option.required" class="req">{{ settings.t('commands.required') }}</span>
                      <span class="field-key mono">{{ optionKey(option) }}</span>
                    </span>
                    <select
                      class="select"
                      :value="(values[optionKey(option)] as string) ?? ''"
                      @change="setValue(optionKey(option), ($event.target as HTMLSelectElement).value)"
                    >
                      <option value="">{{ settings.t('commands.default') }}</option>
                      <option v-for="choice in option.choices" :key="choice" :value="choice">{{ choice }}</option>
                    </select>
                    <span v-if="optionText(option)" class="field-help">{{ optionText(option) }}</span>
                  </label>

                  <!-- Free value -->
                  <label v-else class="field">
                    <span class="field-label">
                      {{ optionLabel(option) }}
                      <span v-if="option.required" class="req">{{ settings.t('commands.required') }}</span>
                      <span class="field-key mono">{{ optionKey(option) }}</span>
                    </span>
                    <input
                      class="input"
                      :class="{ 'input--mono': ['hex', 'dec', 'bin'].includes(option.value.toLowerCase()) }"
                      :value="(values[optionKey(option)] as string) ?? ''"
                      :placeholder="valueHint(option.value)"
                      :inputmode="option.value.toLowerCase() === 'dec' ? 'numeric' : 'text'"
                      autocapitalize="off"
                      spellcheck="false"
                      @input="setValue(optionKey(option), ($event.target as HTMLInputElement).value)"
                    />
                    <span
                      v-if="validateValue(option.value, (values[optionKey(option)] as string) ?? '')"
                      class="field-help field-help--warn"
                    >
                      {{ validateValue(option.value, (values[optionKey(option)] as string) ?? '') }}
                    </span>
                    <span v-else-if="optionText(option)" class="field-help">{{ optionText(option) }}</span>
                  </label>
                </template>
              </div>

              <button v-if="hiddenCount > 0" class="more btn btn--ghost btn--sm" @click="showAll = true">
                <ChevronDown :size="14" />
                {{ settings.t('commands.moreOptions', { count: hiddenCount }) }}
              </button>
              <button
                v-else-if="showAll && orderedOptions.length > COLLAPSED_COUNT + 2"
                class="more btn btn--ghost btn--sm"
                @click="showAll = false"
              >
                {{ settings.t('commands.fewerOptions') }}
              </button>
            </div>
          </section>

          <!-- Examples -->
          <section v-if="command.examples.length" class="panel slot-examples">
            <div class="panel-head">
              <h3 class="panel-title">{{ settings.t('commands.examples') }}</h3>
              <span class="panel-hint">{{ settings.t('commands.exampleHint') }}</span>
            </div>
            <div class="panel-body examples">
              <button v-for="example in command.examples" :key="example.cmd" class="example" @click="loadLine(example.cmd)">
                <span class="example__cmd mono">{{ example.cmd }}</span>
                <span v-if="example.note" class="example__note">{{ example.note }}</span>
              </button>
            </div>
          </section>
        </div>

        <div class="layout__run">
          <!-- Command line + run -->
          <section class="panel runbox slot-run">
            <div class="panel-body">
              <div class="runbox__label">
                <span class="field-label">{{ settings.t('commands.commandLine') }}</span>
                <button v-if="manualLine !== null" class="link" @click="manualLine = null">
                  {{ settings.t('commands.resetToForm') }}
                </button>
              </div>
              <div class="runbox__line">
                <span class="runbox__prompt mono">pm3 ›</span>
                <input
                  class="runbox__input mono"
                  :value="line"
                  autocapitalize="off"
                  autocomplete="off"
                  spellcheck="false"
                  @input="onLineInput"
                  @keydown.enter.prevent="run"
                />
                <button class="icon-btn" :title="settings.t('commands.copyCommand')" @click="copyLine">
                  <Check v-if="copied" :size="14" />
                  <Copy v-else :size="14" />
                </button>
              </div>

              <p v-if="missing.length" class="runbox__missing">
                {{ settings.t('commands.missing', { fields: missing.join(', ') }) }}
              </p>

              <RouterLink v-if="!connection.isConnected" to="/" class="btn btn--outline btn--lg btn--block">
                <PlugZap :size="15" />
                {{ settings.t('commands.connectToRun') }}
              </RouterLink>
              <button v-else-if="running" class="btn btn--danger btn--lg btn--block" @click="stop">
                <Square :size="13" fill="currentColor" />
                {{ settings.t('commands.stop') }}
              </button>
              <button v-else class="btn btn--primary btn--lg btn--block" :disabled="!canRun" @click="run">
                <Play :size="14" fill="currentColor" />
                {{ store.running ? settings.t('commands.busy') : settings.t('commands.run') }}
              </button>

              <p v-if="resultNote" class="runbox__result" :class="resultNote.ok ? 'runbox__result--ok' : 'runbox__result--fail'">
                {{ resultNote.text }}
              </p>
            </div>
          </section>

          <CommandOutput
            class="slot-output"
            :text="output"
            :running="running"
            :placeholder="settings.t('commands.runHint')"
            @clear="clearOutput"
          />

          <p class="usage mono slot-usage">{{ command.usage }}</p>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.command-page {
  max-width: 1180px;
}

.back {
  margin: -6px 0 14px -8px;
}

.muted-note {
  color: var(--muted);
  font-size: 13px;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.head__text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.head__group {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--accent-strong);
}

.head__name {
  font-size: 21px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--text);
  word-break: break-word;
}

.star--on {
  color: var(--warning);
  border-color: var(--warning-dim);
}

.description {
  max-width: 760px;
  margin: 10px 0 16px;
  color: var(--text-soft);
  font-size: 13.5px;
  line-height: 1.6;
}

.notes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--panel);
  color: var(--text-soft);
  font-size: 12.5px;
  line-height: 1.45;
}

.note svg {
  flex: none;
  margin-top: 1px;
  color: var(--muted);
}

.note--warn {
  border-color: var(--warning-dim);
  background: var(--warning-dim);
}

.note--warn svg {
  color: var(--warning);
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  align-items: start;
  gap: 16px;
}

.layout__form,
.layout__run {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.layout__run {
  position: sticky;
  top: 16px;
}

.panel-hint {
  font-size: 12px;
  color: var(--faint);
}

.fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-label {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: var(--text-soft);
  font-size: 12.5px;
  text-transform: capitalize;
}

.field-key {
  margin-left: auto;
  font-size: 11px;
  color: var(--faint);
  text-transform: none;
}

.field-help {
  font-size: 12px;
  line-height: 1.45;
  color: var(--muted);
}

.field-help--warn {
  color: var(--warning);
}

.req {
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--accent-dim);
  color: var(--accent-strong);
  font-size: 10.5px;
  font-weight: 600;
  text-transform: none;
}

.flag {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  padding: 2px 0;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}

.flag .switch {
  margin-top: 1px;
}

.flag__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.flag__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-soft);
}

.flag--on .flag__title {
  color: var(--text);
}

.flag__key {
  font-size: 11px;
  color: var(--faint);
}

.more {
  margin-top: 14px;
  margin-left: -8px;
}

.examples {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.example {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--panel-inset);
  text-align: left;
  transition:
    border-color var(--transition),
    background var(--transition);
}

.example:hover {
  border-color: var(--border-accent);
  background: var(--accent-faint);
}

.example__cmd {
  font-size: 12px;
  color: var(--text);
  word-break: break-word;
}

.example__note {
  font-size: 12px;
  line-height: 1.45;
  color: var(--muted);
}

.runbox .panel-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 14px;
}

.runbox__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.link {
  color: var(--accent-strong);
  font-size: 12px;
  font-weight: 500;
}

.runbox__line {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 6px 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-deep);
  transition:
    border-color var(--transition),
    box-shadow var(--transition);
}

.runbox__line:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-faint);
}

.runbox__prompt {
  flex: none;
  font-size: 12px;
  color: var(--accent);
}

.runbox__input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  outline: none;
}

.runbox__missing {
  font-size: 12px;
  color: var(--warning);
}

.runbox__result {
  font-size: 12px;
  text-align: center;
}

.runbox__result--ok {
  color: var(--success);
}

.runbox__result--fail {
  color: var(--danger);
}

.usage {
  font-size: 11px;
  line-height: 1.5;
  color: var(--faint);
  word-break: break-word;
}

@media (max-width: 1000px) {
  /* One column: fill in the form, run it, read the output, then examples. */
  .layout {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }

  .layout__form,
  .layout__run {
    display: contents;
  }

  .slot-options {
    order: 1;
  }

  .slot-run {
    order: 2;
  }

  .slot-output {
    order: 3;
  }

  .slot-examples {
    order: 4;
  }

  .slot-usage {
    order: 5;
  }
}

@media (max-width: 860px) {
  .command-page {
    padding: 14px 16px calc(var(--tabbar-height) + 28px + env(safe-area-inset-bottom));
  }

  .head__name {
    font-size: 18px;
  }
}
</style>
