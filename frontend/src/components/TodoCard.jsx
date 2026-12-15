import { useEffect, useRef, useState } from 'react'
import EnergyBadge from './EnergyBadge'
import { ArrowElbowDownRightIcon, CircleDashedIcon, CircleHalfIcon, CircleIcon, CaretRightIcon, CaretDoubleDownIcon, CaretDoubleUpIcon, CheckIcon, SquareIcon, DotsSixVerticalIcon } from '@phosphor-icons/react'

const SWIPE_THRESHOLD = 80
const SWIPE_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

export default function TodoCard({ todo, onToggle, onDelete, onEditTitle, onEditTags, onToggleEnergy, dragHandleProps, isDraggingOverlay, onMoveToTop, onMoveToBottom, isFirst, isLast, nested, parentTitle, progress, onNestKey, collapsed, onToggleCollapse }) {
  const tags = Array.isArray(todo.tags) ? todo.tags : []
  const canMove = !isDraggingOverlay && typeof onMoveToTop === 'function' && typeof onMoveToBottom === 'function'
  const ProgressIcon = !progress ? null
    : progress.done === 0 ? CircleDashedIcon
    : progress.done < progress.total ? CircleHalfIcon
    : CircleIcon
  const progressLabel = progress ? `${progress.done} of ${progress.total} subtasks done` : ''
  const [isEditing, setIsEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(todo.title)

  // Swipe gesture refs
  const wrapperRef = useRef(null)
  const cardRef = useRef(null)
  const swipe = useRef(null)

  useEffect(() => {
    if (!isEditing) setDraftTitle(todo.title)
  }, [todo.title, isEditing])

  const startEditing = () => {
    setDraftTitle(todo.title)
    setIsEditing(true)
  }

  const cancelEditing = () => {
    setDraftTitle(todo.title)
    setIsEditing(false)
  }

  const saveEditing = async () => {
    const trimmed = draftTitle.trim()
    const parsedTags = [...trimmed.matchAll(/#(\w+)/g)].map(m => m[1])
    const cleanTitle = trimmed.replace(/#\w+/g, '').replace(/\s+/g, ' ').trim()

    if (!cleanTitle) {
      cancelEditing()
      return
    }

    const mergedTags = [...new Set([...todo.tags, ...parsedTags])]
    const titleChanged = cleanTitle !== todo.title
    const tagsChanged =
      mergedTags.length !== todo.tags.length ||
      mergedTags.some((t, i) => t !== todo.tags[i])

    try {
      if (titleChanged) await onEditTitle(cleanTitle)
      if (tagsChanged) await onEditTags(mergedTags)
      setIsEditing(false)
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error('failed to update todo', error)
      }
    }
  }

  const clickTag = async (tag) => {
    try {
      await onEditTags(tags.filter(t => t !== tag))
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error('failed to remove tag', error)
      }
    }
    setDraftTitle(todo.title + ' #' + tag)
    setIsEditing(true)
  }

  const handleTitleChange = async (event) => {
    const newValue = event.target.value
    const match = newValue.match(/#(\w+)([, ])$/)
    if (match) {
      const newTag = match[1]
      const nextTags = [...new Set([...tags, newTag])]
      try {
        await onEditTags(nextTags)
      } catch (error) {
        if (import.meta.env.DEV) {
          console.error('failed to add tag', error)
        }
      }
      setDraftTitle(newValue.slice(0, -match[0].length))
      return
    }
    setDraftTitle(newValue)
  }

  const toggleEnergy = async (event) => {
    const energyOrder = ['low', 'medium', 'high']
    const currentIndex = Math.max(energyOrder.indexOf(todo.energy), 0)
    const rect = event.currentTarget.getBoundingClientRect()
    const isLeft = event.clientX < rect.left + rect.width / 2
    const nextIndex = isLeft
      ? (currentIndex - 1 + energyOrder.length) % energyOrder.length
      : (currentIndex + 1) % energyOrder.length
    const nextEnergy = energyOrder[nextIndex]
    try {
      await onToggleEnergy(nextEnergy)
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error('failed to toggle todo energy', error)
      }
    }
  }

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const handleDown = (e) => {
      if (isEditing) return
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
  }, [isEditing])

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
        onToggle()
        if (card) { card.style.transition = ''; card.style.transform = ''; card.style.opacity = '' }
      }, 160)
    } else if (shouldDelete) {
      if (card) { card.style.transition = `transform 200ms ${SWIPE_EASING}`; card.style.transform = 'translateX(-110%)' }
      setTimeout(() => {
        onDelete()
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

  return (
    <div
      className="todo-swipe-wrapper"
      style={{
        '--swipe-accent-bg': `var(--energy-${todo.energy}-bg)`,
        '--swipe-accent-text': `var(--energy-${todo.energy}-text)`,
      }}
      ref={wrapperRef}
      onPointerMove={handleSwipeMove}
      onPointerUp={handleSwipeUp}
      onPointerCancel={handleSwipeCancel}
    >
      <div className="todo-swipe-bg" aria-hidden="true">
        <div className="swipe-complete">
          <span className="swipe-icon">
            {todo.completed ? <SquareIcon size={16} /> : <CheckIcon size={16} />}
          </span>
        </div>
        <div className="swipe-delete">Delete</div>
      </div>
      <article
        className={`card energy-${todo.energy} ${todo.completed ? 'is-complete' : ''} ${nested ? 'is-subtask' : ''}`}
        ref={cardRef}
        aria-label={`${todo.completed ? 'Completed: ' : ''}${todo.title}${parentTitle ? `, subtask of ${parentTitle}` : ''}`}
      >
      <div className={`card-left ${onToggleCollapse || ProgressIcon ? 'has-rail' : ''}`}>
        <button
          type="button"
          className="checkbox"
          onClick={onToggle}
          aria-pressed={todo.completed}
          aria-label={todo.completed ? 'Mark as incomplete' : 'Mark as complete'}
        >
          {todo.completed ? '✓' : ''}
        </button>
        {onToggleCollapse || ProgressIcon ? (
          <div className="subtask-rail">
            {onToggleCollapse ? (
              <button
                type="button"
                className="subtask-toggle"
                onClick={onToggleCollapse}
                aria-expanded={!collapsed}
                aria-label={`${collapsed ? 'Show' : 'Hide'} subtasks of ${todo.title}`}
                title={collapsed ? 'Show subtasks' : 'Hide subtasks'}
              >
                <CaretRightIcon size={14} aria-hidden="true" />
              </button>
            ) : null}
            {ProgressIcon ? (
              <span className="subtask-progress" role="img" aria-label={progressLabel} title={progressLabel}>
                <ProgressIcon size={14} aria-hidden="true" />
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="card-body">
          {isEditing ? (
            <input
              type="text"
              className="title-input"
              value={draftTitle}
              onChange={handleTitleChange}
              onBlur={saveEditing}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  saveEditing()
                }

                if (event.key === 'Escape') {
                  event.preventDefault()
                  cancelEditing()
                }
              }}
              aria-label="Edit task title"
              autoFocus
            />
          ) : (
            <button
              type="button"
              className="title-button"
              onClick={startEditing}
              aria-label="Edit task title"
            >
              <span className="title">{todo.title}</span>
            </button>
          )}
          <div className="meta">
            <EnergyBadge
              energy={todo.energy}
              variant="list"
              onClick={toggleEnergy}
            />
            <div className="card-tags" aria-label="Task tags">
              {tags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  className="cmd-tag-token"
                  onClick={() => clickTag(tag)}
                  aria-label={`Edit tag ${tag}`}
                >
                  #{tag}
                </button>
              ))}
            </div>
            {parentTitle && !nested ? (
              <span className="parent-ref" title={`Subtask of ${parentTitle}`}>
                <ArrowElbowDownRightIcon size={12} aria-hidden="true" />
                <span>{parentTitle}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
      {canMove ? (
        <div className="card-move">
          <button
            type="button"
            className="card-move-btn"
            onClick={onMoveToTop}
            disabled={isFirst}
            title="Send to top"
            aria-label="Send to top"
          >
            <CaretDoubleUpIcon size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="card-move-btn"
            onClick={onMoveToBottom}
            disabled={isLast}
            title="Send to bottom"
            aria-label="Send to bottom"
          >
            <CaretDoubleDownIcon size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <button
        type="button"
        className="drag-handle"
        aria-label="Drag to reorder or nest. Right arrow makes a subtask, left arrow pulls it out."
        onKeyDown={onNestKey}
        data-hint={!onNestKey ? undefined : todo.parentId ? '← pull out' : progress ? undefined : '→ make subtask'}
        aria-roledescription="sortable"
        aria-hidden={isDraggingOverlay ? true : undefined}
        tabIndex={isDraggingOverlay ? -1 : undefined}
        {...(dragHandleProps && !isDraggingOverlay ? dragHandleProps : {})}
        onPointerDown={dragHandleProps && !isDraggingOverlay
          ? (e) => { e.stopPropagation(); dragHandleProps.onPointerDown?.(e) }
          : undefined
        }
      >
        <DotsSixVerticalIcon size={16} />
      </button>
    </article>
    </div>
  )
}