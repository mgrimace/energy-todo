import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupRows, moveIds, resolveDrop } from './nesting.js'

const task = (id, parentId = null) => ({ id, parentId })
const rectsFor = rows => rows.map((_, i) => ({ top: i * 100, bottom: (i + 1) * 100 }))
const dropAt = (rows, drag, y, dx = 0, hasSubtasks = false) =>
  resolveDrop({ rows, rects: rectsFor(rows), drag, hasSubtasks, y, dx })

test('groups visible children without losing filtered-out parent links', () => {
  const parent = task(1)
  const child = task(2, 1)
  const other = task(3)
  assert.deepEqual(groupRows([child, other, parent]), [
    { todo: other, nested: false },
    { todo: parent, nested: false },
    { todo: child, nested: true },
  ])
  assert.deepEqual(groupRows([child, other]), [
    { todo: child, nested: false },
    { todo: other, nested: false },
  ])
})

test('nests, reorders among siblings, and pulls out subtasks', () => {
  const parent = task(1)
  const child = task(2, 1)
  const other = task(3)
  const rows = groupRows([parent, child, other])

  assert.deepEqual(dropAt(rows, other, 50), {
    move: 'within', targetId: 1, parentId: 1, lineOn: 1, nested: false,
  })
  assert.deepEqual(dropAt(rows, other, 125), {
    move: 'before', targetId: 2, parentId: 1, lineOn: 2, nested: true,
  })
  assert.deepEqual(dropAt(rows, child, 125, -33), {
    move: 'after', targetId: 1, parentId: null, lineOn: 2, nested: false,
  })
})

test('dropping on the line under a parent pulls out its child', () => {
  const parent = task(1)
  const first = task(2, 1)
  const second = task(3, 1)
  const other = task(4)
  const rows = groupRows([parent, first, second, other])

  assert.deepEqual(dropAt(rows, second, 125), {
    move: 'before', targetId: 2, parentId: 1, lineOn: 2, nested: true,
  })
  const pullOut = dropAt(rows, second, 70)
  assert.deepEqual(pullOut, {
    move: 'after', targetId: 1, parentId: null, lineOn: 1, nested: false,
  })
  assert.deepEqual(moveIds([parent, first, second, other], second.id, pullOut), [1, 2, 3, 4])
  assert.deepEqual(moveIds([parent, first, second, other], first.id, dropAt(rows, first, 90)), [1, 3, 2, 4])
  assert.deepEqual(dropAt(rows, second, 69), {
    move: 'within', targetId: 1, parentId: 1, lineOn: 1, nested: false,
  })

  const singleRows = groupRows([parent, first, other])
  assert.deepEqual(dropAt(singleRows, first, 90), {
    move: 'after', targetId: 1, parentId: null, lineOn: 1, nested: false,
  })
  assert.deepEqual(dropAt(rows, other, 90), {
    move: 'before', targetId: 2, parentId: 1, lineOn: 2, nested: true,
  })
})

test('moves a parent with its children and prevents nesting a group', () => {
  const parent = task(1)
  const child = task(2, 1)
  const other = task(3)
  const rows = groupRows([parent, child, other])

  assert.equal(dropAt(rows, parent, 150, 0, true), null)
  assert.deepEqual(dropAt(rows, parent, 250, 0, true), {
    move: 'after', targetId: 3, parentId: null, lineOn: 3, nested: false,
  })
  assert.deepEqual(moveIds([parent, child, other], 1, { move: 'after', targetId: 3 }), [3, 1, 2])
})

test('shows a below-list drop after the last child while moving after the group', () => {
  const other = task(3)
  const parent = task(1)
  const child = task(2, 1)
  const rows = groupRows([other, parent, child])
  const drop = dropAt(rows, other, 350)

  assert.deepEqual(drop, {
    move: 'after', targetId: 1, parentId: null, lineOn: 2, nested: false,
  })
  assert.deepEqual(moveIds([other, parent, child], other.id, drop), [1, 2, 3])
  assert.equal(dropAt(rows, other, 350, 0, true).lineOn, 2)
})
