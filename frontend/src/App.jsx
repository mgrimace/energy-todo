import { useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import useTodos from './hooks/useTodos'
import Header from './components/Header'
import FilterTabs from './components/FilterTabs'
import TagFilter, { EMPTY_TAG_FILTER, matchesEnergy, matchesTagFilter } from './components/TagFilter'
import TodoCard from './components/TodoCard'
import TaskInput from './components/TaskInput'
import TintToggles from './components/TintToggles'
import ThemeToggle from './components/ThemeToggle'

const ENERGY_LEVELS = ['low', 'medium', 'high']
const flowColor = energy => (ENERGY_LEVELS.includes(energy) ? `var(--flow-${energy})` : undefined)

function SortableActiveTodo({ todo, onToggle, onDelete, onEdit, onEditTags, onToggleEnergy, onMoveToTop, onMoveToBottom, isFirst, isLast, prevEnergy, nextEnergy }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(todo.id)
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : undefined,
    '--flow-base': flowColor(todo.energy),
    '--flow-prev-base': flowColor(prevEnergy),
    '--flow-next-base': flowColor(nextEnergy),
  }

  return (
    <div ref={setNodeRef} style={style} className="sortable-item">
      <TodoCard
        todo={todo}
        onToggle={onToggle}
        onDelete={onDelete}
        onEditTitle={onEdit}
        onEditTags={onEditTags}
        onToggleEnergy={onToggleEnergy}
        onMoveToTop={onMoveToTop}
        onMoveToBottom={onMoveToBottom}
        isFirst={isFirst}
        isLast={isLast}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  )
}

export default function App() {
  const { todos, loading, createTodo, updateTodo, deleteTodo, clearCompleted, reorderActive } = useTodos()

  const [filter, setFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState(EMPTY_TAG_FILTER) // { mode: 'show' | 'hide', keys: [...] }
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState(null)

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

  const onDragStart = ({ active }) => setActiveId(active.id)
  const onDragCancel = () => setActiveId(null)

  const reorderVisibleActive = (sourceIndex, targetIndex) => {
    if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) return

    const reorderedVisible = arrayMove(activeTodos, sourceIndex, targetIndex)
    const reorderedVisibleById = new Map(reorderedVisible.map(todo => [todo.id, todo]))

    let cursor = 0
    const reorderedAllActive = allActiveTodos.map(todo => {
      if (reorderedVisibleById.has(todo.id)) {
        const next = reorderedVisible[cursor]
        cursor += 1
        return next
      }
      return todo
    })

    reorderActive(reorderedAllActive.map(todo => todo.id)).catch(error => {
      if (import.meta.env.DEV) {
        console.error('failed to reorder active todos', error)
      }
    })
  }

  const onActiveDragEnd = ({ active, over }) => {
    setActiveId(null)
    if (!over || active.id === over.id) return

    reorderVisibleActive(
      activeTodos.findIndex(todo => String(todo.id) === String(active.id)),
      activeTodos.findIndex(todo => String(todo.id) === String(over.id))
    )
  }

  const moveActiveTodo = (id, edge) => {
    reorderVisibleActive(
      activeTodos.findIndex(todo => String(todo.id) === String(id)),
      edge === 'top' ? 0 : activeTodos.length - 1
    )
  }

  return (
    <div className="app">
      <Header />

      <main>
        <TaskInput
          disabled={loading}
          syncedEnergy={syncedEnergy}
          syncedTag={syncedTag}
          onAdd={async (title, energy, tags, position) => {
            await createTodo({ title, energy, tags, position })
          }}
        />

        <div className="list-controls">
          <FilterTabs filter={filter} setFilter={setFilter} search={search} onSearchChange={setSearch} />
          <TagFilter todos={todos} filter={filter} tagFilter={tagFilter} setTagFilter={setTagFilter} />
        </div>
        <div className="list-area">
          {loading ? (
            <p className="muted">Loading...</p>
          ) : (
            <div className="list">
              {activeTodos.length === 0 && completedTodos.length === 0 ? <p className="muted">No matching todos</p> : null}

              <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis]} onDragStart={onDragStart} onDragEnd={onActiveDragEnd} onDragCancel={onDragCancel}>
                <div className="stacked-list active-stack">
                  <SortableContext
                    items={activeTodos.map(todo => String(todo.id))}
                    strategy={verticalListSortingStrategy}
                  >
                    {activeTodos.map((t, index) => (
                      <SortableActiveTodo
                        key={t.id}
                        todo={t}
                        isFirst={index === 0}
                        isLast={index === activeTodos.length - 1}
                        prevEnergy={activeTodos[index - 1]?.energy}
                        nextEnergy={activeTodos[index + 1]?.energy}
                        onMoveToTop={() => moveActiveTodo(t.id, 'top')}
                        onMoveToBottom={() => moveActiveTodo(t.id, 'bottom')}
                        onToggle={() => updateTodo(t.id, { completed: !t.completed })}
                        onDelete={() => deleteTodo(t.id)}
                        onEdit={(title) => updateTodo(t.id, { title })}
                        onEditTags={(tags) => updateTodo(t.id, { tags })}
                        onToggleEnergy={(energy) => updateTodo(t.id, { energy })}
                      />
                    ))}
                  </SortableContext>
                </div>
                <DragOverlay>
                  {activeId ? (
                    <TodoCard
                      todo={todos.find(t => String(t.id) === String(activeId))}
                      onToggle={() => {}}
                      onDelete={() => {}}
                      onEditTitle={() => {}}
                      onEditTags={() => {}}
                      onToggleEnergy={() => {}}
                    />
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
