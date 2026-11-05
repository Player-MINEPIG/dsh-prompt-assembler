import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionReader } from '../src/session-reader.js'

test('cold reads copy one cut, release its lease and never activate an Agent', async () => {
  let disposed = 0, options
  const observed = { header: { id: 'cold', version: 4 }, inheritedEventCount: 2, events: [{ seq: 0 }], [Symbol.dispose]() { disposed++ } }
  const reader = createSessionReader({ get: name => name === 'sessionQuery' ? { async observeSession(id, input) { assert.equal(id, 'cold'); options = input; return observed } } : undefined })
  const signal = new AbortController().signal
  const result = await reader('cold', signal)
  assert.equal(options.projectionMode, 'none'); assert.equal(options.signal, signal)
  assert.equal(disposed, 1); assert.deepEqual(result, { meta: observed.header, inheritedEventCount: 2, events: observed.events })
  result.events.push({ seq: 1 }); assert.equal(observed.events.length, 1)
})

test('cancellation after acquisition releases the observation and missing sessions remain 404', async () => {
  const controller = new AbortController(); let disposed = 0
  const reader = createSessionReader({ get: () => ({ async observeSession() { controller.abort(); return { [Symbol.dispose]() { disposed++ } } } }) })
  await assert.rejects(reader('cold', controller.signal), { name: 'AbortError' }); assert.equal(disposed, 1)
  const missing = createSessionReader({ get: () => ({ async observeSession() { throw Object.assign(Error('missing'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' }) } }) })
  await assert.rejects(missing('absent'), { code: 'session/not-found', status: 404 })
})
