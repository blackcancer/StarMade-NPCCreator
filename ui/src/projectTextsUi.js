/** @fileoverview Recoverable central text editor; no second business store or executable templates. */
import { projectTextReport, updateProjectText } from '../../src/project/ProjectTexts.ts';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { textMessage as message } from './projectTextMessages.js';

const fields = ['textRef', 'key', 'values', 'placeholders', 'locales'];
/** Raw form JSON is deliberately retained even when it cannot yet become a translation. */
export function projectTextDraft(project) {
  const saved = project.presentation.navigation.textEditing;
  if (saved === undefined) return { version: 1, textRef: '', key: '', values: '{}', placeholders: '[]', locales: '' };
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || saved.version !== 1
      || Object.keys(saved).length !== fields.length + 1 || fields.some(key => typeof saved[key] !== 'string'))
    throw new Error('PROJECT_TEXT_DRAFT');
  return structuredClone(saved);
}

/** All input uses the existing stamped whole-project staging/apply/checkpoint boundary. */
export function createProjectTextsUI({ projectUI, document }) {
  const element = id => document.getElementById(id);
  document.querySelectorAll('[data-text-message]').forEach(node => { node.textContent = message(node.dataset.textMessage); });
  let stamp = null, busy = false;
  const failure = error => { element('textStatus').textContent = message('refused') + ': ' + String(error.message); };
  const current = () => {
    const draft = projectUI.businessDraft();
    if (draft.stamp !== stamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
    return draft;
  };
  const form = () => Object.fromEntries(fields.map(key => [key, element('textEdit-' + key).value]));
  function check() {
    try {
      const draft = projectUI.businessDraft(), input = form(), requested = input.locales;
      const candidate = input.textRef ? updateProjectText(draft.project, input.textRef, { key: input.key,
        values: JSON.parse(input.values), placeholders: JSON.parse(input.placeholders) }) : draft.project;
      const report = { ...projectTextReport(candidate, requested ? requested.split(',').map(value => value.trim()) : undefined), draftTextRef: input.textRef || null };
      element('textReport').textContent = JSON.stringify(report, null, 2);
      element('textStatus').textContent = report.diagnostics.length ? report.diagnostics.map(issue => issue.code + ': ' + issue.entityId + ' / ' + issue.property).join('\n') : message('valid');
      return report;
    } catch (error) { failure(error); return null; }
  }
  function stage() {
    try {
      const draft = current(), candidate = JSON.parse(serializeNpcProject(draft.project));
      candidate.presentation.navigation.textEditing = { version: 1, ...form() };
      stamp = projectUI.stageBusinessEdit(candidate, draft.stamp).stamp;
      return true;
    } catch (error) { failure(error); return false; }
  }
  function select() {
    try {
      const draft = current(), textRef = element('textEdit-textRef').value;
      const text = draft.project.semantics.texts.find(row => row.id === textRef);
      if (!text && textRef !== '') throw new Error('PROJECT_TEXT_NOT_FOUND');
      element('textEdit-key').value = text ? text.key : '';
      element('textEdit-values').value = JSON.stringify(text ? text.values : {}, null, 2);
      element('textEdit-placeholders').value = JSON.stringify(text ? text.placeholders : [], null, 2);
      return stage();
    } catch (error) { failure(error); return false; }
  }
  async function apply() {
    if (busy) return false;
    busy = true;
    const release = () => { busy = false; element('textApply').disabled = false; };
    try {
      element('textApply').disabled = true;
      const draft = current(), input = form();
      const candidate = updateProjectText(draft.project, input.textRef, { key: input.key,
        values: JSON.parse(input.values), placeholders: JSON.parse(input.placeholders) });
      const staged = projectUI.stageBusinessEdit(candidate, draft.stamp);
      stamp = staged.stamp;
      const applied = await projectUI.applyBusinessDraft(staged.stamp);
      element('textStatus').textContent = message(applied ? 'applied' : 'staged');
      release();
      return applied;
    } catch (error) {
      release();
      failure(error);
      return false;
    }
  }
  element('textEdit-textRef').addEventListener('change', select);
  for (const key of fields.slice(1)) element('textEdit-' + key).addEventListener('input', stage);
  element('textApply').addEventListener('click', () => void apply());
  element('textCheck').addEventListener('click', check);
  return {
    apply, check,
    refresh() {
      try {
        const draft = projectUI.businessDraft(), saved = projectTextDraft(draft.project);
        stamp = draft.stamp;
        element('textEdit-textRef').replaceChildren();
        for (const [value, label] of [['', message('choose')], ...draft.project.semantics.texts.map(text => [text.id, text.key + ' [' + text.id + ']'])]) {
          const option = document.createElement('option'); option.value = value; option.textContent = label; element('textEdit-textRef').append(option);
        }
        for (const key of fields) element('textEdit-' + key).value = saved[key];
        check();
      } catch (error) { stamp = null; failure(error); }
    },
  };
}
