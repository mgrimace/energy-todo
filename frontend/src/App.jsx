import { useEffect, useRef, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, useDraggable, useSensor, useSensors } from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import useTodos from './hooks/useTodos'
import { groupRows, moveIds, resolveDrop } from './lib/nesting'
import Header from './components/Header'
import FilterTabs from './components/FilterTabs'
import TagFilter, { EMPTY_TAG_FILTER, matchesEnergy, matchesTagFilter } from './components/TagFilter'
import TodoCard from './components/TodoCard'
import TaskInput from './components/TaskInput'
import TintToggles from './components/TintToggles'
import ThemeToggle from './components/ThemeToggle'

// Length of one standard motion beat, read from the --motion-standard token ("150ms ease").
const motionBeatMs = () => {
  const [, value, unit] = /([\d.]+)(ms|s)/.exec(getComputedStyle(document.documentElement).getPropertyValue('--motion-standard')) ?? []
  return value ? parseFloat(value) * (unit === 's' ? 1000 : 1) : 0
}
const COLLAPSED_KEY = 'energy-todo-collapsed'
const loadCollapsed = () => {
  try { return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY)) ?? []) } catch { return new Set() }
}

const ENERGY_LEVELS = ['low', 'medium', 'high']
const flowColor = energy => (ENERGY_LEVELS.includes(energy) ? `var(--flow-${energy})` : undefined)

// Edges of the tucked-away cards. The caret is the accessible control; this is a bonus click target.
const SubtaskStack = ({ count, onClick }) => (
  <div className="subtask-stack" aria-hidden="true" onClick={onClick}>
    <span />
    {count > 1 ? <span /> : null}
  </div>
)

// Rows stay put while dragging; a line (between) or outline (within) shows the result.
function DraggableTodo({ todo, dragging, drop, prevEnergy, nextEnergy, hiddenCount, firstSubtask, motionClass, ...cardProps }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: String(todo.id) })

  const style = {
    '--flow-base': flowColor(todo.energy),
    '--flow-prev-base': flowColor(prevEnergy),
    '--flow-next-base': flowColor(nextEnergy),
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`sortable-item ${dragging ? 'is-drag-source' : ''} ${firstSubtask ? 'is-first-subtask' : ''} ${cardProps.nested ? 'is-nested' : ''} ${motionClass || ''}`}
      data-row-id={todo.id}
      data-drop={drop?.move}
      data-drop-nested={drop?.nested || undefined}
    >
      <TodoCard todo={todo} dragHandleProps={{ ...attributes, ...listeners }} {...cardProps} />
      {hiddenCount ? <SubtaskStack count={hiddenCount} onClick={cardProps.onToggleCollapse} /> : null}
    </div>
  )
}

export default function App() {
  const { todos, loading, createTodo, updateTodo, deleteTodo, clearCompleted, reorderActive } = useTodos()

  const [filter, setFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState(EMPTY_TAG_FILTER) // { mode: 'show' | 'hide', keys: [...] }
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState(null)
  const [drop, setDrop] = useState(null)
  const [announcement, setAnnouncement] = useState('') // spoken by screen readers

  const FILTER_ENERGY_MAP = { all: 'medium', quick: 'low', priority: 'medium', deep: 'high' }
  const syncedEnergy = FILTER_ENERGY_MAP[filter] ?? null
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const normalizedQuery = search.trim().toLowerCase()

  // New tasks inherit the first shown tag (nothing to inherit while hiding).
  const syncedTag = tagFilter.mode === 'show' ? tagFilter.keys[0] ?? null : null

  const visible = todos.filter(todo => {
    if (!matchesEnergy(todo, filter)) return false
    if (!matchesTagFilter(todo, tagFilter)) return false
    if (!normalizedQuery) return true

    const title = (todo.title || '').toLowerCase()
    const tags = Array.isArray(todo.tags) ? todo.tags : []
    const matchesTitle = title.includes(normalizedQuery)
    const matchesTags = tags.some(tag => String(tag).toLowerCase().includes(normalizedQuery))

    return matchesTitle || matchesTags
  })

  const activeTodos = filter === 'completed'
    ? []
    : visible.filter(todo => !todo.completed)
  const allActiveTodos = todos.filter(todo => !todo.completed)

  const completedTodos = visible.filter(todo => todo.completed)

  // "Clear" is scoped to the tag filter when one is set; otherwise it clears every completed todo.
  const hasTagFilter = tagFilter.keys.length > 0
  const clearCompletedTodos = () =>
    clearCompleted(hasTagFilter
      ? todos.filter(t => t.completed && matchesTagFilter(t, tagFilter)).map(t => t.id)
      : undefined)
  const clearLabel = !hasTagFilter
    ? 'Clear all'
    : tagFilter.mode === 'show' && tagFilter.keys.length === 1
      ? `Clear #${tagFilter.keys[0]}`
      : 'Clear filtered'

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

  // Search and tag filtering open everything, so a match is never tucked out of sight.
  const forceOpen = Boolean(normalizedQuery) || tagFilter.keys.length > 0
  const isCollapsed = id => !forceOpen && collapsed.has(id)
  const allRows = groupRows(activeTodos)
  const rows = allRows.filter(r => !r.nested || !isCollapsed(r.todo.parentId))
  const hiddenUnder = id => (isCollapsed(id) ? allRows.filter(r => r.nested && r.todo.parentId === id).length : 0)
  const isGrouped = rows.some(r => r.nested || hiddenUnder(r.todo.id) > 0)
  const byId = new Map(todos.map(t => [t.id, t]))
  const subtasksOf = id => todos.filter(t => t.parentId === id)
  const linkProps = todo => {
    const subtasks = subtasksOf(todo.id)
    return {
      parentTitle: byId.get(todo.parentId)?.title,
      progress: subtasks.length ? { done: subtasks.filter(t => t.completed).length, total: subtasks.length } : null,
    }
  }

  const applyDrop = (todo, next) => {
    const ids = moveIds(allActiveTodos, todo.id, next)
    const relinked = (todo.parentId ?? null) !== next.parentId
    // Open the new parent so the task doesn't seem to vanish.
    if (relinked && next.parentId) setCollapsedFor(next.parentId, false)
    if (!relinked && ids.every((id, i) => id === allActiveTodos[i].id)) return
    reorderActive(ids, relinked ? { id: todo.id, parent_id: next.parentId } : undefined).catch(error => {
      setAnnouncement(`Could not save the change to ${todo.title}`)
      if (import.meta.env.DEV) console.error('failed to reorder active todos', error)
    })
  }

  const pointer = useRef({ y: 0, startX: 0, x: 0 })
  useEffect(() => {
    const track = event => { pointer.current.x = event.clientX; pointer.current.y = event.clientY }
    window.addEventListener('pointermove', track, true)
    return () => window.removeEventListener('pointermove', track, true)
  }, [])

  const dragged = todos.find(t => String(t.id) === String(activeId))
  const findDrop = () => dragged && resolveDrop({
    rows,
    rects: rows.map(r => document.querySelector(`[data-row-id="${r.todo.id}"]`).getBoundingClientRect()),
    drag: dragged,
    hasSubtasks: subtasksOf(dragged.id).length > 0,
    y: pointer.current.y,
    dx: pointer.current.x - pointer.current.startX,
  })

  const onDragStart = ({ active, activatorEvent }) => {
    pointer.current = { startX: activatorEvent.clientX, x: activatorEvent.clientX, y: activatorEvent.clientY }
    setActiveId(active.id)
  }
  const onDragMove = () => setDrop(findDrop())
  const onDragCancel = () => { setActiveId(null); setDrop(null) }
  const onDragEnd = () => {
    const next = findDrop()
    onDragCancel()
    if (next) applyDrop(dragged, next)
  }

  // Send to top/bottom: subtasks move among their siblings, everything else among top-level rows.
  const peersOf = row => rows.filter(r => r.nested === row.nested && (!row.nested || r.todo.parentId === row.todo.parentId))
  const moveToEdge = (row, edge) => {
    const peers = peersOf(row)
    const target = edge === 'top' ? peers[0] : peers.at(-1)
    applyDrop(row.todo, { move: edge === 'top' ? 'before' : 'after', targetId: target.todo.id, parentId: row.todo.parentId ?? null })
  }

  const onNestKey = (event, todo, index) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      const above = rows.slice(0, index).reverse().find(r => !r.todo.parentId)
      if (todo.parentId) setAnnouncement(`${todo.title} is already a subtask`)
      else if (subtasksOf(todo.id).length) setAnnouncement(`${todo.title} has subtasks, so it cannot become one`)
      else if (!above) setAnnouncement('There is no task above to nest under')
      else {
        setAnnouncement(`${todo.title} is now a subtask of ${above.todo.title}`)
        applyDrop(todo, { move: 'within', targetId: above.todo.id, parentId: above.todo.id })
      }
    } else if (event.key === 'ArrowLeft' && todo.parentId) {
      event.preventDefault()
      setAnnouncement(`${todo.title} is no longer a subtask`)
      applyDrop(todo, { move: 'after', targetId: todo.parentId, parentId: null })
    }
  }

  return (
    <div className="app">
      {/* The tinted band is a real block: its bottom border is the rule the active tab opens onto. */}
      <div className="band">
        <div className="column band-column">
          <Header />
          <FilterTabs filter={filter} setFilter={setFilter} search={search} onSearchChange={setSearch} />
        </div>
      </div>
      <p className="sr-only" role="status">{announcement}</p>

      <main className="column">
        <TagFilter todos={todos} filter={filter} tagFilter={tagFilter} setTagFilter={setTagFilter} />
        <TaskInput
          disabled={loading}
          syncedEnergy={syncedEnergy}
          syncedTag={syncedTag}
          onAdd={async (title, energy, tags, position) => {
            await createTodo({ title, energy, tags, position })
          }}
        />

        <div className="list-area">
          {loading ? (
            <p className="muted">Loading...</p>
          ) : (
            <div className="list">
              {activeTodos.length === 0 && completedTodos.length === 0 ? <p className="muted">No matching todos</p> : null}

              <DndContext
                sensors={sensors}
                // A subtask may also move sideways: dragging it left pulls it out.
                modifiers={dragged?.parentId ? [] : [restrictToVerticalAxis]}
                accessibility={{ screenReaderInstructions: { draggable: 'Use the right arrow to make this a subtask of the task above, or the left arrow to pull it out.' } }}
                onDragStart={onDragStart}
                onDragMove={onDragMove}
                onDragEnd={onDragEnd}
                onDragCancel={onDragCancel}
              >
                <div className={`stacked-list active-stack ${isGrouped ? 'is-grouped' : ''}`}>
                  {rows.map((row, index) => {
                    const t = row.todo
                    const peers = peersOf(row)
                    const subtaskCount = allRows.filter(r => r.nested && r.todo.parentId === t.id).length
                    const closed = subtaskCount > 0 && isCollapsed(t.id)
                    return (
                      <DraggableTodo
                        key={t.id}
                        todo={t}
                        nested={row.nested}
                        motionClass={row.nested && motion?.id === t.parentId ? `is-${motion.kind}` : ''}
                        firstSubtask={row.nested && !rows[index - 1]?.nested}
                        hiddenCount={closed ? subtaskCount : 0}
                        collapsed={closed}
                        onToggleCollapse={subtaskCount && !forceOpen ? () => toggleGroup(t.id, !closed) : undefined}
                        {...linkProps(t)}
                        dragging={Boolean(dragged) && (t.id === dragged.id || (row.nested && t.parentId === dragged.id))}
                        drop={drop?.lineOn === t.id ? drop : null}
                        isFirst={peers[0]?.todo.id === t.id}
                        isLast={peers.at(-1)?.todo.id === t.id}
                        prevEnergy={rows[index - 1]?.todo.energy}
                        nextEnergy={rows[index + 1]?.todo.energy}
                        onMoveToTop={() => moveToEdge(row, 'top')}
                        onMoveToBottom={() => moveToEdge(row, 'bottom')}
                        onNestKey={event => onNestKey(event, t, index)}
                        onToggle={() => updateTodo(t.id, { completed: !t.completed })}
                        onDelete={() => deleteTodo(t.id)}
                        onEditTitle={(title) => updateTodo(t.id, { title })}
                        onEditTags={(tags) => updateTodo(t.id, { tags })}
                        onToggleEnergy={(energy) => updateTodo(t.id, { energy })}
                      />
                    )
                  })}
                </div>
                <DragOverlay dropAnimation={null}>
                  {dragged ? (
                    // Small on purpose, so the drop line stays visible beside it.
                    <div className="drag-chip-area">
                      <div className="drag-chip" style={{ '--chip-accent': `var(--energy-${dragged.energy}-accent)` }}>
                        <span className="drag-chip-title">{dragged.title}</span>
                        {subtasksOf(dragged.id).some(t => !t.completed) ? (
                          <span className="drag-chip-count">+{subtasksOf(dragged.id).filter(t => !t.completed).length}</span>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>

              {completedTodos.length > 0 ? (
                <section className="completed-section" aria-label="Completed todos">
                  <div className="completed-divider">
                    <span>Completed</span>
                    <button
                      type="button"
                      className="completed-clear-btn"
                      onClick={clearCompletedTodos}
                      aria-label={hasTagFilter ? 'Delete completed tasks matching the tag filter' : 'Delete all completed tasks'}
                    >
                      <span className="completed-clear-chip">{clearLabel}</span>
                      </button>
                  </div>
                  <div className="completed-list stacked-list">
                    {completedTodos.map(t => (
                      <TodoCard
                        key={t.id}
                        todo={t}
                        {...linkProps(t)}
                        onToggle={() => updateTodo(t.id, { completed: !t.completed })}
                        onDelete={() => deleteTodo(t.id)}
                        onEditTitle={(title) => updateTodo(t.id, { title })}
                        onEditTags={(tags) => updateTodo(t.id, { tags })}
                        onToggleEnergy={(energy) => updateTodo(t.id, { energy })}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}
          <footer className="app-footer" role="contentinfo">
            <TintToggles />
            <div className="theme-mode">
              <span>Mode:</span>
              <ThemeToggle />
            </div>
          </footer>
        </div>
      </main>
    </div>
  )
}
