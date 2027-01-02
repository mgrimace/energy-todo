import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CardsIcon, GearIcon, MoonIcon, RowsIcon, SunIcon, TabsIcon, XIcon } from '@phosphor-icons/react'
import { useTheme } from '../context/ThemeContext'
import { COLOR_FIELDS, hardToRead } from '../lib/customTheme'
import SettingsPreview from './SettingsPreview'

const STORAGE_KEY = 'energy-todo-tint-targets'

const DISPLAY = [
  { key: 'header', label: 'Header tint', Icon: TabsIcon, data: 'tintHeader' },
  { key: 'list', label: 'List tint', Icon: RowsIcon, data: 'tintList' },
  { key: 'cards', label: 'Card background', Icon: CardsIcon, data: 'cardBg' },
]

const readStored = () => {
  let parsed = null
  try {
    parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    // unreadable or restricted storage: everything on
  }
  return Object.fromEntries(DISPLAY.map(({ key }) => [key, parsed?.[key] !== false]))
}

// The gear in the footer and the dialog it opens. This component is always mounted, so the display choices are
// applied on load even though the dialog is closed.
export default function Settings() {
  const { mode, setMode, selectedTheme, setColor, resetColors, hasCustom } = useTheme()
  const [shown, setShown] = useState(readStored)
  const [open, setOpen] = useState(false)
  const dialogRef = useRef(null)
  const palette = selectedTheme.palettes[mode]

  useLayoutEffect(() => {
    for (const { key, data } of DISPLAY) document.documentElement.dataset[data] = shown[key] ? 'on' : 'off'
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(shown))
    } catch {
      // not remembered in restricted browsing modes
    }
  }, [shown])

  // showModal gives focus trapping, Escape to close and an inert page behind, with no library.
  useEffect(() => {
    if (open && !dialogRef.current.open) dialogRef.current.showModal()
  }, [open])

  return (
    <>
      <button type="button" className="icon-toggle settings-trigger" aria-label="Settings" title="Settings" onClick={() => setOpen(true)}>
        <GearIcon size={16} aria-hidden="true" />
      </button>

      {open ? (
        <dialog
          ref={dialogRef}
          className="settings-dialog"
          aria-labelledby="settings-title"
          onClose={() => setOpen(false)}
          // a press on the dimmed page around the panel closes it
          onPointerDown={event => { if (event.target === dialogRef.current) dialogRef.current.close() }}
        >
          <div className="settings-panel">
            <header className="settings-head">
              <h2 id="settings-title">Settings</h2>
              <button type="button" className="icon-toggle" aria-label="Close settings" onClick={() => dialogRef.current.close()}>
                <XIcon size={16} aria-hidden="true" />
              </button>
            </header>

            <section aria-labelledby="settings-display">
              <h3 id="settings-display">Display</h3>
              <div className="settings-segments" role="group" aria-label="Mode">
                {[['light', 'Light', SunIcon], ['dark', 'Dark', MoonIcon]].map(([value, label, Icon]) => (
                  <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>
                    <Icon size={16} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
              {DISPLAY.map(({ key, label, Icon }) => (
                <label key={key} className="settings-row">
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                  <input type="checkbox" checked={shown[key]} onChange={() => setShown(current => ({ ...current, [key]: !current[key] }))} />
                </label>
              ))}
            </section>

            <section aria-labelledby="settings-colours">
              <h3 id="settings-colours">Colours <span className="settings-hint">{selectedTheme.name}, {mode}</span></h3>
              <SettingsPreview />
              <div className="settings-colors">
                {COLOR_FIELDS.map(({ key, label, token }) => (
                  <label key={key} className="settings-row">
                    <input type="color" value={palette[token].toLowerCase()} onChange={event => setColor(key, event.target.value)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              {hardToRead(palette) ? <p className="settings-warning" role="status">Text may be hard to read on these colours.</p> : null}
              <button type="button" className="settings-reset" onClick={resetColors} disabled={!hasCustom}>
                Remove custom colours
              </button>
            </section>
          </div>
        </dialog>
      ) : null}
    </>
  )
}
