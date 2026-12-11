import { ref } from 'vue'
import { defineStore } from 'pinia'

const RECENT_KEY = 'pm3-studio.commands.recent'
const FAVORITES_KEY = 'pm3-studio.commands.favorites'
const MAX_RECENT = 12

export interface RecentCommand {
  name: string
  line: string
  at: number
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* localStorage can be unavailable in private webviews */
  }
}

/** Recent and starred commands, and whether a command page is running one. */
export const useCommandsStore = defineStore('commands', () => {
  const recent = ref<RecentCommand[]>(read(RECENT_KEY, []))
  const favorites = ref<string[]>(read(FAVORITES_KEY, []))
  const running = ref(false)

  function remember(name: string, line: string) {
    recent.value = [{ name, line, at: Date.now() }, ...recent.value.filter((item) => item.line !== line)].slice(
      0,
      MAX_RECENT,
    )
    write(RECENT_KEY, recent.value)
  }

  function clearRecent() {
    recent.value = []
    write(RECENT_KEY, [])
  }

  function isFavorite(name: string) {
    return favorites.value.includes(name)
  }

  function toggleFavorite(name: string) {
    favorites.value = isFavorite(name)
      ? favorites.value.filter((item) => item !== name)
      : [...favorites.value, name]
    write(FAVORITES_KEY, favorites.value)
  }

  return { recent, favorites, running, remember, clearRecent, isFavorite, toggleFavorite }
})
