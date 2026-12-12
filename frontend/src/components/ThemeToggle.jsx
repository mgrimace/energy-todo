import { MoonIcon, SunIcon } from '@phosphor-icons/react'
import { useTheme } from '../context/ThemeContext'

export default function ThemeToggle() {
  const { mode, toggleMode } = useTheme()
  const label = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <button
      className="btn-icon theme-toggle"
      onClick={toggleMode}
      aria-label={label}
      title={label}
    >
      {mode === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
    </button>
  )
}