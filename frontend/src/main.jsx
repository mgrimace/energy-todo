import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import './styles.css'

// Browsers snap a 1px border differently: Chrome to whole CSS pixels (1px), Firefox to whole device pixels
// (1/1.2px at 1.2x). Ask the browser what a hairline really is and build every tab overlap and offset from
// that, so they agree with the borders in any browser at any display scale.
const setHairline = () => {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;visibility:hidden;width:0;height:0;border-bottom:1px solid'
  document.body.appendChild(probe)
  const hairline = getComputedStyle(probe).borderBottomWidth
  probe.remove()
  document.documentElement.style.setProperty('--border-hairline', parseFloat(hairline) > 0 ? hairline : '1px')
}
setHairline()
window.addEventListener('resize', setHairline)

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>
)
