import { useEffect, useRef } from 'react'

const SWIPE_THRESHOLD = 80
const SWIPE_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

// Swipe a card sideways: past the threshold (or flicked) to the right runs onRight, to the left onLeft;
// otherwise it springs back. Put wrapperRef and handlers on the wrapper, cardRef on the card that moves.
export default function useSwipe({ onRight, onLeft, disabled }) {
  const wrapperRef = useRef(null)
  const cardRef = useRef(null)
  const swipe = useRef(null)

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const handleDown = (e) => {
      if (disabled) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (e.target.closest?.('.drag-handle, .card-move, .subtask-toggle')) return
      swipe.current = {
        startX: e.clientX,
        active: false,
        pointerId: e.pointerId,
        dx: 0,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocity: 0,
      }
    }
    wrapper.addEventListener('pointerdown', handleDown, { capture: true })
    return () => wrapper.removeEventListener('pointerdown', handleDown, { capture: true })
  }, [disabled])

  function resetCard() {
    const card = cardRef.current
    if (!card) return
    card.style.transition = `transform 200ms ${SWIPE_EASING}`
    card.style.transform = 'translateX(0)'
    card.addEventListener('transitionend', () => { card.style.transition = '' }, { once: true })
  }

  function handleSwipeMove(e) {
    const s = swipe.current
    if (!s) return

    const dx = e.clientX - s.startX

    if (Math.abs(dx) < 8) return

    if (!s.active) {
      s.active = true
      wrapperRef.current?.setPointerCapture(s.pointerId)
    }

    const now = performance.now()
    const dt = now - s.lastTime
    if (dt > 0) {
      s.velocity = (e.clientX - s.lastX) / dt
    }
    s.lastX = e.clientX
    s.lastTime = now

    s.dx = dx

    const progress = Math.min(Math.abs(dx) / SWIPE_THRESHOLD, 1)
    wrapperRef.current?.style.setProperty('--swipe-progress', progress)

    if (wrapperRef.current) {
      wrapperRef.current.dataset.swipeDir = dx >= 0 ? 'right' : 'left'
    }

    const card = cardRef.current
    if (!card) return

    const MAGNET_ZONE = 24
    const distance = Math.abs(dx)

    let dxAdjusted = dx

    if (distance > SWIPE_THRESHOLD) {
      const extra = distance - SWIPE_THRESHOLD
      dxAdjusted = Math.sign(dx) * (SWIPE_THRESHOLD + extra * 0.35)
    }

    if (distance > SWIPE_THRESHOLD - MAGNET_ZONE && distance < SWIPE_THRESHOLD) {
      const t = (distance - (SWIPE_THRESHOLD - MAGNET_ZONE)) / MAGNET_ZONE
      dxAdjusted += Math.sign(dx) * t * 6
    }

    card.style.transform = `translateX(${dxAdjusted}px)`
  }

  function handleSwipeUp() {
    const s = swipe.current
    if (!s) return

    try {
      wrapperRef.current?.releasePointerCapture(s.pointerId)
    } catch {}

    if (!s.active) { swipe.current = null; return }

    if (wrapperRef.current) wrapperRef.current.removeAttribute('data-swipe-dir')
    const dx = s.dx
    const velocity = s.velocity ?? 0
    const VELOCITY_THRESHOLD = 0.5
    const card = cardRef.current
    wrapperRef.current?.style.removeProperty('--swipe-progress')
    swipe.current = null

    const shouldComplete = dx > SWIPE_THRESHOLD || (velocity > VELOCITY_THRESHOLD && dx > 0)
    const shouldDelete = dx < -SWIPE_THRESHOLD || (velocity < -VELOCITY_THRESHOLD && dx < 0)

    if (shouldComplete) {
      if (card) {
        card.style.transition = `transform 200ms ${SWIPE_EASING}, opacity 180ms ease-out`
        card.style.transform = 'translateX(110%)'
        card.style.opacity = '0'
      }
      setTimeout(() => {
        onRight()
        if (card) { card.style.transition = ''; card.style.transform = ''; card.style.opacity = '' }
      }, 160)
    } else if (shouldDelete) {
      if (card) { card.style.transition = `transform 200ms ${SWIPE_EASING}`; card.style.transform = 'translateX(-110%)' }
      setTimeout(() => {
        onLeft()
        if (card) { card.style.transition = ''; card.style.transform = '' }
      }, 200)
    } else {
      resetCard()
    }
  }

  function handleSwipeCancel() {
    const s = swipe.current
    if (s?.active) {
      try { wrapperRef.current?.releasePointerCapture(s.pointerId) } catch {}
      resetCard()
    }
    if (wrapperRef.current) wrapperRef.current.removeAttribute('data-swipe-dir')
    wrapperRef.current?.style.removeProperty('--swipe-progress')
    swipe.current = null
  }

  return {
    wrapperRef,
    cardRef,
    handlers: { onPointerMove: handleSwipeMove, onPointerUp: handleSwipeUp, onPointerCancel: handleSwipeCancel },
  }
}
