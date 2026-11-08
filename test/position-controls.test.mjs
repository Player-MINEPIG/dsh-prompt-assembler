import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { ResourcePositionEditor } from '../src/resource-layout-client.js'
import { configurePosition, positionRows } from '../src/resource-positions.js'
import { RequestSourceRegistry } from '../src/registry.js'

for (const locale of [0, 1]) test(`ordering and inclusion have independent controls and preserve hidden positions: ${locale}`, async t => {
  const keys = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'], previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]))
  const { window, document } = parseHTML('<html><body><div id="root"></div></body></html>')
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true })
  const sources = [
    { id: 'single', pluginId: 'single-provider', name: 'Single', moduleAvailable: false },
    { id: 'history', pluginId: 'DSH', name: 'History', positions: [{ id: 'content', name: ['历史', 'History'] }] },
    { id: 'card', pluginId: 'card-provider', name: 'Card', positions: [{ id: 'master', name: ['总开关', 'Master'] }, { id: 'name', parentId: 'master', name: ['名称', 'Name'] }, { id: 'description', parentId: 'master', name: ['描述', 'Description'] }, { id: 'external', configurable: false, name: ['外部管理', 'External'] }] },
  ]
  let preset = { backend: 'native', rules: [{ id: 'history', kind: 'history', enabled: true }, { id: 'card', kind: 'card', enabled: true }], layout: { version: 1, source: 'preset-slots', priority: ['preset', 'resource', 'default'], identity: 'preserve', fallback: 'source-order', overrides: [], positions: [{ sourceId: 'missing', positionId: 'content', enabled: true, placement: 'source' }, { sourceId: 'card', positionId: 'description', enabled: false, placement: 'list', anchor: { sourceId: 'card', positionId: 'name', side: 'after' } }] } }
  const root = createRoot(document.getElementById('root')), container = document.getElementById('root')
  const render = () => root.render(h(ResourcePositionEditor, { preset, sources, locale, sourceColor: () => '#666', originName: s => s, onChange: next => { preset = next; render() } }))
  const button = text => [...container.querySelectorAll('button')].find(b => b.textContent === text)
  const checkbox = id => container.querySelector(`[data-position-key="card#${id}"] input`)
  t.after(async () => { await act(() => root.unmount()); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value } })
  await act(render)
  assert.equal(container.querySelectorAll('input[type=checkbox]').length, 0, 'ordering never presents inclusion checkboxes')
  assert.equal(container.querySelector('[data-position-key="card#description"]'), null, 'inactive fields do not occupy ordering space')
  assert.equal(container.querySelector('[data-position-key="missing#content"]'), null, 'unavailable providers do not occupy the ordering list')
  const before = structuredClone(preset)
  await act(() => Simulate.click(button(locale === 0 ? '启用内容' : 'Inclusion')))
  assert.deepEqual(preset, before, 'view switching does not change configuration')
  assert.equal(container.querySelector('[data-position-key="history#content"] input'), null)
  assert.equal(container.querySelector('[data-position-key="missing#content"] input'), null, 'missing providers retain configuration without a toggle')
  assert.equal(checkbox('external'), null, 'provider-owned capability has no pretend toggle')
  assert.equal(checkbox('description').checked, false)
  const single = () => container.querySelector(`[aria-label="${locale === 0 ? '启用位置' : 'Enable position'}: Single"]`)
  assert.equal(single().checked, false)
  await act(() => Simulate.change(single(), { target: { checked: true } }))
  assert.equal(preset.rules.find(rule => rule.kind === 'single').enabled, true, 'one-position providers can be activated from Inclusion')
  await act(() => Simulate.change(single(), { target: { checked: false } }))
  assert.equal(preset.rules.find(rule => rule.kind === 'single').enabled, false)
  const sourceToggle = () => container.querySelector(`[aria-label="${locale === 0 ? '启用来源' : 'Enable source'}: Card"]`)
  await act(() => Simulate.change(sourceToggle(), { target: { checked: false } }))
  assert.equal(preset.rules.find(rule => rule.kind === 'card').enabled, false)
  assert.equal(checkbox('name').checked, true, 'source off retains field selection')
  await act(() => Simulate.change(checkbox('description'), { target: { checked: true } }))
  assert.equal(preset.rules.find(rule => rule.kind === 'card').enabled, false, 'editing a field never turns on its source')
  assert.equal(checkbox('name').checked, true, 'editing one inactive field preserves other selections')
  await act(() => Simulate.change(checkbox('description'), { target: { checked: false } }))
  await act(() => Simulate.change(sourceToggle(), { target: { checked: true } }))
  await act(() => Simulate.change(checkbox('master'), { target: { checked: false } }))
  assert.equal(checkbox('name').checked, true, 'master off retains field selection')
  await act(() => Simulate.click(button(locale === 0 ? '排列顺序' : 'Order')))
  assert.equal(container.querySelector('[data-position-key="card#name"]'), null, 'master-off fields leave the ordering list')
  await act(() => Simulate.click(button(locale === 0 ? '启用内容' : 'Inclusion')))
  await act(() => Simulate.change(checkbox('master'), { target: { checked: true } }))
  await act(() => Simulate.change(checkbox('description'), { target: { checked: true } }))
  await act(() => Simulate.click(button(locale === 0 ? '排列顺序' : 'Order')))
  assert.ok(container.querySelector('[data-position-key="card#description"]'), 'reactivated fields return to ordering')
  const hiddenAnchor = structuredClone(preset.layout.positions.find(p => p.positionId === 'description').anchor)
  const handle = container.querySelector('[data-position-key="card#name"] .dta-handle')
  await act(() => Simulate.keyDown(handle, { key: 'ArrowUp' }))
  assert.deepEqual(preset.layout.positions.find(p => p.positionId === 'description').anchor, hiddenAnchor, 'moving another field preserves its anchor')
  assert.equal(preset.layout.positions.find(p => p.positionId === 'name').placement, 'list')
  const disabled = configurePosition(preset, sources, 'card#description', { enabled: false })
  const moved = configurePosition(disabled, sources, 'card#name', {}, 'history#content', positionRows(disabled, sources).map(r => r.key))
  assert.deepEqual(moved.layout.positions.find(p => p.positionId === 'description'), disabled.layout.positions.find(p => p.positionId === 'description'))
})

test('position parents must name a root position from the same provider', () => {
  const source = { id: 'sample', pluginId: 'sample', name: 'Sample', resolve: () => ({ blocks: [] }) }
  for (const parentId of ['missing', 'field']) assert.throws(() => new RequestSourceRegistry().register({ ...source, positions: [{ id: 'field', parentId, name: ['字段', 'Field'] }] }), /Invalid position parent/)
  assert.doesNotThrow(() => new RequestSourceRegistry().register({ ...source, positions: [{ id: 'master', name: ['总开关', 'Master'] }, { id: 'field', parentId: 'master', name: ['字段', 'Field'] }] }))
})

for (const backend of ['native', 'core']) test(`native history inclusion belongs to the backend: ${backend}`, async t => {
  const keys = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'], previous = Object.fromEntries(keys.map(key => [key, globalThis[key]]))
  const { window, document } = parseHTML('<html><body><div id="root"></div></body></html>')
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true })
  const root = createRoot(document.getElementById('root'))
  t.after(async () => { await act(() => root.unmount()); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value } })
  await act(() => root.render(h(ResourcePositionEditor, { preset: { backend, rules: [{ id: 'history', kind: 'history', enabled: true }] }, sources: [{ id: 'history', pluginId: 'DSH', name: 'History' }], locale: 1, sourceColor: () => '#666', originName: s => s, onChange() {} })))
  await act(() => Simulate.click([...document.querySelectorAll('button')].find(button => button.textContent === 'Inclusion')))
  assert.equal(!!document.querySelector('[aria-label="Enable position: History"]'), backend === 'core')
})
