import { useDraggable } from '@dnd-kit/core'
import TodoCard from './TodoCard'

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
export default function DraggableTodo({ todo, dragging, drop, prevEnergy, nextEnergy, hiddenCount, firstSubtask, motionClass, ...cardProps }) {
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
