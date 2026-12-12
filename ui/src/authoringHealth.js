import { authoringMessage as message } from './authoringMessages.js';
import { authoringIndex } from './authoringModel.js';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';
import { projectTextReport, updateProjectText } from '../../src/project/ProjectTexts.ts';

export function explain(code) {
  if (/SCOPE|NAMESPACE/.test(code)) return message('healthScope');
  if (/REFERENCE|TARGET|NOT_FOUND/.test(code)) return message('healthLink');
  if (/TRANSLATION|PLACEHOLDER/.test(code)) return message('healthTranslation');
  return message('healthField');
}

export function impossible(condition) {
  if (condition.kind === 'constant') return !condition.value;
  if (condition.kind === 'any') return condition.operands.every(impossible);
  if (condition.kind !== 'all') return false;
  let min = -Infinity, max = Infinity;
  const positive = new Set(), negative = new Set();
  for (const term of condition.operands) {
    if (impossible(term)) return true;
    if (term.kind === 'not') negative.add(JSON.stringify(term.operand));
    else positive.add(JSON.stringify(term));
    if (term.kind === 'credits' && Number.isInteger(term.amount)) {
      if (['>', '>=', '=='].includes(term.operator)) min = Math.max(min, term.amount + Number(term.operator === '>'));
      if (['<', '<=', '=='].includes(term.operator)) max = Math.min(max, term.amount - Number(term.operator === '<'));
    }
  }
  return min > max || [...positive].some(key => negative.has(key));
}

/** Diagnostics are advisory except for the actual compiler's blocking errors. */
export function healthReport(project) {
  const s = project.semantics, issues = [], seen = new Set(), compiled = new Set();
  const add = (level, code, id, detail = '') => {
    const key = JSON.stringify([code, id, detail]);
    if (seen.has(key)) return;
    seen.add(key); issues.push({ level, code, id, detail });
  };
  const index = authoringIndex(project, s.dialogues[0]?.id);
  for (const dialogue of s.dialogues) {
    if (!compiled.has(dialogue.npcRef)) {
      compiled.add(dialogue.npcRef);
      const result = compileProjectPackage(project, dialogue.id, undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
      for (const issue of result.diagnostics) add('healthError', issue.code, issue.entityId, issue.property);
    }
    const graph = dialogue === s.dialogues[0] ? index.graph : authoringIndex(project, dialogue.id).graph;
    const adjacency = new Map(graph.nodes.map(row => [row.id, []]));
    for (const edge of graph.edges) if (edge.enabled && edge.resolved) adjacency.get(edge.from).push(edge.to);
    const reached = new Set([graph.root]);
    for (const id of reached) for (const next of adjacency.get(id) ?? []) reached.add(next);
    for (const node of graph.nodes) {
      if (node.enabled && !reached.has(node.id)) add('healthWarning', 'healthPath', node.id);
    }
    const actions = new Map();
    for (const node of s.nodes) if (node.dialogueRef === dialogue.id && node.enabled) {
      const { action, condition } = node.entry;
      if (condition && impossible(condition)) add('healthWarning', 'healthCondition', node.id);
      if (action) actions.set(node.id, action);
    }
    for (const [id, action] of actions) {
      const grant = action.kind === 'grant-blocks' || action.kind === 'adjust-credits' && action.amount > 0;
      const debit = action.kind === 'withdraw-blocks' || action.kind === 'adjust-credits' && action.amount < 0;
      if (!grant && !debit) continue;
      const visited = new Set(adjacency.get(id));
      for (const next of visited) {
        if (next === id && grant) add('healthWarning', 'healthRepeat', id);
        const other = actions.get(next);
        if (debit && (other?.kind === 'grant-blocks' || other?.kind === 'adjust-credits' && other.amount > 0))
          add('healthWarning', 'healthPayment', id, next);
        for (const child of adjacency.get(next)) visited.add(child);
      }
    }
  }
  for (const row of index.records) {
    if (['variable', 'text', 'module', 'moduleInstance', 'dialogue'].includes(row.kind)
      && !index.links(row.id).incoming.length) add('healthSuggestion', 'healthUnused', row.id);
  }
  for (const issue of projectTextReport(project).diagnostics)
    add('healthWarning', issue.code, issue.entityId, issue.property);
  return issues;
}

export function installHealth(browser, projectUI, workspace, authoring) {
  const { document } = browser, el = id => document.getElementById(id);
  const rows = el('healthRows'), status = el('healthStatus'), marked = new Set();
  function button(label, fn) {
    const node = document.createElement('button'); node.textContent = label;
    node.type = 'button'; node.className = 'btn btn-secondary'; node.onclick = fn; return node;
  }
  el('healthCheck').onclick = () => {
    rows.replaceChildren();
    for (const svg of marked) svg.classList.remove('npcIssue');
    marked.clear();
    try {
      const draft = projectUI.businessDraft(), project = draft.project, issues = healthReport(project);
      status.textContent = ['healthError', 'healthWarning', 'healthSuggestion'].map(level =>
        message(level) + ' ' + issues.filter(item => item.level === level).length).join(' · ');
      for (const issue of issues) {
        const card = document.createElement('article');
        const text = issue.code.startsWith('health') ? message(issue.code) : explain(issue.code) + ' ' + issue.code;
        const description = message(issue.level) + ' · ' + text + ' ' + issue.detail;
        card.textContent = description;
        if (issue.id) {
          card.append(button(issue.id, () => authoring.selectEntity(issue.id, true)));
          const block = workspace.getBlockById(project.presentation.bindings[issue.id]);
          if (block) {
            const svg = block.getSvgRoot();
            svg.classList.add('npcIssue'); marked.add(svg);
          }
        }
        if (issue.code === 'PROJECT_MISSING_TRANSLATION') {
          const row = project.semantics.texts.find(row => row.id === issue.id);
          const locale = issue.detail.slice('values.'.length), value = row.values[project.semantics.dialogueLocale];
          if (value !== undefined) card.append(button(message('healthPreview'), () => {
            if (!browser.confirm(message('healthPreview') + '\n' + row.key + ' · ' + locale + ' ← ' + value)) return;
            try {
              const next = updateProjectText(project, row.id, { key: row.key,
                values: { ...row.values, [locale]: value }, placeholders: row.placeholders });
              projectUI.stageBusinessEdit(next, draft.stamp);
              status.textContent = message('storyStaged');
            } catch (error) { status.textContent = String(error.message); }
          }));
        }
        rows.append(card);
      }
    } catch (error) { status.textContent = String(error.message); }
  };
}
