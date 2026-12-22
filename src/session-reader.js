import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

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

/** Replay an exact cut in memory. Never open a durable writer or publish a Session. */
export function replaySession(sessions, sessionData, { meta, events, inheritedEventCount }) {
  const inherited = Math.min(inheritedEventCount ?? 0, events.length)
  if (sessionData) {
    // These public modules only exist on the split SessionData runtime.
    const { checkSessionLog } = require('@deepseek-ai/dsh-session')
    const { ArraySessionData } = require('@deepseek-ai/dsh-session-data')
    const { Session } = require('@deepseek-ai/dsh-session-store')
    const log = checkSessionLog(meta.id, meta, events, inherited, 'snapshot')
    return Session.fromData(new ArraySessionData(log, sessionData), {
      mode: 'restore', projections: sessions.messageProjections,
    })
  }
  const live = sessions.get(meta.id)
  if (live) return live.constructor.fromRestore(meta.id, events, meta, inherited, 'detached', sessions.messageProjections)
  return sessions.prepare(meta.id, { seed: events, meta, inheritedEventCount: inherited, eventState: 'detached' })
}
