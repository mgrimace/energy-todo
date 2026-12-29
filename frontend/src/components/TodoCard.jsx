import { useEffect, useState } from 'react'
import EnergyBadge from './EnergyBadge'
import useSwipe from '../hooks/useSwipe'
import { ArrowElbowDownRightIcon, CircleDashedIcon, CircleHalfIcon, CircleIcon, CaretRightIcon, CaretDoubleDownIcon, CaretDoubleUpIcon, CheckIcon, SquareIcon, DotsSixVerticalIcon } from '@phosphor-icons/react'

export default function TodoCard({ todo, onToggle, onDelete, onEditTitle, onEditTags, onToggleEnergy, dragHandleProps, onMoveToTop, onMoveToBottom, isFirst, isLast, nested, parentTitle, progress, onNestKey, collapsed, onToggleCollapse }) {
  const tags = Array.isArray(todo.tags) ? todo.tags : []
  const canMove = typeof onMoveToTop === 'function' && typeof onMoveToBottom === 'function'
  const ProgressIcon = !progress ? null
    : progress.done === 0 ? CircleDashedIcon
    : progress.done < progress.total ? CircleHalfIcon
    : CircleIcon
  const progressLabel = progress ? `${progress.done} of ${progress.total} subtasks done` : ''
  const [isEditing, setIsEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(todo.title)

  // Swipe right toggles done, swipe left deletes; off while the title is being edited.
  const swipe = useSwipe({ onRight: onToggle, onLeft: onDelete, disabled: isEditing })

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
    const parsedTags = [...trimmed.matchAll(/#(\w[\w-]*)/g)].map(m => m[1])
    const cleanTitle = trimmed.replace(/#\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()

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
    // A title is one line: pasted line breaks become spaces.
    const newValue = event.target.value.replace(/\s*[\r\n]+\s*/g, ' ')
    const match = newValue.match(/#(\w[\w-]*)([, ])$/)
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

  return (
    <div
      className="todo-swipe-wrapper"
      style={{
        '--swipe-accent-bg': `var(--energy-${todo.energy}-bg)`,
        '--swipe-accent-text': `var(--energy-${todo.energy}-text)`,
      }}
      ref={swipe.wrapperRef}
      {...swipe.handlers}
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
        className={`card energy-${todo.energy} ${todo.completed ? 'is-complete' : ''}`}
        ref={swipe.cardRef}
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
                <ProgressIcon size="0.9em" aria-hidden="true" />
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="card-body">
          {isEditing ? (
            // A textarea so a long title wraps as it does when not editing. data-value sizes it (see .title-grow).
            <div className="title-grow" data-value={draftTitle}>
              <textarea
                className="title-input"
                rows={1}
                value={draftTitle}
                onChange={handleTitleChange}
                onBlur={saveEditing}
                onFocus={(event) => {
                  // A textarea starts with the cursor at the beginning; keep it at the end.
                  const end = event.target.value.length
                  event.target.setSelectionRange(end, end)
                }}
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
                enterKeyHint="done"
                autoFocus
              />
            </div>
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
        {...dragHandleProps}
        onPointerDown={dragHandleProps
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