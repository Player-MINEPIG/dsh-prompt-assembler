import { createMessage } from '@deepseek-ai/dsh-llm'
import { renderOfficialSections } from './native-backend.js'

// An ordered preset owns the whole presentation. Incremental admission would
// keep removed instructions and sort unrelated providers by their old orders.
// Complete mode also lets DSH supersede the preset when the plugin is unloaded.
export function orderedPresentation(assembly) {
  const sections = assembly.sections.filter(section => !section.retire)
    .map((section, order) => ({ ...section, order }))
  if (!sections.length) sections.push({ name: 'dsh-prompt-assembler:empty', order: 0, text: '' })
  sections[0].complete = true
  return { ...assembly, sections }
}

// DSH rebuilds the head after a whole (unattributed) system snapshot. Reassert
// the same visible head only when the ordered presentation changes. DSH owns
// the ensuing attributed replacement, including recovery after interruption.
export function reconcilePresentation({ agent, turn, step, signal }, assembly) {
  const session = agent.session
  const head = session.surface.systemNodes[0]
  if (!head) return
  const systems = session.deriveMessages().filter(message => message.role === 'system')
  const previous = systems[0]
  if (!previous?.source?.sections) return
  const entries = assembly.sections.map(section => ({
    name: section.name,
    text: renderOfficialSections({ ...assembly, sections: [section] }).trim(),
  }))
  if (systems.slice(1).every(message => !message.content.length) && previous.source.complete && previous.source.sections.length === entries.length
    && previous.source.sections.every((part, index) => part.name === entries[index].name
      && previous.content[part.contentIndex]?.text === entries[index].text)) return
  signal?.throwIfAborted()
  const message = createMessage({ role: 'system', content: previous.content, source: { kind: 'system-prompt' } })
  session.append('system/message', { turn, step, message }, {
    surfaceOp: { op: 'replace', startSeq: head.seq, endSeq: head.seq }, sourceEventSeqs: [head.seq],
  })
}
