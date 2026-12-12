/** @fileoverview Recoverable central text editor; no second business store or executable templates. */
import { projectTextReport, updateProjectText } from '../../src/project/ProjectTexts.ts';
import { businessReadView } from './projectReadView.js';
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
  let stamp = null, busy = false, refreshRevision = 0;
  const updateText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const failure = error => { element('textStatus').textContent = message('refused') + ': ' + String(error.message); };
  const current = () => {
    const draft = projectUI.businessDraft();
    if (draft.stamp !== stamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
    return draft;
  };
  const form = () => Object.fromEntries(fields.map(key => [key, element('textEdit-' + key).value]));
  function renderReport(draft) {
    try {
      const input = form(), requested = input.locales;
      const replacement = input.textRef ? { key: input.key, values: JSON.parse(input.values), placeholders: JSON.parse(input.placeholders) } : null;
      const locales = requested ? requested.split(',').map(value => value.trim()) : undefined;
      const reporting = projectUI.reportBusinessTexts;
      const result = typeof reporting === 'function'
        ? Reflect.apply(reporting, projectUI, [draft.stamp, input.textRef, replacement, locales])
        : projectTextReport(input.textRef ? updateProjectText(draft.project, input.textRef, replacement) : draft.project, locales);
      const report = { ...result, draftTextRef: input.textRef || null };
      updateText(element('textReport'), JSON.stringify(report, null, 2));
      updateText(element('textStatus'), report.diagnostics.length ? report.diagnostics.map(issue => issue.code + ': ' + issue.entityId + ' / ' + issue.property).join('\n') : message('valid'));
      return report;
    } catch (error) { failure(error); return null; }
  }
  function check() {
    refreshRevision++;
    try { return renderReport(projectUI.businessDraft()); }
    catch (error) { failure(error); return null; }
  }
  function stage() {
    refreshRevision++;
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
  function* refreshWork(current = null) {
      try {
        const draft = businessReadView(projectUI), saved = projectTextDraft(draft.project);
        const select = element('textEdit-textRef'), entries = [['', message('choose')],
          ...draft.project.semantics.texts.map(text => [text.id, text.key + ' [' + text.id + ']'])];
        // The synchronous public refresh drains these same complete phases.
        // The owned async path separates full initial admission from actual
        // option inspection/construction and later complete reporting.
        yield;
        if (current && !current()) return false;
        const actual = select.children;
        // Inspect complete actual controls, not a retained model fingerprint.
        // Build off-DOM and attach once: repeated select.append reindexes large
        // live option collections even when the panel is currently collapsed.
        if (actual.length !== entries.length || entries.some(([value, label], index) =>
          actual[index].tagName !== 'OPTION' || actual[index].value !== value || actual[index].textContent !== label)) {
          const fragment = document.createDocumentFragment();
          for (let index = 0; index < entries.length; index++) {
            const [value, label] = entries[index];
            const option = document.createElement('option'); option.value = value; option.textContent = label; fragment.append(option);
            if ((index + 1) % 64 === 0 && index + 1 < entries.length) {
              yield;
              if (current && !current()) return false;
            }
          }
          if (current && (!current() || businessReadView(projectUI).stamp !== draft.stamp || !current())) return false;
          select.replaceChildren(fragment);
        } else if (current && (!current() || businessReadView(projectUI).stamp !== draft.stamp || !current())) return false;
        stamp = draft.stamp;
        for (const key of fields) {
          const node = element('textEdit-' + key);
          if (node.value !== saved[key]) node.value = saved[key];
        }
        yield;
        if (current && !current()) return false;
        // The normal reporting port independently repeats its full live draft
        // guard. Older ports still need a fresh complete draft after host tasks.
        const reporting = typeof projectUI.reportBusinessTexts === 'function';
        const latest = current && !reporting ? businessReadView(projectUI) : draft;
        if (current && (!current() || latest.stamp !== draft.stamp)) return false;
        return renderReport(latest) !== null;
      } catch (error) {
        if (current && !current()) return false;
        stamp = null; failure(error); return false;
      }
  }
  return {
    apply, check,
    refresh() {
      refreshRevision++;
      const work = refreshWork();
      for (;;) { const step = work.next(); if (step.done) return; }
    },
    /**
     * Prepare every text option and field, then publish the complete report.
     * Synchronous controls and fresh whole-business guards retain authority;
     * input/check/refresh supersession never overwrites newer user text.
     * @param {{current:()=>boolean,yieldTask:()=>Promise<void>}} pacing Live view owner and host task.
     * @returns {Promise<boolean>} True for a complete current report; false for refusal/retirement.
     * @throws {Error} Host scheduling refusal propagates; no partial success is reported.
     * @example await texts.refreshAsync(pacing);
     */
    async refreshAsync(pacing) {
      const token = ++refreshRevision, current = () => token === refreshRevision && pacing.current();
      if (!current()) return false;
      const work = refreshWork(current);
      try {
        for (;;) {
          if (!current()) return false;
          const step = work.next();
          if (step.done) return step.value;
          await pacing.yieldTask();
        }
      } finally { work.return(); }
    },
  };
}
