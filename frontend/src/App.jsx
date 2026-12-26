import { useState } from 'react'
import { DndContext, DragOverlay } from '@dnd-kit/core'
import useTodos from './hooks/useTodos'
import useCollapsedGroups from './hooks/useCollapsedGroups'
import useTaskDrag from './hooks/useTaskDrag'
import { groupRows } from './lib/nesting'
import Header from './components/Header'
import FilterTabs from './components/FilterTabs'
import TagFilter, { EMPTY_TAG_FILTER, matchesEnergy, matchesTagFilter } from './components/TagFilter'
import TodoCard from './components/TodoCard'
import DraggableTodo from './components/DraggableTodo'
import TaskInput from './components/TaskInput'
import TintToggles from './components/TintToggles'
import ThemeToggle from './components/ThemeToggle'

export default function App() {
  const { todos, loading, createTodo, updateTodo, deleteTodo, clearCompleted, reorderActive } = useTodos()

  const [filter, setFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState(EMPTY_TAG_FILTER) // { mode: 'show' | 'hide', keys: [...] }
  const [search, setSearch] = useState('')

  const FILTER_ENERGY_MAP = { all: 'medium', quick: 'low', priority: 'medium', deep: 'high' }
  const syncedEnergy = FILTER_ENERGY_MAP[filter] ?? null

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

  // Search and tag filtering open everything, so a match is never tucked out of sight.
  const forceOpen = Boolean(normalizedQuery) || tagFilter.keys.length > 0
  const { isCollapsed, setCollapsedFor, toggleGroup, motion } = useCollapsedGroups(forceOpen)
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

  const { dndProps, dragged, drop, announcement, peersOf, moveToEdge, onNestKey } = useTaskDrag({
    todos, rows, activeTodos: allActiveTodos, subtasksOf, reorderActive, setCollapsedFor,
  })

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

              <DndContext {...dndProps}>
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
