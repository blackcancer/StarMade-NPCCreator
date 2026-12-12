import { authoringMessage as message } from './authoringMessages.js';
import { projectTextReport } from '../../src/project/ProjectTexts.ts';

const invalid = () => { throw new Error('PROJECT_TRANSLATION_CSV'); };
// Apostrophes are reversible even for cells starting with an apostrophe.
const quote = value => '"' + value.replace(/^([\s]*[=+@'\-])/, "'$1").replaceAll('"', '""') + '"';
export function translationCsv(rows) {
  return rows.map(row => row.map(quote).join(',')).join('\r\n');
}
export function csvRows(source, escaped = true) {
  const decode = value => escaped ? value.replace(/^'(?=\s*[=+@'\-])/, '') : value;
  const rows = [], row = [];
  let value = '', quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (source[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',' || c === '\r' || c === '\n') {
      row.push(decode(value)); value = ''; closed = false;
      if (c !== ',') {
        rows.push(row.splice(0));
        if (c === '\r' && source[i + 1] === '\n') i++;
      }
    } else if (closed) invalid();
    else if (c === '"') { if (value) invalid(); quoted = true; }
    else value += c;
  }
  if (quoted) invalid();
  if (row.length || value || closed) rows.push([...row, decode(value)]);
  return rows;
}

export function installGrid(browser, projectUI) {
  const { document } = browser, el = id => document.getElementById(id);
  const dialog = el('gridDialog'), table = el('gridTable'), report = el('gridReport'), apply = el('gridApply');
  const locales = el('gridLocales'), glossary = el('gridGlossary');
  let draft, columns, candidate, revision = 0;
  const cancel = () => { revision++; candidate = null; apply.disabled = true; report.textContent = ''; };
  const guard = fn => async () => {
    try { await fn(); } catch (error) { cancel(); report.textContent = String(error.message); }
  };
  const matrix = () => [['id', 'key', ...columns], ...[...table.rows].slice(1).map(row =>
    [row.dataset.id, row.cells[0].textContent, ...[...row.querySelectorAll('textarea')].map(input => input.value)])];
  const storage = () => 'npc.translations.' + draft.project.project.id;
  function load() {
    cancel(); draft = projectUI.businessDraft();
    const s = draft.project.semantics, selected = locales.value.split(',').map(value => value.trim()).filter(Boolean);
    const result = projectTextReport(draft.project, selected.length ? selected : undefined);
    columns = result.locales;
    locales.value = columns.join(', ');
    const data = JSON.parse(browser.localStorage.getItem(storage()) || '{"review":[],"glossary":""}');
    glossary.value = data.glossary;
    const previous = new Map(data.review);
    table.replaceChildren();
    const head = table.insertRow();
    for (const key of ['key', ...columns]) head.insertCell().textContent = key;
    for (const text of s.texts) {
      const row = table.insertRow(); row.dataset.id = text.id;
      row.insertCell().textContent = text.key;
      const stale = previous.has(text.id) && previous.get(text.id) !== text.values[s.dialogueLocale];
      for (const locale of columns) {
        const input = document.createElement('textarea');
        input.value = text.values[locale] ?? ''; input.setAttribute('aria-label', text.key + ' · ' + locale);
        if (stale && locale !== s.dialogueLocale) { input.title = message('gridStale'); input.className = 'stale'; }
        row.insertCell().append(input);
      }
    }
  }
  dialog.oninput = cancel;
  el('gridTitle').onclick = guard(() => { locales.value = ''; dialog.showModal(); load(); });
  el('gridLoad').onclick = guard(load);
  el('gridReview').onclick = guard(() => {
    const s = draft.project.semantics;
    browser.localStorage.setItem(storage(), JSON.stringify({ glossary: glossary.value,
      review: s.texts.map(text => [text.id, text.values[s.dialogueLocale]]) }));
    for (const field of table.querySelectorAll('.stale')) { field.className = ''; field.title = ''; }
  });
  el('gridExport').onclick = guard(() => {
    const url = browser.URL.createObjectURL(new browser.Blob([translationCsv(matrix())], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'translations.csv'; anchor.click();
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), 1000);
  });
  const file = el('gridFile');
  el('gridImport').onclick = () => file.click();
  file.onchange = guard(async () => {
    const selected = file.files[0]; file.value = '';
    if (!selected) return;
    if (selected.size > 16 * 1024 * 1024) invalid();
    const token = revision, [header, ...rows] = csvRows(await selected.text());
    if (token !== revision || JSON.stringify(header) !== JSON.stringify(['id', 'key', ...columns])) invalid();
    const targets = new Map([...table.rows].slice(1).map(row => [row.dataset.id, row])), edits = [];
    for (const [id, key, ...values] of rows) {
      const row = targets.get(id);
      if (!row || row.cells[0].textContent !== key || values.length !== columns.length) invalid();
      targets.delete(id);
      [...row.querySelectorAll('textarea')].forEach((input, i) => edits.push([input, values[i]]));
    }
    cancel(); for (const [input, value] of edits) input.value = value;
  });
  el('gridPreview').onclick = guard(() => {
    cancel(); const next = structuredClone(draft.project), s = next.semantics;
    const find = el('gridFind').value, replace = el('gridReplace').value;
    const changes = [], affected = new Set(), rows = new Map(s.texts.map(text => [text.id, text]));
    for (const [id, , ...values] of matrix().slice(1)) {
      const text = rows.get(id);
      values.forEach((value, i) => {
        const locale = columns[i], old = text.values[locale] ?? '';
        const updated = find ? value.split(find).join(replace) : value;
        if (old !== updated) {
          affected.add(id); changes.push(text.key + ' · ' + locale + ' · ' + old + ' → ' + updated);
          text.values[locale] = updated;
        }
      });
    }
    const { diagnostics: issues, texts } = projectTextReport(next, columns);
    const terms = glossary.value.split('\n').map(line => line.split('=').map(term => term.trim())).filter(pair => pair[0] && pair[1]);
    for (const text of s.texts) for (const [original, translation] of terms) {
      if (text.values[s.dialogueLocale]?.includes(original)) for (const locale of columns) {
        if (locale !== s.dialogueLocale && !text.values[locale]?.includes(translation)) changes.push(text.key + ' · ' + locale + ' · ' + original + ' → ' + translation + ' ?');
      }
    }
    report.textContent = [...changes, ...issues.map(issue => issue.code + ' · ' + issue.entityId + ' · ' + issue.property)].join('\n');
    if (issues.some(issue => issue.code !== 'PROJECT_MISSING_TRANSLATION')) return;
    for (const row of texts) if (affected.has(row.textRef)) {
      for (const use of row.usages) delete next.presentation.workspaces[use.dialogueRef];
    }
    candidate = next; apply.disabled = false;
  });
  apply.onclick = guard(async () => {
    const staged = projectUI.stageBusinessEdit(candidate, draft.stamp); cancel();
    if (await projectUI.applyBusinessDraft(staged.stamp)) load(); else report.textContent = message('storyStaged');
  });
}
