<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Check, Copy, Eraser } from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { copyText } from '@/utils/format'

const props = defineProps<{
  text: string
  running: boolean
  /** Shown above the output while there is none yet. */
  placeholder?: string
}>()

const emit = defineEmits<{ clear: [] }>()

const settings = useSettingsStore()
const scroller = ref<HTMLElement | null>(null)
const copied = ref(false)
let stickToBottom = true

type Tone = 'ok' | 'fail' | 'warn' | 'info' | 'dim' | 'hint' | 'plain'

/** The client prefixes lines with [+] [-] [!] [=] [#] [?]; colour by that. */
function toneOf(line: string): Tone {
  const match = line.match(/^\s*\[(\+|-|!!|!|=|#|\?|\/|\\|\||usb|bt|tcp)\]/)
  if (!match) return 'plain'
  switch (match[1]) {
    case '+':
      return 'ok'
    case '-':
    case '!!':
      return 'fail'
    case '!':
      return 'warn'
    case '=':
      return 'info'
    case '?':
      return 'hint'
    default:
      return 'dim'
  }
}

const lines = computed(() =>
  props.text
    .replace(/\n+$/, '')
    .split('\n')
    .map((text, index) => ({ id: index, text, tone: toneOf(text) })),
)

const hasOutput = computed(() => props.text.trim().length > 0)

function onScroll() {
  const el = scroller.value
  if (!el) return
  stickToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}

watch(
  () => props.text,
  async () => {
    if (!stickToBottom) return
    await nextTick()
    const el = scroller.value
    if (el) el.scrollTop = el.scrollHeight
  },
)

watch(
  () => props.running,
  (running) => {
    if (running) stickToBottom = true
  },
)

async function copy() {
  await copyText(props.text)
  copied.value = true
  window.setTimeout(() => (copied.value = false), 1400)
}
</script>

<template>
  <div class="output" :class="{ 'output--empty': !hasOutput }">
    <div class="output__bar">
      <span class="output__title">
        <span v-if="running" class="status-dot status-dot--busy output__pulse" />
        {{ settings.t('commands.output') }}
      </span>
      <div v-if="hasOutput" class="output__actions">
        <button class="icon-btn" :title="settings.t('common.copy')" @click="copy">
          <Check v-if="copied" :size="14" />
          <Copy v-else :size="14" />
        </button>
        <button class="icon-btn" :title="settings.t('commands.clearOutput')" :disabled="running" @click="emit('clear')">
          <Eraser :size="14" />
        </button>
      </div>
    </div>
    <div ref="scroller" class="output__body" @scroll="onScroll">
      <p v-if="!hasOutput" class="output__placeholder">
        {{ running ? settings.t('commands.waiting') : placeholder }}
      </p>
      <template v-else>
        <div v-for="line in lines" :key="line.id" class="line" :class="`line--${line.tone}`">{{ line.text || ' ' }}</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.output {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-deep);
  overflow: hidden;
}

.output__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 38px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--border);
  background: var(--panel);
}

.output__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-soft);
}

.output__pulse {
  animation: pulse 1.1s ease-in-out infinite;
}

@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}

.output__actions {
  display: flex;
  gap: 2px;
}

.output__body {
  flex: 1;
  min-height: 160px;
  max-height: min(62vh, 640px);
  overflow: auto;
  padding: 12px 14px;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  user-select: text;
  -webkit-user-select: text;
}

.output__placeholder {
  color: var(--faint);
  font-family: var(--font-sans);
  font-size: 12.5px;
}

.line {
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text-soft);
}

.line--ok {
  color: var(--success);
}

.line--fail {
  color: var(--danger);
}

.line--warn {
  color: var(--warning);
}

.line--info {
  color: var(--text);
}

.line--hint {
  color: var(--secondary);
}

.line--dim {
  color: var(--muted);
}
</style>
