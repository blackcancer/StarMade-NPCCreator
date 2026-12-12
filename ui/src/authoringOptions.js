/** @fileoverview Batch-local native option templates; no shared live DOM or business authority. */
import { authoringMessage as message } from './authoringMessages.js';

/** Eligible owners for both attachment forms, in project order. */
export function eligibleCreationOwner(row) {
  return row.enabled && row.kind === 'text' && !row.reactions.length
    && Object.keys(row.entry).every(key => key === 'menuKind' && row.entry.menuKind === 'npc_say_menu');
}

/**
 * Construct identical ordered option lists once per render batch. Native clones
 * preserve text (including control characters) without HTML parsing or shared
 * live nodes. This factory retains no project, edit token or global cache.
 * @param {Document} document Owner document of all controls in this batch.
 * @returns {((input: HTMLSelectElement, choices: string[][], selected: string) => void) & {clear: () => void}}
 * Append a complete fresh option list, including an unresolved saved reference.
 */
export function createCreationOptions(document) {
  const templates = new Map();
  const append = (input, choices, selected) => {
    const values = [['', '—'], ...choices];
    if (!values.some(([id]) => id === selected)) values.push([selected, message('unresolved')]);
    const key = JSON.stringify(values);
    let template = templates.get(key);
    if (!template) {
      template = document.createDocumentFragment();
      for (const [id, name] of values) {
        const option = document.createElement('option'); option.textContent = name + ' [' + id + ']'; option.value = id; template.append(option);
      }
      templates.set(key, template);
    }
    input.append(template.cloneNode(true));
  };
  append.clear = () => templates.clear();
  return append;
}
