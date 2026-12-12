/** Source-mapped Test panel over the same bounded interpreter used by the headless CLI. */
import { installLab } from './simulationLab.js';
import { createProjectSimulator } from '../../src/simulation/ProjectSimulation.ts';
import { projectReadView } from './projectReadView.js';
import { createIsolatedSimulationScenario } from '../../src/simulation/SimulationDefaults.ts';
import { decodeSimulationScenario, SIMULATION_LIMITS } from '../../src/simulation/ScenarioInput.ts';
import { projectSemanticSnapshot, serializeNpcProject } from '../../src/project/NpcProject.ts';
import { simulationMessage as message } from './simulationMessages.js';

export function createSimulationUI({ projectUI, authoring, document, catalog, browser = document.defaultView }) {
  const element = id => document.getElementById(id), controller = projectUI.controller;
  let simulator = null, fixture = null, projectStamp = null, loadedDraft = '', dirty = false, invocation = 0;
  let initialProject = null, savedStamp = '';
  const create = (tag, text, attributes = {}) => {
    const node = document.createElement(tag); if (text !== null) node.textContent = text;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  };
  const status = text => { element('simulationStatus').textContent = text; };
  const project = () => {
    const value = projectReadView(controller);
    if (!value || !controller.dialogueId()) throw new Error('SIMULATION_PROJECT_REQUIRED');
    if (projectUI.simulationInputState().jsonDirty || projectUI.simulationInputState().legacy) throw new Error('SIMULATION_UNAPPLIED_PROJECT');
    return value;
  };
  const stamp = () => {
    const current = project();
    return JSON.stringify([controller.dialogueId(), projectSemanticSnapshot(current)]);
  };
  const current = () => {
    if (!simulator) throw new Error('SIMULATION_SESSION_REQUIRED');
    if (stamp() !== projectStamp || element('simulationFixture').value !== loadedDraft) throw new Error('SIMULATION_STALE_SESSION');
    return simulator;
  };
  const download = (contents, filename) => {
    const url = browser.URL.createObjectURL(new browser.Blob([contents], { type: 'application/json' }));
    try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); }
    finally { browser.URL.revokeObjectURL(url); }
  };
  const rawFixture = () => {
    const raw = element('simulationFixture').value;
    if (new TextEncoder().encode(raw).length > SIMULATION_LIMITS.bytes) throw new Error('SIMULATION_BYTE_LIMIT');
    return decodeSimulationScenario(JSON.parse(raw));
  };
  const protect = () => {
    if (!dirty) return true;
    if (!browser.confirm(message('replaceFixture'))) return false;
    download(element('simulationFixture').value, 'unapplied-simulation-fixture.json'); return true;
  };
  const replace = value => {
    if (!protect()) return false;
    element('simulationFixture').value = JSON.stringify(value, null, 2); dirty = false; return true;
  };
  const actor = () => element('simulationActor').value;
  const command = step => { current().execute(step); render(); };
  const run = action => async (...args) => {
    try { return await action(...args); }
    catch (error) {
      refresh();
      status(message(error.message === 'SIMULATION_STALE_SESSION' || error.message === 'SIMULATION_UNAPPLIED_PROJECT' ? 'stale'
        : error.message === 'SIMULATION_SESSION_REQUIRED' ? 'noSession' : error.message === 'SIMULATION_PROJECT_REQUIRED' ? 'noProject' : 'failure') + ': ' + error.message);
      return false;
    }
  };
  const link = (trace, text) => {
    const button = create('button', text, { type: 'button' });
    button.addEventListener('click', run(async () => { current(); return authoring.selectEntity(trace.nodeId, true); }));
    return button;
  };
  const render = () => {
    const report = simulator.report(), inspection = report.inspection, selected = inspection.conversations[actor()];
    status(message(report.verdict));
    lab.draw(initialProject.semantics, fixture, inspection, selected);
    element('simulationState').textContent = JSON.stringify({ epochMs: inspection.epochMs, monotonicMs: inspection.monotonicMs,
      ports: inspection.ports, conversations: inspection.conversations, pending: inspection.pending, waits: inspection.waits }, null, 2);
    const choices = element('simulationChoices'); choices.replaceChildren();
    if (selected?.status === 'choice') {
      const node = initialProject.semantics.nodes.find(n => n.id === selected.nodeId);
      for (const [index, id] of node.choiceRefs.entries()) {
        const choice = initialProject.semantics.choices.find(c => c.id === id);
        if (!choice.enabled) continue;
        const text = initialProject.semantics.texts.find(t => t.id === choice.textRef).values[initialProject.semantics.dialogueLocale];
        const button = create('button', text, { type: 'button', 'data-simulation-choice': String(index) });
        // The IR excludes disabled choices, so the executable index is the order of rendered buttons, not the original row index.
        const executableIndex = choices.children.length;
        button.addEventListener('click', run(() => command({ kind: 'choose', actor: actor(), index: executableIndex })));
        choices.append(button);
      }
    }
    const rows = element('simulationTrace'), fragment = document.createDocumentFragment();
    for (const trace of inspection.trace) {
      const row = create('li', null, { 'data-simulation-sequence': trace.sequence });
      const text = trace.sequence + ' · ' + (trace.actor ?? '—') + ' · ' + trace.kind + ' · ' + JSON.stringify(trace.result);
      if (trace.nodeId !== null) row.append(link(trace, text)); else row.append(create('span', text));
      if (trace.deltas.length) row.append(create('pre', JSON.stringify(trace.deltas, null, 2)));
      if (trace.actor === actor() && ['action', 'custom-stub', 'read', 'display', 'condition', 'error'].includes(trace.kind)) {
        const replay = create('button', message('recorded') + ' ↻', { type: 'button', 'data-simulation-replay': trace.nodeId });
        replay.addEventListener('click', run(() => command({ kind: 'replay', actor: actor(), nodeId: trace.nodeId }))); row.append(replay);
      }
      fragment.append(row);
    }
    const top = rows.scrollTop; rows.replaceChildren(fragment); rows.scrollTop = top;
    element('simulationAssertions').textContent = JSON.stringify(report.assertions, null, 2);
    refresh();
  };
  const load = run(() => {
    const value = rawFixture(), next = createProjectSimulator(project(), value);
    initialProject = structuredClone(project());
    fixture = value; simulator = next; projectStamp = stamp(); loadedDraft = element('simulationFixture').value; dirty = false; invocation = 0;
    const select = element('simulationActor'); select.replaceChildren();
    for (const name of Object.keys(value.actors)) select.append(create('option', name, { value: name }));
    render(); return true;
  });
  const newScenario = run(async () => {
    const value = project(), dialogue = value.semantics.dialogues.find(d => d.id === controller.dialogueId());
    const candidate = createIsolatedSimulationScenario('scenario-' + browser.crypto.randomUUID(), dialogue.id, dialogue.npcRef, message('scenario'));
    if (!replace(candidate)) return false;
    return load();
  });
  const permit = valid => {
    // Scan the complete live Test panel, not the unrelated Blockly/code DOM.
    // Do not retain a node list: replacements and new trace/choice controls
    // must be disabled by the same current authority guard immediately.
    for (const button of element('workspacetest').querySelectorAll('[data-simulation-execute], #simulationTrace button, #simulationChoices button'))
      if (button.disabled !== !valid) button.disabled = !valid;
    const report = element('simulationReport'), stale = String(simulator !== null && !valid);
    if (report.getAttribute('data-stale') !== stale) report.setAttribute('data-stale', stale);
    if (simulator && !valid) status(message('stale'));
  };
  const refresh = () => {
    const value = projectReadView(controller);
    const rows = value?.semantics.scenarios ?? [], nextStamp = JSON.stringify(rows.map(s => [s.id, s.name]));
    if (nextStamp !== savedStamp) {
      const select = element('simulationSaved'), before = select.value; select.replaceChildren(create('option', message('none'), { value: '' }));
      for (const scenario of rows) select.append(create('option', scenario.name, { value: scenario.id }));
      select.value = rows.some(row => row.id === before) ? before : ''; savedStamp = nextStamp;
    }
    let valid = false;
    try { valid = simulator !== null && stamp() === projectStamp && element('simulationFixture').value === loadedDraft; } catch { /* Dirty JSON/legacy views cannot attest a simulation snapshot. */ }
    permit(valid);
  };
  const record = run(() => {
    const value = current().record(); element('simulationFixture').value = JSON.stringify(value, null, 2);
    loadedDraft = element('simulationFixture').value; dirty = true; refresh(); return value;
  });
  const saveScenario = run(async () => {
    const value = rawFixture(), origin = stamp(); createProjectSimulator(project(), value);
    const saved = await projectUI.saveScenario(value, origin);
    if (saved) { dirty = false; status(message('scenarioSaved')); }
    refresh(); return saved;
  });
  for (const node of document.querySelectorAll('[data-simulation-message]')) node.textContent = message(node.dataset.simulationMessage);
  for (const port of ['player', 'npc', 'inventory', 'notification', 'credits', 'persistence', 'activation', 'save'])
    element('simulationFaultPort').append(create('option', message(port), { value: port }));
  for (const [value, key] of [['unavailable', 'unavailable'], ['refuse', 'refuse'], ['throw-after-write', 'afterWrite']])
    element('simulationFaultMode').append(create('option', message(key), { value }));
  element('simulationNew').addEventListener('click', newScenario);
  element('simulationLoad').addEventListener('click', load);
  element('simulationFixture').addEventListener('input', () => { dirty = true; refresh(); });
  element('simulationSaved').addEventListener('change', run(() => {
    const row = projectReadView(controller).semantics.scenarios.find(s => s.id === element('simulationSaved').value);
    if (row && replace(row)) refresh();
  }));
  element('simulationActor').addEventListener('change', run(() => { current(); render(); }));
  element('simulationStart').addEventListener('click', run(() => {
    const value = current().record();
    const used = new Set(value.steps.filter(step => step.kind === 'enter' || step.kind === 'enter-at').map(step => step.invocationId));
    while (used.has('ui-invocation-' + (invocation + 1))) invocation++;
    command({ kind: 'enter', actor: actor(), dialogueRef: value.dialogueRef, invocationId: 'ui-invocation-' + ++invocation });
  }));
  element('simulationStep').addEventListener('click', run(() => command({ kind: 'step', actor: actor() })));
  element('simulationPlay').addEventListener('click', run(() => command({ kind: 'play', actor: actor() })));
  for (const [id, kind] of [['simulationPollWait', 'poll-wait'], ['simulationCancelWait', 'cancel-wait'],
    ['simulationNotifyClose', 'notify-close'], ['simulationDetach', 'detach']])
    element(id).addEventListener('click', run(() => command({ kind, actor: actor() })));
  const observedPosition = () => {
    const position = {};
    for (const axis of ['X', 'Y', 'Z']) {
      const raw = element('simulationObserved' + axis).value;
      if (!/^-?(0|[1-9][0-9]*)$/.test(raw)) throw new Error('SIMULATION_INVALID_OBSERVED_POSITION');
      position[axis.toLowerCase()] = Number(raw);
    }
    return position;
  };
  element('simulationObservePosition').addEventListener('click', run(() => command({ kind: 'observe-position', actor: actor(),
    structureId: element('simulationObservedStructure').value, position: observedPosition() })));
  element('simulationObserveDetachedNpc').addEventListener('click', run(() => command({ kind: 'observe-position', actor: actor(),
    structureId: null, position: null })));
  element('simulationObserveBlock').addEventListener('click', run(() => command({ kind: 'observe-block', actor: actor(),
    ...observedPosition(), active: element('simulationObservedActive').checked })));
  element('simulationRun').addEventListener('click', run(() => {
    current();
    // Record updates the admitted draft's steps, not the interpreter's immutable initial snapshot.
    simulator = createProjectSimulator(initialProject, rawFixture());
    simulator.run();
    invocation = 0;
    render();
  }));
  element('simulationRestart').addEventListener('click', run(() => { current().restart(); invocation = 0; render(); }));
  element('simulationAdvance').addEventListener('click', run(() => {
    const raw = element('simulationMilliseconds').value;
    if (!/^(0|[1-9][0-9]*)$/.test(raw)) throw new Error('SIMULATION_INVALID_CLOCK_ADVANCE');
    command({ kind: 'advance', milliseconds: Number(raw) });
  }));
  for (const [id, enabled] of [['simulationInject', true], ['simulationClearFault', false]]) element(id).addEventListener('click', run(() =>
    command({ kind: 'inject', actor: actor(), port: element('simulationFaultPort').value, mode: element('simulationFaultMode').value, enabled })));
  element('simulationRecord').addEventListener('click', record);
  element('simulationSave').addEventListener('click', saveScenario);
  element('simulationExport').addEventListener('click', run(() => { const value = rawFixture(); download(JSON.stringify(value, null, 2), value.id + '.simulation.json'); }));
  element('simulationExportReport').addEventListener('click', run(() => {
    if (!simulator) throw new Error('SIMULATION_SESSION_REQUIRED');
    let stale = true; try { stale = stamp() !== projectStamp || element('simulationFixture').value !== loadedDraft; } catch { /* Preserve and explicitly mark an old report. */ }
    download(JSON.stringify({ version: 1, stale, project: serializeNpcProject(initialProject), scenario: simulator.record(), report: simulator.report() }, null, 2),
      fixture.id + (stale ? '.stale' : '') + '.simulation-report.json');
  }));
  const lab = installLab({ element, run, actor, current, rawFixture, authoring, download, catalog,
    restore(next) { simulator = next; render(); },
    apply(value) { if (replace(value)) { dirty = true; refresh(); } },
    snapshot: () => initialProject, render });
  refresh();
  return { refresh, stageScene(transform) {
    current();
    if (!replace(transform(rawFixture(), actor()))) return false;
    dirty = true; refresh(); return true;
  }, invalidate: () => permit(false), newScenario, load, record, saveScenario, report: () => simulator?.report() ?? null };
}
