/** Read one durable cut without activating an Agent or retaining an observation lease. */
export function createSessionReader(ctx) {
  return async (id, signal) => {
    signal?.throwIfAborted()
    const live = ctx.get('sessions')?.get?.(id)
    if (live) return { meta: live.header, inheritedEventCount: live.inheritedEventCount, events: live.snapshotEvents() }
    const query = ctx.get('sessionQuery')
    if (!query?.observeSession) throw Object.assign(new Error('Session query service is unavailable'), { code: 'SESSION_READER_NOT_READY' })
    let observation
    try {
      observation = await query.observeSession(id, { signal, projectionMode: 'none' })
      signal?.throwIfAborted()
      return structuredClone({ meta: observation.header, inheritedEventCount: observation.inheritedEventCount, events: observation.events })
    } catch (error) {
      if (error.code === 'SESSION_QUERY_SESSION_NOT_FOUND') throw Object.assign(new Error('Session does not exist', { cause: error }), { code: 'session/not-found', status: 404 })
      throw error
    } finally { observation?.[Symbol.dispose]() }
  }
}
