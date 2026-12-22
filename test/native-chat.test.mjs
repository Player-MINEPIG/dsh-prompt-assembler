import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { compileFunction } from 'node:vm'
import { assembleNative } from '../src/native-backend.js'
import { createDefaultRegistry, NATIVE_BUILTINS } from '../adapters/tavern.js'

const stock = process.env.DSH_ASSEMBLER_STOCK_ROOT
async function loadChat(require) {
  if (/^(?:0\.2\.3-alpha\.3|0\.3\.0-rc\.[0-9]+)$/.test(require('@deepseek-ai/dsh-client-ui-chat/package.json').version)) {
    const resolveDir = join(dirname(require.resolve('@deepseek-ai/dsh-client-ui-chat/package.json')), 'src/client')
    const map = JSON.parse(readFileSync(require.resolve('@deepseek-ai/dsh-client-ui-chat/client') + '.map', 'utf8'))
    const { outputFiles } = await build({
      plugins: [{ name: 'shipped-chat-sources', setup(builder) {
        builder.onResolve({ filter: /\.ts$/ }, args => ({ path: resolve(args.resolveDir, args.path) }))
        builder.onLoad({ filter: /\.ts$/ }, ({ path }) => {
          const index = map.sources.findIndex(source => source.endsWith('/src/client/' + path.slice(resolveDir.length + 1)))
          assert.ok(index >= 0, path)
          return { contents: map.sourcesContent[index], loader: 'ts', resolveDir: dirname(path) }
        })
      } }],
      stdin: { resolveDir, contents: `
        export { messageDefinition } from './conversation-nodes/message.ts'
        export { isVisibleChatNode } from './contract/chat-visibility.ts'
      ` },
      bundle: true, platform: 'node', format: 'esm', write: false,
    })
    return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
  }
  const bundle = readFileSync(require.resolve('@deepseek-ai/dsh-client-ui-chat/client'), 'utf8')
  // Execute the shipped classifier and visibility predicate, not a local copy.
  // These region boundaries are specific to the supported rc.2 compatibility fixture.
  const region = name => {
    const marker = `//#region lib/types/client/${name}.js`, start = bundle.indexOf(marker)
    assert.notEqual(start, -1, `Missing stock Chat region: ${name}`)
    return bundle.slice(start + marker.length, bundle.indexOf('//#endregion', start))
  }
  const surface = await import(pathToFileURL(join(dirname(require.resolve('@deepseek-ai/dsh-session')), 'types/surface.js')))
  const nodeStart = bundle.indexOf('function contextLocation(context)')
  assert.notEqual(nodeStart, -1)
  const nodeCode = bundle.slice(nodeStart, bundle.indexOf('//#endregion', nodeStart))
  return compileFunction([
    nodeCode, region('conversation-nodes/event-projection'), region('conversation-nodes/message'), region('contract/chat-visibility'),
    'return { messageDefinition, isVisibleChatNode }',
  ].join('\n'), ['isAppendSurfaceEvent', 'isReplacementSurfaceEvent'])(surface.isAppendSurfaceEvent, surface.isReplacementSurfaceEvent)
}

test('stock Chat distinguishes assembler pre-step context but retains identical human text and durable messages', { skip: !stock }, async () => {
  const require = createRequire(join(resolve(stock), 'package.json'))
  const chat = await loadChat(require)
  const input = { id: 'human', role: 'user', content: [{ type: 'text', text: 'SAME TEXT' }], source: { kind: 'user' } }
  const runtime = { registry: createDefaultRegistry(), resources: { compile: () => ({ assemblyInput: { preset: { prompts: [{ identifier: 'wrapper', enabled: true, role: 'user', content: '{{history}}SAME TEXT{{input}}SAME TEXT' }] } } }) } }
  const plan = await assembleNative(runtime, { preset: NATIVE_BUILTINS.find(p => p.placement === 'native-slots'), inputs: [input], assembly: { sections: [], contexts: [], variables: {} }, preview: true })
  const messages = [...plan.beforeInput, input, ...plan.afterInput]
  const original = structuredClone(messages)
  const project = message => {
    const event = { type: 'user/message', seq: 5, time: 0, surfaceOp: 'append', data: message }
    const match = { event, role: 'start', location: { kind: 'unresolved' } }
    assert.ok(chat.messageDefinition.match(event))
    const context = { key: message.id, id: message.id, matches: [match], start: match }
    context.state = chat.messageDefinition.start(context, match, { previous: () => undefined })
    return chat.messageDefinition.buildViewNode(context)
  }
  for (const retained of [messages, JSON.parse(JSON.stringify(messages))]) {
    const nodes = retained.map(project)
    assert.deepEqual(nodes.map(n => n.kind), ['context', 'user', 'context'])
    const visible = nodes.filter(chat.isVisibleChatNode)
    assert.deepEqual(visible.filter(node => node.kind === 'user').map(node => node.id), ['human'])
    const showsContext = /^(?:0\.2\.3-alpha\.3|0\.3\.0-rc\.[0-9]+)$/.test(require('@deepseek-ai/dsh-client-ui-chat/package.json').version)
    assert.deepEqual(visible.map(node => node.kind), showsContext ? ['context', 'user', 'context'] : ['user'])
  }
  assert.deepEqual(messages, original, 'presentation leaves exact model-facing messages intact')
  assert.deepEqual(messages.map(m => m.role), ['user', 'user', 'user'])
  assert.ok(chat.isVisibleChatNode(project({ ...messages[0], source: { kind: 'user' } })), 'legacy user-marked records remain untouched')
})
