import { useLayoutEffect, useState } from 'react'

type Theme = 'dark' | 'light'
type Density = 'comfortable' | 'compact'

export type DisplayPreferences = {
  theme: Theme
  setTheme: (theme: Theme) => void
  density: Density
  setDensity: (density: Density) => void
}

const themeKey = 'football-analytics-theme'
const densityKey = 'football-analytics-density'

function readPreference(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Preferences still apply for this visit when storage is unavailable.
  }
}

export function useTheme(): DisplayPreferences & { toggleTheme: () => void } {
  const [theme, updateTheme] = useState<Theme>(() => readPreference(themeKey) === 'light' ? 'light' : 'dark')
  const [density, updateDensity] = useState<Density>(() => readPreference(densityKey) === 'compact' ? 'compact' : 'comfortable')

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  function setTheme(value: Theme) {
    updateTheme(value)
    savePreference(themeKey, value)
  }

  function setDensity(value: Density) {
    updateDensity(value)
    savePreference(densityKey, value)
  }

  return { theme, setTheme, density, setDensity, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') }
}
