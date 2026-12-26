import { useCallback, useEffect, useRef, useState } from 'react'
import useLiveSync from './useLiveSync.js'
import { api } from '../lib/api.js'
import { unlink } from '../lib/liveEvents.js'

export default function useTodos() {
  const [todos, setTodos] = useState([])
  const [loading, setLoading] = useState(true)
  const tempTodoIdRef = useRef(0)

  const cloneTodo = (todo) => {
    if (!todo) return null

    return {
      ...todo,
      tags: Array.isArray(todo.tags) ? [...todo.tags] : [],
    }
  }

  const restoreTodoAtIndex = (prev, todo, index) => {
    const remaining = prev.filter(item => item.id !== todo.id)
    const nextIndex = Math.min(Math.max(index, 0), remaining.length)
    return [...remaining.slice(0, nextIndex), todo, ...remaining.slice(nextIndex)]
  }

  const applyOptimisticUpdate = (prev, id, payload) => {
    const previousTodo = prev.find(todo => todo.id === id)
    if (!previousTodo) return prev

    const nextTodo = {
      ...previousTodo,
      ...payload,
      tags: payload.tags ?? previousTodo.tags,
      completedAt: payload.completed === undefined
        ? previousTodo.completedAt
        : payload.completed
          ? Date.now()
          : null,
    }

    if (payload.completed === undefined || payload.completed === previousTodo.completed) {
      return prev.map(todo => (todo.id === id ? nextTodo : todo))
    }

    const remaining = prev.filter(todo => todo.id !== id)
    const active = remaining.filter(todo => !todo.completed)
    const completed = remaining.filter(todo => todo.completed)

    return nextTodo.completed
      ? [...active, nextTodo, ...completed]
      : [nextTodo, ...active, ...completed]
  }

  const loadTodos = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const data = await api.get('/api/todos', { cache: 'no-store' })
      setTodos(Array.isArray(data) ? data : [])
    } catch (e) {
      if (import.meta.env.DEV) console.error(e)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  // Load once, then listen for changes from other devices (the order matters: the fetch starts first).
  const reload = useCallback(() => loadTodos(true), [loadTodos])
  useEffect(() => { void loadTodos(false) }, [loadTodos])
  useLiveSync({ setTodos, reload })

  const createTodo = async (payload) => {
    const { position = 'top', ...body } = payload
    const optimisticId = `temp-${Date.now()}-${tempTodoIdRef.current += 1}`
    const optimisticTodo = {
      id: optimisticId,
      title: body.title,
      energy: body.energy,
      tags: Array.isArray(body.tags) ? body.tags : [],
      completed: false,
      completedAt: null,
      parentId: null,
    }

    const placeInActive = (list, todo) => position === 'bottom'
      ? [...list.filter(t => !t.completed), todo, ...list.filter(t => t.completed)]
      : [todo, ...list]

    setTodos(prev => placeInActive(prev, optimisticTodo))

    try {
      const createdTodo = await api.post('/api/todos', body)

      // Read the ids inside the updater: React may run it later, not immediately.
      const activeIds = await new Promise(resolve => {
        setTodos(prev => {
          // The SSE 'create' event can arrive first and put the todo on top,
          // so drop that copy too and place it where the user asked.
          const others = prev.filter(todo => todo.id !== optimisticId && todo.id !== createdTodo.id)
          const next = placeInActive(others, createdTodo)
          // Skip temp ids from other adds still in flight; the server rejects them.
          resolve(next.filter(t => !t.completed && typeof t.id === 'number').map(t => t.id))
          return next
        })
      })

      // Server-side creation defaults ordering by energy; enforce the
      // user's chosen placement explicitly so it persists across refresh/SSE.
      try {
        await api.post('/api/todos/reorder', { active_ids: activeIds })
      } catch (error) {
        if (import.meta.env.DEV) console.error(error)
      }

      return createdTodo
    } catch (error) {
      setTodos(prev => prev.filter(todo => todo.id !== optimisticId))
      throw error
    }
  }

  const updateTodo = async (id, payload) => {
    let previousTodo = null
    let previousIndex = -1

    setTodos(prev => {
      previousIndex = prev.findIndex(todo => todo.id === id)
      previousTodo = cloneTodo(previousIndex >= 0 ? prev[previousIndex] : null)
      return applyOptimisticUpdate(prev, id, payload)
    })

    try {
      const updatedTodo = await api.patch(`/api/todos/${id}`, payload)
      setTodos(prev => prev.map(todo => (todo.id === id ? updatedTodo : todo)))
      return updatedTodo
    } catch (error) {
      if (previousTodo) {
        setTodos(prev => restoreTodoAtIndex(prev, previousTodo, previousIndex))
      }
      throw error
    }
  }

  // `nest` ({ id, parent_id }) optionally changes one link along with the order.
  const reorderActive = async (activeIds, nest) => {
    setTodos(prev => {
      const idOrder = new Map(activeIds.map((id, i) => [String(id), i]))
      const active = prev
        .filter(t => !t.completed)
        .map(t => (nest && t.id === nest.id ? { ...t, parentId: nest.parent_id } : t))
        .sort((a, b) => (idOrder.get(String(a.id)) ?? Infinity) - (idOrder.get(String(b.id)) ?? Infinity))
      return [...active, ...prev.filter(t => t.completed)]
    })

    try {
      const data = await api.post('/api/todos/reorder', { active_ids: activeIds, nest })
      const reordered = Array.isArray(data) ? data : []
      setTodos(reordered)
      return reordered
    } catch (error) {
      await loadTodos(true)
      throw error
    }
  }

  const deleteTodo = async (id) => {
    let deletedTodo = null
    let deletedIndex = -1

    setTodos(prev => {
      deletedIndex = prev.findIndex(todo => todo.id === id)
      deletedTodo = cloneTodo(deletedIndex >= 0 ? prev[deletedIndex] : null)
      return prev.filter(todo => todo.id !== id)
    })

    try {
      await api.delete(`/api/todos/${id}`)
      setTodos(prev => unlink(prev, id))
    } catch (error) {
      if (deletedTodo) {
        setTodos(prev => restoreTodoAtIndex(prev, deletedTodo, deletedIndex))
      }
      throw error
    }
  }

  // Optional ids limits the clear to those completed todos (e.g. only the selected tag's).
  const clearCompleted = async (ids) => {
    const completedIds = ids ?? todos.filter(t => t.completed).map(t => t.id)
    await Promise.all(completedIds.map(id => deleteTodo(id)))
  }

  return { todos, loading, createTodo, updateTodo, deleteTodo, clearCompleted, reorderActive, refetch: reload }
}
