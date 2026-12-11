<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronDown, ChevronRight, History, PlugZap, Search, Star, X } from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useConnectionStore } from '@/stores/connection'
import { useCommandsStore } from '@/stores/commands'
import { QUICK_ACTIONS, type QuickAction } from '@/data/quickActions'
import {
  SECTIONS,
  buildGroups,
  loadCatalog,
  searchCommands,
  summary,
  type CommandCatalog,
  type CommandGroup,
  type CommandSpec,
} from '@/services/commandCatalog'

const router = useRouter()
const settings = useSettingsStore()
const connection = useConnectionStore()
const store = useCommandsStore()

const catalog = shallowRef<CommandCatalog | null>(null)
const query = ref('')
const openGroups = ref(new Set<string>())

onMounted(async () => {
  catalog.value = await loadCatalog()
})

const groups = computed<CommandGroup[]>(() => (catalog.value ? buildGroups(catalog.value.commands) : []))

const sections = computed(() =>
  SECTIONS.map((section) => ({
    ...section,
    groups: groups.value.filter((group) => group.section === section.id),
  })).filter((section) => section.groups.length),
)

const results = computed<CommandSpec[]>(() =>
  catalog.value && query.value.trim() ? searchCommands(catalog.value.commands, query.value) : [],
)

const favorites = computed<CommandSpec[]>(() =>
  catalog.value
    ? store.favorites
        .map((name) => catalog.value!.byName.get(name))
        .filter((command): command is CommandSpec => Boolean(command))
    : [],
)

const searchPlaceholder = computed(() =>
  settings.t('commands.search', { count: catalog.value ? Math.floor(catalog.value.commands.length / 100) * 100 : 900 }),
)

function openCommand(name: string, line?: string, run = false) {
  void router.push({ name: 'command', query: { name, ...(line ? { line } : {}), ...(run ? { run: '1' } : {}) } })
}

function openAction(action: QuickAction) {
  openCommand(action.command, action.line, Boolean(action.autorun) && connection.isConnected)
}

function toggleGroup(id: string) {
  const next = new Set(openGroups.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  openGroups.value = next
}
</script>

<template>
  <div class="page commands-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">{{ settings.t('commands.title') }}</h1>
        <p class="page-subtitle">{{ settings.t('commands.subtitle') }}</p>
      </div>
    </header>

    <div class="search input-with-icon">
      <Search :size="15" />
      <input
        v-model="query"
        class="input search__input"
        type="search"
        :placeholder="searchPlaceholder"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
      <button v-if="query" class="icon-btn search__clear" :title="settings.t('common.close')" @click="query = ''">
        <X :size="14" />
      </button>
    </div>

    <!-- Search results -->
    <section v-if="query.trim()" class="block">
      <p v-if="!catalog" class="muted-note">{{ settings.t('commands.loading') }}</p>
      <p v-else-if="!results.length" class="muted-note">{{ settings.t('commands.noResults', { query }) }}</p>
      <div v-else class="rows panel">
        <button v-for="command in results" :key="command.name" class="row" @click="openCommand(command.name)">
          <span class="row__text">
            <span class="row__name mono">{{ command.name }}</span>
            <span class="row__summary">{{ summary(command) }}</span>
          </span>
          <ChevronRight :size="15" class="row__chevron" />
        </button>
      </div>
    </section>

    <template v-else>
      <RouterLink v-if="!connection.isConnected" to="/" class="connect-banner">
        <PlugZap :size="17" />
        <span>{{ settings.t('commands.notConnected') }}</span>
        <span class="connect-banner__cta">{{ settings.t('commands.connect') }}<ChevronRight :size="14" /></span>
      </RouterLink>

      <!-- Quick actions -->
      <section v-for="group in QUICK_ACTIONS" :key="group.id" class="block">
        <h2 class="block-title">{{ group.title }}</h2>
        <div class="actions">
          <button v-for="action in group.actions" :key="action.id" class="action" @click="openAction(action)">
            <span class="action__icon"><component :is="action.icon" :size="17" :stroke-width="1.8" /></span>
            <span class="action__text">
              <span class="action__title">{{ action.title }}</span>
              <span class="action__body">{{ action.body }}</span>
            </span>
          </button>
        </div>
      </section>

      <!-- Starred -->
      <section v-if="favorites.length" class="block">
        <h2 class="block-title"><Star :size="13" />{{ settings.t('commands.favorites') }}</h2>
        <div class="rows panel">
          <button v-for="command in favorites" :key="command.name" class="row" @click="openCommand(command.name)">
            <span class="row__text">
              <span class="row__name mono">{{ command.name }}</span>
              <span class="row__summary">{{ summary(command) }}</span>
            </span>
            <ChevronRight :size="15" class="row__chevron" />
          </button>
        </div>
      </section>

      <!-- Recent -->
      <section v-if="store.recent.length" class="block">
        <h2 class="block-title">
          <History :size="13" />{{ settings.t('commands.recent') }}
          <button class="btn btn--ghost btn--sm block-title__action" @click="store.clearRecent()">
            {{ settings.t('commands.clearRecent') }}
          </button>
        </h2>
        <div class="rows panel">
          <button
            v-for="item in store.recent.slice(0, 6)"
            :key="item.line"
            class="row"
            @click="openCommand(item.name, item.line)"
          >
            <span class="row__text">
              <span class="row__name mono truncate">{{ item.line }}</span>
            </span>
            <ChevronRight :size="15" class="row__chevron" />
          </button>
        </div>
      </section>

      <!-- Browse everything -->
      <section class="block">
        <h2 class="block-title">{{ settings.t('commands.browse') }}</h2>
        <p v-if="!catalog" class="muted-note">{{ settings.t('commands.loading') }}</p>
        <div v-for="section in sections" :key="section.id" class="section">
          <div class="section__head">
            <span class="section__label">{{ section.label }}</span>
            <span class="section__hint">{{ section.hint }}</span>
          </div>
          <div class="rows panel">
            <template v-for="group in section.groups" :key="group.id">
              <button class="row row--group" :aria-expanded="openGroups.has(group.id)" @click="toggleGroup(group.id)">
                <span class="row__text">
                  <span class="row__title">{{ group.label }}</span>
                  <span class="row__meta mono">{{ group.id }} · {{ settings.t('commands.count', { count: group.commands.length }) }}</span>
                </span>
                <ChevronDown :size="15" class="row__chevron" :class="{ 'row__chevron--open': openGroups.has(group.id) }" />
              </button>
              <div v-if="openGroups.has(group.id)" class="group-list">
                <button
                  v-for="command in group.commands"
                  :key="command.name"
                  class="row row--nested"
                  @click="openCommand(command.name)"
                >
                  <span class="row__text">
                    <span class="row__name mono">{{ command.name }}</span>
                    <span class="row__summary">{{ summary(command) }}</span>
                  </span>
                  <ChevronRight :size="15" class="row__chevron" />
                </button>
              </div>
            </template>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.commands-page {
  max-width: 980px;
}

.search {
  position: sticky;
  top: 0;
  z-index: 5;
  margin: 0 -4px 22px;
  padding: 4px;
  background: var(--bg);
}

.search svg {
  left: 16px;
}

.search__input {
  height: 40px;
  padding-left: 36px;
  padding-right: 36px;
  font-size: 13.5px;
}

.search__input::-webkit-search-cancel-button {
  display: none;
}

.search__clear {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
}

.block {
  margin-bottom: 26px;
}

.block-title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--muted);
}

.block-title__action {
  margin-left: auto;
  text-transform: none;
  letter-spacing: 0;
}

.muted-note {
  color: var(--muted);
  font-size: 13px;
}

.connect-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 24px;
  padding: 12px 14px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-lg);
  background: var(--accent-faint);
  color: var(--text-soft);
  font-size: 13px;
  line-height: 1.45;
  transition: background var(--transition);
}

.connect-banner svg {
  flex: none;
  color: var(--accent);
}

.connect-banner:hover {
  background: var(--accent-dim);
}

.connect-banner__cta {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  color: var(--accent-strong);
  font-weight: 600;
  white-space: nowrap;
}

/* Quick actions */
.actions {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 10px;
}

.action {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--panel);
  text-align: left;
  transition:
    background var(--transition),
    border-color var(--transition);
  -webkit-tap-highlight-color: transparent;
}

.action:hover {
  background: var(--panel-hover);
  border-color: var(--border-strong);
}

.action:active {
  transform: scale(0.99);
}

.action__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-md);
  background: var(--accent-dim);
  color: var(--accent-strong);
}

.action__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.action__title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
}

.action__body {
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--muted);
}

/* Rows */
.rows {
  overflow: hidden;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 14px;
  border-top: 1px solid var(--border);
  text-align: left;
  transition: background var(--transition);
  -webkit-tap-highlight-color: transparent;
}

.row:first-child {
  border-top: 0;
}

.row:hover {
  background: var(--panel-hover);
}

.row__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.row__name {
  font-size: 12.5px;
  color: var(--text);
}

.row__title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
}

.row__summary {
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--muted);
}

.row__meta {
  font-size: 11px;
  color: var(--faint);
}

.row__chevron {
  flex: none;
  color: var(--faint);
  transition: transform var(--transition);
}

.row__chevron--open {
  transform: rotate(180deg);
}

.group-list {
  border-top: 1px solid var(--border);
  background: var(--panel-inset);
}

.row--nested {
  padding-left: 26px;
}

.section {
  margin-bottom: 16px;
}

.section__head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-bottom: 8px;
}

.section__label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
}

.section__hint {
  font-size: 12px;
  color: var(--faint);
}

@media (max-width: 860px) {
  .commands-page {
    padding: 18px 16px calc(var(--tabbar-height) + 28px + env(safe-area-inset-bottom));
  }

  .search {
    top: calc(var(--header-height) + env(safe-area-inset-top));
  }

  .actions {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .action {
    padding: 12px;
  }
}
</style>
