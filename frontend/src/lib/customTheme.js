// The "Custom" theme: a built-in theme plus only the colours the person has changed, per light/dark mode. The
// built-in theme files are never modified, and anything left unchanged keeps that theme's exact value.

export const CUSTOM_ID = 'custom'

export const COLOR_FIELDS = [
  { key: 'low', label: 'Low energy', token: 'energyLowAccent' },
  { key: 'medium', label: 'Medium energy', token: 'energyMediumAccent' },
  { key: 'high', label: 'High energy', token: 'energyHighAccent' },
  { key: 'accent', label: 'Accent', token: 'accent' },
  { key: 'background', label: 'Background', token: 'canvas' },
  { key: 'outline', label: 'Outline', token: 'border' },
  { key: 'list', label: 'List', token: 'surfaceAlt' },
]

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

// `amount` of `a` mixed into `b` (0 gives b, 1 gives a).
export const mix = (a, b, amount) => {
  const from = channels(a)
  const to = channels(b)
  return '#' + from.map((v, i) => Math.round(v * amount + to[i] * (1 - amount)).toString(16).padStart(2, '0')).join('')
}

const luminance = hex => {
  const [r, g, b] = channels(hex).map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const DARK_TEXT = '#1b1f23'
const LIGHT_TEXT = '#e6e8ea'
const READABLE = 4.5

// The text colour must be readable on the page (and a chosen card colour); keep the theme's own when it is.
const textFor = (preferred, surfaces) => {
  const worst = text => Math.min(...surfaces.map(surface => contrast(text, surface)))
  if (worst(preferred) >= READABLE) return preferred
  return worst(DARK_TEXT) >= worst(LIGHT_TEXT) ? DARK_TEXT : LIGHT_TEXT
}

export const hardToRead = palette => Math.min(contrast(palette.text, palette.canvas), contrast(palette.text, palette.surfaceAlt)) < READABLE

export function derivePalette(base, colors = {}) {
  if (!Object.keys(colors).length) return base
  const p = { ...base }
  const { low, medium, high, accent, background, outline, list } = colors

  if (background) p.canvas = background
  if (list) p.surfaceAlt = list
  // A new background alone should still give a matching set, so cards and lines follow it unless chosen too.
  if (background || list) {
    // An unchosen card colour is about to be derived from the page, so only a chosen one affects the text.
    p.text = textFor(base.text, list ? [p.canvas, list] : [p.canvas])
    p.textMuted = mix(p.text, p.canvas, 0.8)
    if (!list) p.surfaceAlt = mix(p.text, p.canvas, 0.04)
    p.surface = mix(p.surfaceAlt, p.canvas, 0.5)
    p.hover = mix(p.text, p.surfaceAlt, 0.08)
    if (!outline) p.border = mix(p.text, p.canvas, 0.16)
    p.borderStrong = mix(p.text, p.border, 0.15)
    p.textInverse = p.canvas
  }
  if (outline) {
    p.border = outline
    p.borderStrong = mix(p.text, outline, 0.15)
  }
  if (accent) {
    p.accent = accent
    p.accentHover = mix(p.text, accent, 0.25)
    p.accentSubtle = mix(accent, p.canvas, 0.15)
    p.focus = accent
  }
  for (const [name, color] of [['Low', low], ['Medium', medium], ['High', high]]) {
    if (color) p[`energy${name}Accent`] = color
    if (color || background) {
      const strong = p[`energy${name}Accent`]
      p[`energy${name}Bg`] = mix(strong, p.canvas, 0.16)
      p[`energy${name}Text`] = mix(strong, p.text, 0.35)
    }
  }
  return p
}

export const buildCustomTheme = (themes, custom) => {
  if (!custom) return null
  const base = themes.find(theme => theme.id === custom.base) || themes[0]
  return {
    id: CUSTOM_ID,
    name: 'Custom',
    palettes: { light: derivePalette(base.palettes.light, custom.light), dark: derivePalette(base.palettes.dark, custom.dark) },
  }
}
