import { useState } from 'react'
import TodoCard from './TodoCard'

const SAMPLE = { id: 'preview', title: 'Water the plants', energy: 'low', tags: ['home'], completed: false, parentId: null }

// A real task card on the real background, so it shows exactly what the app will. Its checkbox and energy label
// work (nothing is saved), which lets you see each state.
export default function SettingsPreview() {
  const [todo, setTodo] = useState(SAMPLE)
  const change = patch => setTodo(current => ({ ...current, ...patch }))

  return (
    <div className="settings-preview" role="group" aria-label="Preview">
      <div className="settings-preview-band">
        <span className="settings-preview-accent">Accent</span>
      </div>
      <div className={todo.completed ? 'stacked-list completed-list' : 'stacked-list active-stack'}>
        <TodoCard
          todo={todo}
          onToggle={() => change({ completed: !todo.completed })}
          onDelete={() => {}}
          onEditTitle={title => change({ title })}
          onEditTags={tags => change({ tags })}
          onToggleEnergy={energy => change({ energy })}
        />
      </div>
      <p className="settings-hint">Try the checkbox and the energy label.</p>
    </div>
  )
}
