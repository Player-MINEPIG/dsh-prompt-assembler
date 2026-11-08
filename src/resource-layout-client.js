import { AssemblyError } from './assembly-error.js'
import { createElement as h, useState } from 'react'
import { SortableList } from './sortable-list.js'
import { configurePosition, resolvedPositionRows, priorityOrder } from './resource-positions.js'
import { createPositionStrategyRegistry } from './strategies.js'

export const strategyName = (id, strategies, locale = 0) => strategies?.find(s => s.id === id)?.name?.[locale] ?? id


export function SummaryMetadata({ items, className = '' }) {
  return h('dl', { className: `dta-summary-meta ${className}`, style: { '--dta-meta-columns': items.length } }, ...items.map(item => h('div', { key: item.label }, h('dt', null, item.label), h('dd', { className: item.className }, item.content))))
}

/** Configuration comes from provider capabilities, never from activated preview blocks. */
export function ResourcePositionEditor({ preset, sources, strategies = createPositionStrategyRegistry().list(), preview, resolving, resolutionError, locale = 0, busy, onChange, sourceColor, originName, sourceName = id => sources.find(s => s.id === id)?.name ?? id }) {
  const t = (zh, en) => locale === 0 ? zh : en
  const [view, setView] = useState('order')
  const rows = resolvedPositionRows(preset, sources, preview)
  const policy = preset.layout ?? { version: 1, source: 'preset-slots', priority: ['preset', 'resource', 'default'], identity: 'preserve', fallback: 'source-order', overrides: [] }
  const changePolicy = patch => onChange({ ...preset, layout: { ...policy, ...patch, ...(patch.priority ? { source: 'preset-slots' } : {}) } })
  const priorities = priorityOrder({ layout: policy })
  const priorityNames = Object.fromEntries(priorities.map(id => [id, strategyName(id, strategies, locale) + (strategies.some(s => s.id === id) ? '' : t('（未注册）', ' (unavailable)'))]))
  const available = strategies.filter(s => !priorities.includes(s.id))
  const movePriority = (id, before) => {
    if (id === before) return
    const next = priorities.filter(p => p !== id), at = before == null ? next.length : next.indexOf(before)
    if (at < 0) return
    next.splice(at, 0, id); changePolicy({ priority: next })
  }
  const fixed = row => ['native-system', 'history', 'input'].includes(row.sourceId)
  const update = (row, patch, before, activateSource = false) => {
    const next = configurePosition(preset, sources, row.key, patch, before, rows.map(r => r.key))
    onChange({ ...next, rules: activateSource ? next.rules : preset.rules, layout: { ...next.layout, positions: next.layout.positions.map(position => {
      const original = rows.find(row => row.sourceId === position.sourceId && row.positionId === position.positionId)
      return { ...position, enabled: original.key === row.key && patch.enabled !== undefined ? patch.enabled : fieldEnabled(original) }
    }) } })
  }
  const title = row => row.source.positions ? row.position.name[locale] ?? row.position.name[0] : sourceName(row.sourceId)
  const controlled = row => row.missing || row.position.configurable === false || preset.backend === 'native' && ['history', 'input'].includes(row.sourceId)
  const placement = row => row.missing ? t('来源未注册', 'Provider unavailable') : fixed(row) ? t('DSH 管理', 'Managed by DSH') : row.placement === 'list' ? t('自定义位置', 'Custom position') : t('自动定位', 'Automatic placement')
  const detail = row => h('details', { className: 'dta-position-info' }, h('summary', null, t('说明', 'Details')),
    h('div', { className: 'dta-position-info-body' },
      h('p', null, row.source.moduleAvailable === false ? t('当前无内容；资源可用后生效。', 'No content currently; applies when resources become available.') : fixed(row) ? t('原生边界由 DSH 管理。', 'DSH manages this native boundary.') : t('拖动设置自定义位置；未移动的内容按自动定位规则排列。', 'Drag to set a custom position. Other content follows automatic placement rules.')),
      row.split && h('p', null, t('内容分散在多个位置，请查看装配结果。', 'Content spans multiple positions; inspect the assembly result.')),
      row.position.note && h('p', null, row.position.note[locale]),
      h(SummaryMetadata, { items: [
        { label: t('稳定性', 'Stability'), content: ({ asset: t('正文随资源变化；宏与引用可能随请求变化', 'Text follows assets; macros and references may vary per request'), conversation: t('随对话变化', 'Changes with conversation'), evaluation: t('每次求值可能变化', 'May change on evaluation'), assembly: t('由原生装配决定', 'Determined by native assembly'), snapshot: t('已保存的快照', 'Saved snapshot') })[row.source.stability] ?? t('来源未声明', 'Not declared by provider') },
        ...(row.position.macros?.length ? [{ label: t('预设宏 / 插槽', 'Preset macros / slots'), content: row.position.macros.map(m => `{{${m}}}`).join(' · ') }] : []),
      ] }),
      !fixed(row) && row.position.configurable !== false && row.placement === 'list' && h('button', { disabled: busy, onClick: () => update(row, { placement: 'source' }) }, t('恢复自动定位', 'Restore automatic placement'))))
  const parentOf = row => rows.find(parent => parent.sourceId === row.sourceId && parent.positionId === row.position.parentId)
  const orderRows = rows.filter(row => preset.backend === 'native' && ['history', 'input'].includes(row.sourceId) || row.enabled && !row.missing && parentOf(row)?.enabled !== false)
  const sourceRules = id => preset.rules.filter(rule => rule.kind === id && rule.inputMode !== 'text')
  const fieldEnabled = row => preset.layout?.positions?.find(p => p.sourceId === row.sourceId && p.positionId === row.positionId)?.enabled ?? row.position.configurable !== false
  const changeSource = (group, enabled) => {
    const id = group[0].sourceId, current = sourceRules(id)
    if (current.length === 1) onChange({ ...preset, rules: preset.rules.map(rule => rule === current[0] ? { ...rule, enabled } : rule) })
    else if (enabled && current.length === 0) {
      const row = group.find(row => row.position.configurable !== false)
      if (row) { const next = configurePosition(preset, sources, row.key, { enabled: true }); onChange({ ...next, layout: preset.layout }) }
    }
  }
  const inclusionRow = row => {
    const parent = parentOf(row)
    const single = rows.filter(position => position.sourceId === row.sourceId).length === 1 && sourceRules(row.sourceId).length <= 1
    const changeInclusion = enabled => {
      if (!single) return update(row, { enabled })
      if (enabled) update(row, { enabled: true }, undefined, true)
      else changeSource([row], false)
    }
    return h('div', { key: row.key, className: 'dta-inclusion-row', 'data-position-key': row.key, 'data-child': !!parent },
      controlled(row) ? h('div', { className: 'dta-inclusion-label' }, h('strong', null, title(row)), h('small', null, row.missing ? t('来源未注册；保留配置', 'Provider unavailable; configuration retained') : t('由来源管理', 'Managed by provider'))) :
        h('label', { className: 'dta-inclusion-label' }, h('input', { type: 'checkbox', checked: single ? row.enabled : fieldEnabled(row), disabled: busy, 'aria-label': `${t('启用位置', 'Enable position')}: ${title(row)}`, onChange: e => changeInclusion(e.target.checked) }), h('span', null, title(row))), detail(row))
  }
  return h('section', { className: 'dta-resource-layout', 'aria-label': t('资源位置配置', 'Resource positions') },
    h('div', { className: 'dta-layout-views', 'aria-label': t('配置方式', 'Configuration view') },
      ...[['order', t('排列顺序', 'Order')], ['inclusion', t('启用内容', 'Inclusion')]].map(([id, label]) => h('button', { key: id, type: 'button', 'aria-pressed': view === id, onClick: () => setView(id) }, label))),
    h('p', { className: 'dta-help' }, view === 'order' ? t('拖动已启用的位置调整顺序。展开说明可查看来源、宏和定位规则。', 'Drag enabled positions to arrange content. Open Details for source, macros and placement rules.') : t('选择进入装配的内容。来源总开关和字段开关分别设置，排序保持不变。', 'Choose content to include. Source masters and individual fields are separate; ordering stays unchanged.')),
    view === 'order' ? h('div', null,
      h('details', { className: 'dta-placement-settings' }, h('summary', null, t('自动定位设置', 'Automatic placement settings')),
        !preset.layout && h('p', { className: 'dta-help' }, t('修改位置或排序设置后采用资源位置配置。', 'Editing a position or sorting setting adopts resource position configuration.')),
        h('p', { className: 'dta-help' }, t('手动位置优先，其余内容按以下优先级自动定位。', 'Manual positions take precedence. Remaining content follows these priorities.')),
        h(SortableList, { className: 'dta-priorities', label: t('排序优先级列表', 'Sorting priority list'), items: priorities, itemKey: id => id, itemName: id => priorityNames[id], handleLabel: t('拖动优先级', 'Drag priority'), busy, locale, onMove: movePriority,
          renderItem: (id, index, handle) => h('div', { className: 'dta-priority-row', 'data-priority': id }, handle, h('span', null, `${index + 1}. ${priorityNames[id]}`), !['preset', 'resource', 'default'].includes(id) && h('button', { disabled: busy, onClick: () => changePolicy({ priority: priorities.filter(p => p !== id) }) }, t('移除', 'Remove'))) }),
        available.length > 0 && h('label', null, t('添加排序策略', 'Add position strategy'), h('select', { disabled: busy, value: '', onChange: e => { if (e.target.value) changePolicy({ priority: [e.target.value, ...priorities] }) } }, h('option', { value: '' }, t('选择已注册的策略…', 'Choose a registered strategy…')), ...available.map(s => h('option', { key: s.id, value: s.id }, strategyName(s.id, strategies, locale))))),
        h('div', { className: 'dta-resource-policy' },
          h('label', null, t('身份处理', 'Identity'), h('select', { disabled: busy, value: policy.identity, onChange: e => changePolicy({ identity: e.target.value }) }, h('option', { value: 'preserve' }, t('保留来源身份', 'Preserve source roles')), h('option', { value: 'position' }, t('允许按位置适配', 'Allow position adaptation')))),
          h('label', null, t('缺失定位', 'Missing targets'), h('select', { disabled: busy, value: policy.fallback, onChange: e => changePolicy({ fallback: e.target.value }) }, h('option', { value: 'source-order' }, t('回退并说明原因', 'Fall back with explanation')), h('option', { value: 'error' }, t('拒绝装配', 'Reject assembly'))))),
        preset.layout?.overrides.length > 0 && h('div', { className: 'dta-notice dta-help' }, t('策略含有旧的具体资源定位，清除前请检查装配结果。', 'This strategy contains older asset-specific overrides. Inspect the result before clearing them.'), h('button', { disabled: busy, onClick: () => changePolicy({ overrides: [] }) }, t('清除旧资源定位', 'Clear asset-specific overrides')))),
      resolutionError ? h(AssemblyError, { message: resolutionError, locale, context: t('位置解析失败，暂时显示配置顺序。', 'Position resolution failed; showing configured order.') }) : resolving && h('p', { className: 'dta-help', role: 'status' }, t('正在更新位置…', 'Resolving positions…')),
      h(SortableList, { className: 'dta-position-list', label: t('内容排列顺序', 'Content order'), items: orderRows, itemKey: row => row.key, itemName: title, handleLabel: t('移动位置', 'Move position'), busy, locale,
        canMove: row => !fixed(row) && !row.missing && row.position.configurable !== false,
        onMove: (row, before) => update(row, {}, before?.key ?? null),
        renderItem: (row, index, handle) => h('article', { className: 'dta-position-row', 'data-position-key': row.key },
          h('div', { className: 'dta-position-summary' }, !fixed(row) && !controlled(row) ? handle : h('span', { className: 'dta-position-anchor', 'aria-hidden': true }),
            h('div', { className: 'dta-position-name' }, h('strong', null, title(row)), h('small', { className: 'dta-origin' }, `${originName(row.source.pluginId)} · ${placement(row)}`)), detail(row))) }),
      rows.length > orderRows.length && h('button', { className: 'dta-show-inclusion', type: 'button', onClick: () => setView('inclusion') }, t(`另有 ${rows.length - orderRows.length} 个未启用位置 · 管理启用内容`, `${rows.length - orderRows.length} inactive positions · Manage inclusion`))) :
      h('div', { className: 'dta-inclusion-groups' }, ...[...new Set(rows.map(row => row.sourceId))].map(id => {
        const group = rows.filter(row => row.sourceId === id)
        const rules = sourceRules(id), hasMaster = group.length > 1 && rules.length <= 1 && group.some(row => !controlled(row))
        return h('section', { key: id, className: 'dta-inclusion-group' }, group.length > 1 && h('h3', null, hasMaster ? h('label', { className: 'dta-inclusion-label' }, h('input', { type: 'checkbox', checked: rules.some(rule => rule.enabled), disabled: busy, 'aria-label': `${t('启用来源', 'Enable source')}: ${sourceName(id)}`, onChange: e => changeSource(group, e.target.checked) }), h('span', null, sourceName(id))) : sourceName(id)), hasMaster && !rules.some(rule => rule.enabled) && h('small', { className: 'dta-group-status' }, t('来源已关闭，字段选择已保留', 'Source is off; field selections retained')), rules.length > 1 && h('small', null, t('此来源含多条规则，请在「来源、文本与投递设置」中分别启停。', 'This source has multiple rules; enable them individually in Source, text and delivery settings.')), ...group.map(inclusionRow))
      })))
}

export function PositionDecisions({ preview, sources, strategies = createPositionStrategyRegistry().list(), locale = 0, sourceName = id => sources.find(s => s.id === id)?.name ?? id }) {
  const t = (zh, en) => locale === 0 ? zh : en
  const names = { user: t('采用手动排列', 'Manual order applied'), preset: t('采用预设插槽', 'Preset slot applied'), runtime: t('服从 DSH 运行时约束', 'DSH runtime constraint wins'), 'resource-depth': t('采用资源深度', 'Resource depth applied'), source: t('采用资源默认位置', 'Source position applied'), default: t('由来源默认顺序排列', 'Default source order applied'), resource: t('由资源自带位置排列', 'Resource position applied'), unavailable: t('来源或位置未注册，已回退', 'Provider/position unavailable; fallback applied'), disabled: t('已关闭，不进入结果', 'Disabled; excluded') }
  const decisions = preview?.resourceLayout?.positionDecisions ?? []
  const descriptors = preview?.resourceLayout?.strategies ?? strategies
  const name = id => id === 'user' ? t('自定义位置', 'Custom position') : strategyName(id, descriptors, locale)
  const unique = [...new Map(decisions.map(d => [`${d.sourceId}/${d.positionId}/${d.decision}`, d])).values()]
  return unique.length > 0 && h('details', { className: 'dta-position-decisions', open: true }, h('summary', null, t('排序处理结果', 'Sorting decisions')), preview.resourceLayout.priorityOrder && h('p', { className: 'dta-help' }, `${t('本次自动定位优先级', 'Priority used')}: ${preview.resourceLayout.priorityOrder.map(p => name(p)).join(' → ')}`), preview.resourceLayout.sortingStages?.length > 0 && h('ol', { className: 'dta-sorting-stages' }, ...preview.resourceLayout.sortingStages.map(stage => h('li', { key: stage.strategy }, `${name(stage.strategy)}: ${t('定位', 'Placed')} ${stage.nodeIds.length} ${t('项，低优先级规则不覆盖', 'items; lower priorities do not override')}`))), h('ul', null, ...unique.map((d, i) => {
    const source = sources.find(s => s.id === d.sourceId), position = source?.positions?.find(p => p.id === d.positionId)
    return h('li', { key: i }, `${position?.name?.[locale] ?? sourceName(d.sourceId)}: ${names[d.decision] ?? name(d.decision)}${d.code === 'POSITION_ANCHOR_MISSING' ? t('（资源锚点不可用）', ' (resource anchor unavailable)') : d.requested ? t('（该资源已由此前策略或运行时定位）', ' (already placed by an earlier strategy or runtime)') : ''}`)
  })))
}
