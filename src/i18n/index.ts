import { ref, watch } from 'vue'
import { locales, messages, type Locale } from './messages'

const storageKey = 'snowbonanza-locale'

function readLocale(): Locale {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'en' || saved === 'et' || saved === 'fi') return saved
  } catch {
    // Private browsing can block storage. Fall through to the browser language.
  }

  const language = navigator.language.toLowerCase()
  if (language.startsWith('et')) return 'et'
  if (language.startsWith('fi')) return 'fi'
  return 'en'
}

export const locale = ref<Locale>(readLocale())

export function setLocale(next: Locale) {
  locale.value = next
}

export function t(path: string, vars?: Record<string, string | number>) {
  const value = path.split('.').reduce<unknown>((node, part) => {
    if (node && typeof node === 'object' && part in node) {
      return (node as Record<string, unknown>)[part]
    }
    return undefined
  }, messages[locale.value])

  if (typeof value !== 'string') return path
  if (!vars) return value
  return value.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''))
}

watch(
  locale,
  (value) => {
    document.documentElement.lang = value
    try {
      localStorage.setItem(storageKey, value)
    } catch {
      // The choice still applies for this visit.
    }
  },
  { immediate: true },
)

export { locales }
export type { Locale }
