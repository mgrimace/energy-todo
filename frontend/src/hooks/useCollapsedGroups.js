import { useEffect, useState } from 'react'

// Length of one standard motion beat, read from the --motion-standard token ("150ms ease").
const motionBeatMs = () => {
  const [, value, unit] = /([\d.]+)(ms|s)/.exec(getComputedStyle(document.documentElement).getPropertyValue('--motion-standard')) ?? []
  return value ? parseFloat(value) * (unit === 's' ? 1000 : 1) : 0
}
const COLLAPSED_KEY = 'energy-todo-collapsed'
const loadCollapsed = () => {
  try { return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY)) ?? []) } catch { return new Set() }
}

// Which parents have their subtasks folded away (remembered on this device), and the short fade when one
// opens or closes. While `forceOpen` is true (searching, filtering by tag) everything shows.
export default function useCollapsedGroups(forceOpen) {
  // Collapsed parents are a per-device view preference.
  const [collapsed, setCollapsed] = useState(loadCollapsed)
  useEffect(() => {
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])) } catch { /* not remembered */ }
  }, [collapsed])
  const setCollapsedFor = (id, closed) => setCollapsed(prev => {
    const next = new Set(prev)
    if (closed) next.add(id)
    else next.delete(id)
    return next
  })

  // Opening or closing a group fades and settles its subtasks over one standard beat (150ms).
  // Closing keeps them mounted until the beat ends; reduced motion skips straight to the end state.
  const [motion, setMotion] = useState(null)
  const toggleGroup = (id, close) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) return setCollapsedFor(id, close)
    setMotion({ id, kind: close ? 'closing' : 'opening' })
    if (!close) setCollapsedFor(id, false)
    setTimeout(() => {
      if (close) setCollapsedFor(id, true)
      setMotion(null)
    }, motionBeatMs())
  }

  const isCollapsed = id => !forceOpen && collapsed.has(id)

  return { isCollapsed, setCollapsedFor, toggleGroup, motion }
}
