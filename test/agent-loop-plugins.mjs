export function agentLoopPlugins(require) {
  const { version } = require('@deepseek-ai/dsh-agent-loop/package.json')
  const sessions = version === '0.3.0-rc.1' ? ['session-data-persisted', 'session-store'] : ['session']
  const tools = version === '0.2.3-alpha.3' || version === '0.3.0-rc.1' ? 'tool-registry-native' : 'tool-executor-native'
  return [...sessions, 'agent', 'session-projection', 'llm', 'tools', tools, 'agent-loop']
}

export async function forkSession(ctx, session, id) {
  if (!ctx.get('sessionData')) return ctx.sessions.fork(session, undefined, id)
  const data = await session.readonlyView().fork(id, { at: session.seq - 1 })
  ctx.effect(() => () => data.close())
  return ctx.sessions.prepare(data, { mode: 'create' })
}
