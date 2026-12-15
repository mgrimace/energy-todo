// One level of nesting: a todo may have a parentId. Positions stay a flat list;
// grouping is applied on display, so filtered views never lose or rewrite links.

const PULL_OUT_PX = 32

// Visible subtasks sit directly under their visible parent; others stand alone.
export function groupRows(visible) {
  const ids = new Set(visible.map(t => t.id))
  return visible
    .filter(t => !ids.has(t.parentId))
    .flatMap(t => [
      { todo: t, nested: false },
      ...visible.filter(c => c.parentId === t.id).map(c => ({ todo: c, nested: true })),
    ])
}

// Where would a drop land? `rects` are the row boxes, in the same order as `rows`.
export function resolveDrop({ rows, rects, drag, hasSubtasks, y, dx }) {
  if (!rects.length) return null
  const parent = drag.parentId ?? null
  const attached = rows.some(r => r.todo.id === drag.id && r.nested)
  const pullOut = parent !== null && dx < -PULL_OUT_PX
  const below = y > rects.at(-1).bottom
  const lastRow = rows.at(-1)

  let index = rects.findIndex(r => y <= r.bottom)
  if (index < 0) index = rows.length - 1
  if (below && rows[index].nested) index = rows.findIndex(r => r.todo.id === rows[index].todo.parentId)
  let row = rows[index]
  const ratio = below ? 1 : (y - rects[index].top) / (rects[index].bottom - rects[index].top)
  const half = ratio < 0.5 ? 'before' : 'after'
  const drop = (move, target, parentId, lineOn = below ? lastRow.todo.id : row.todo.id) =>
    ({ move, targetId: target, parentId, lineOn, nested: parentId !== null && move !== 'within' && (row.nested || parentId === target) })

  if (row.todo.id === drag.id) return pullOut ? drop('after', parent, null) : null

  if (hasSubtasks) {
    // A group only moves between other tasks, never inside one.
    if (row.todo.parentId === drag.id) return null
    return row.nested ? drop('after', row.todo.parentId, parent) : drop(half, row.todo.id, parent)
  }

  if (!pullOut && !below && !row.todo.parentId && ratio > 0.3 && ratio < 0.7) {
    return drop('within', row.todo.id, row.todo.id)
  }
  if (row.nested) {
    return pullOut ? drop('after', row.todo.parentId, null) : drop(half, row.todo.id, row.todo.parentId)
  }
  if (!below && attached && half === 'after' && row.todo.id === parent) {
    return drop('after', parent, null)
  }
  const next = rows[index + 1]
  if (!pullOut && !below && half === 'after' && next?.nested && next.todo.parentId === row.todo.id) {
    return { ...drop('before', next.todo.id, row.todo.id, next.todo.id), nested: true }
  }
  // Between top-level rows: a visibly nested subtask comes out; a lone one keeps its link.
  return drop(half, row.todo.id, pullOut || attached ? null : parent)
}

// New order of active ids. A task always takes its subtasks with it.
export function moveIds(active, dragId, { move, targetId }) {
  const block = active.filter(t => t.id === dragId || t.parentId === dragId).map(t => t.id)
  const rest = active.filter(t => !block.includes(t.id))
  let at = rest.findIndex(t => t.id === targetId)
  if (at < 0) return active.map(t => t.id)
  if (move !== 'before') {
    while (rest[at + 1]?.parentId === targetId) at += 1
    at += 1
  }
  const ids = rest.map(t => t.id)
  ids.splice(at, 0, ...block)
  return ids
}
