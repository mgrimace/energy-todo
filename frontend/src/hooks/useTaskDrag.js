import { useEffect, useRef, useState } from 'react'
import { PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { moveIds, resolveDrop } from '../lib/nesting'

// Every way of moving a task: dragging its handle (reorder, nest, pull out), arrow keys on the handle, and
// send to top/bottom. `rows` are the rows on screen; `activeTodos` is every unfinished task, so a move made in
// a filtered view still saves the whole order.
export default function useTaskDrag({ todos, rows, activeTodos, subtasksOf, reorderActive, setCollapsedFor }) {
  const [activeId, setActiveId] = useState(null)
  const [drop, setDrop] = useState(null)
  const [announcement, setAnnouncement] = useState('') // spoken by screen readers
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const applyDrop = (todo, next) => {
    const ids = moveIds(activeTodos, todo.id, next)
    const relinked = (todo.parentId ?? null) !== next.parentId
    // Open the new parent so the task doesn't seem to vanish.
    if (relinked && next.parentId) setCollapsedFor(next.parentId, false)
    if (!relinked && ids.every((id, i) => id === activeTodos[i].id)) return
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

  // Props for <DndContext>.
  const dndProps = {
    sensors,
    // A subtask may also move sideways: dragging it left pulls it out.
    modifiers: dragged?.parentId ? [] : [restrictToVerticalAxis],
    accessibility: { screenReaderInstructions: { draggable: 'Use the right arrow to make this a subtask of the task above, or the left arrow to pull it out.' } },
    onDragStart,
    onDragMove,
    onDragEnd,
    onDragCancel,
  }

  return { dndProps, dragged, drop, announcement, peersOf, moveToEdge, onNestKey }
}
