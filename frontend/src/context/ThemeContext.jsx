import { createContext, useContext, useLayoutEffect, useMemo, useState } from 'react'
import { themes } from '../themes'
import { applyTheme } from '../themes/themeManager'
import { buildCustomTheme, CUSTOM_ID } from '../lib/customTheme'

const MODE_STORAGE_KEY = 'todo_mode'
const THEME_STORAGE_KEY = 'todo_theme'
const CUSTOM_STORAGE_KEY = 'todo_custom_theme'
const DEFAULT_THEME_ID = 'default'
const ThemeContext = createContext(null)

const readStoredMode = () => {
  try {
    const value = window.localStorage.getItem(MODE_STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

const readStoredThemeId = () => {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return value === CUSTOM_ID || themes.some(theme => theme.id === value) ? value : null
  } catch {
    return null
  }
}

// Only the changed colours are stored: { base: themeId, light: {...}, dark: {...} }
const readStoredCustom = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(CUSTOM_STORAGE_KEY))
    return value && typeof value.base === 'string' ? value : null
  } catch {
    return null
  }
}

const getInitialMode = () => {
  const storedMode = readStoredMode()
  if (storedMode) return storedMode

  try {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    return prefersDark ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(getInitialMode)
  const [themeId, setThemeId] = useState(() => readStoredThemeId() || DEFAULT_THEME_ID)

  const [custom, setCustom] = useState(readStoredCustom)
  const allThemes = useMemo(() => {
    const customTheme = buildCustomTheme(themes, custom)
    return customTheme ? [...themes, customTheme] : themes
  }, [custom])
  const selectedTheme = allThemes.find(theme => theme.id === themeId) || allThemes[0]

  useLayoutEffect(() => {
    applyTheme(selectedTheme, mode)
    document.documentElement.classList.toggle('dark', mode === 'dark')

    const iconHref = mode === 'dark' ? '/icons/icon-dark.svg' : '/icons/icon-light.svg'
    const appIcon = document.getElementById('app-icon')
    const appleTouchIcon = document.getElementById('apple-touch-icon')
    if (appIcon) {
      appIcon.setAttribute('href', iconHref)
    }
    if (appleTouchIcon) {
      appleTouchIcon.setAttribute('href', iconHref)
    }

    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, mode)
      window.localStorage.setItem(THEME_STORAGE_KEY, selectedTheme.id)
      if (custom) window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(custom))
      else window.localStorage.removeItem(CUSTOM_STORAGE_KEY)
    } catch {
      // ignore storage failures in private/restricted browsing modes
    }
  }, [mode, selectedTheme, custom])

  const value = useMemo(() => {
    const toggleMode = () => setMode(prev => (prev === 'dark' ? 'light' : 'dark'))

    // Changing a colour moves to "Custom". It starts from whatever theme is showing, so nothing jumps.
    const setColor = (key, color) => {
      const start = themeId === CUSTOM_ID && custom ? custom : { base: selectedTheme.id, light: {}, dark: {} }
      setCustom({ ...start, [mode]: { ...start[mode], [key]: color } })
      setThemeId(CUSTOM_ID)
    }
    // Drops the custom colours and goes back to the theme they started from.
    const resetColors = () => {
      setThemeId(custom?.base || DEFAULT_THEME_ID)
      setCustom(null)
    }

    return {
      themes: allThemes,
      setColor,
      resetColors,
      hasCustom: Boolean(custom),
      mode,
      setMode,
      toggleMode,
      themeId,
      setThemeId,
      selectedTheme
    }
  }, [mode, themeId, custom, allThemes, selectedTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider')
  }
  return context
}
