import React from 'react'
import { CardsIcon, RowsIcon, TabsIcon } from '@phosphor-icons/react'

const STORAGE_KEY = 'energy-todo-tint-targets'

const TARGETS = [
  { key: 'header', label: 'Header tint', Icon: TabsIcon },
  { key: 'list', label: 'List tint', Icon: RowsIcon },
  { key: 'cards', label: 'Card background', Icon: CardsIcon },
]

const readStored = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY))
    return { header: parsed?.header !== false, list: parsed?.list !== false, cards: parsed?.cards !== false }
  } catch {
    return { header: true, list: true, cards: true }
  }
}

const storeValue = value => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export default function TintToggles() {
  const [enabled, setEnabled] = React.useState(readStored)

  React.useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.tintHeader = enabled.header ? 'on' : 'off'
    root.dataset.tintList = enabled.list ? 'on' : 'off'
    root.dataset.cardBg = enabled.cards ? 'on' : 'off'
    storeValue(enabled)
  }, [enabled])

  const toggle = key => setEnabled(previous => ({ ...previous, [key]: !previous[key] }))

  return (
    <div className="tint-toggles" role="group" aria-label="Tint">
      <span className="tint-toggles-label">Tint:</span>
      {TARGETS.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          className="icon-toggle"
          aria-pressed={enabled[key]}
          aria-label={label}
          title={`${label}: ${enabled[key] ? 'on' : 'off'}`}
          onClick={() => toggle(key)}
        >
          <Icon size={16} weight="regular" aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}