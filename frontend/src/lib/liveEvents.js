// How messages from /api/events change the list. Pure functions, so they can be tested directly.

// Subtasks of a removed task stand on their own.
export const unlink = (list, parentId) => list.map(t => (t.parentId === parentId ? { ...t, parentId: null } : t))

const addCreated = todo => prev => {
  if (prev.some(t => t.id === todo.id)) return prev
  // Our own add can echo back before the POST reply: take over its
  // placeholder where it sits, so it doesn't flash at the top.
  const i = prev.findIndex(t => typeof t.id === 'string' && t.title === todo.title && t.energy === todo.energy)
  return i < 0 ? [todo, ...prev] : prev.map((t, j) => (j === i ? todo : t))
}

// Returns a function from the current list to the new one, or null when the list should be fetched again
// instead (a 'reset' from the server, or a message that is incomplete or not understood).
export function applyLiveEvent(msg) {
  const hasTodo = msg?.todo && typeof msg.todo.id !== 'undefined'
  switch (msg?.type) {
    case 'create':
      return hasTodo ? addCreated(msg.todo) : null
    case 'update':
      return hasTodo ? prev => prev.map(t => (t.id === msg.todo.id ? msg.todo : t)) : null
    case 'delete':
      return typeof msg.id !== 'undefined' ? prev => unlink(prev.filter(t => t.id !== msg.id), msg.id) : null
    case 'reorder':
      return Array.isArray(msg.todos) ? () => msg.todos : null
    default:
      return null
  }
}
