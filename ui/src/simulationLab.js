import { createProjectSimulator } from '../../src/simulation/ProjectSimulation.ts';
import { decodeSimulationScenario } from '../../src/simulation/ScenarioInput.ts';
import { simulationMessage as message } from './simulationMessages.js';

export const speech = (s, node) => s.texts.find(t => t.id === node.textRef)?.values[s.dialogueLocale] ?? node.id;
// Count only outcomes and replies actually taken. Offering a choice is not taking it.
export function paths(s, dialogue, trace) {
  const active = new Set(s.choices.filter(c => c.enabled).map(c => c.id));
  const seen = new Set();
  for (const t of trace) {
    if (t.kind === 'choice' && 'index' in t.result) seen.add(t.nodeId + ' ? ' + t.result.index);
    if (['action','custom-stub','read','display','condition','wait'].includes(t.kind) && typeof t.result?.code === 'number' && t.result.event !== 'registered')
      seen.add(t.nodeId + ' → ' + t.result.code);
  }
  const edges = [];
  for (const node of s.nodes) if (node.enabled && node.dialogueRef === dialogue) {
    node.choiceRefs.filter(id => active.has(id)).forEach((_, i) => edges.push(node.id + ' ? ' + i));
    for (const edge of node.reactions) edges.push(node.id + ' → ' + edge.code);
  }
  return { visited: edges.filter(e => seen.has(e)), missing: edges.filter(e => !seen.has(e)) };
}

function player(ports, identity) {
  return ports.players.find(p => p.worldId === identity?.worldId && p.playerId === identity.playerId);
}

export function installLab({ element, run, actor, current, rawFixture, authoring, download, catalog, restore, apply, snapshot, render }) {
  const el = key => element('lab' + key), profiles = new Map(), stops = new Set();
  let last;
  const bind = (key, action) => el(key).onclick = run(() => action(current(), rawFixture(), actor()));
  const selection = scenario => {
    const id = authoring.selection().entityId;
    if (!snapshot().semantics.nodes.some(node => node.enabled && node.id === id && node.dialogueRef === scenario.dialogueRef))
      throw new Error('SIMULATION_SELECT_NODE');
    return id;
  };
  bind('at', (_, scenario, actor) => {
    const next = createProjectSimulator(snapshot(), scenario);
    next.execute({ kind: 'enter-at', actor, dialogueRef: scenario.dialogueRef, invocationId: 'selection', nodeId: selection(scenario) });
    restore(next);
  });
  bind('stop', (_, scenario) => {
    const id = selection(scenario);
    if (!stops.delete(id)) stops.add(id);
    render();
  });
  bind('resume', (sim, _, actor) => {
    try { sim.continueUntil(actor, stops); } finally { render(); }
  });
  bind('back', sim => {
    const scenario = sim.record(), next = createProjectSimulator(snapshot(), scenario);
    for (const step of scenario.steps.slice(0, -1)) next.execute(step);
    restore(next);
  });
  const name = () => {
    const key = el('Name').value.trim();
    if (!key) throw new Error('SIMULATION_PROFILE_NAME');
    return key;
  };
  bind('capture', (sim, scenario, actor) => {
    const key = name(), profile = player(sim.inspect().ports, scenario.actors[actor]);
    if (!profile) throw new Error('SIMULATION_PLAYER_UNAVAILABLE');
    profiles.set(key, profile);
    el('Profiles').replaceChildren(...Array.from(profiles.keys(), key => {
      const option = el('Name').ownerDocument.createElement('option'); option.value = key; return option;
    }));
  });
  bind('applyProfile', (_, scenario, actor) => {
    const target = player(scenario.ports, scenario.actors[actor]), profile = profiles.get(name());
    if (!target || !profile) throw new Error('SIMULATION_PROFILE_UNAVAILABLE');
    const { worldId, playerId, runtimePlayerId } = target;
    delete target.storage;
    Object.assign(target, profile, { worldId, playerId, runtimePlayerId });
    apply(decodeSimulationScenario(scenario));
  });
  bind('volumes', (_, scenario, actor) => {
    const target = player(scenario.ports, scenario.actors[actor]);
    if (!target || !el('Capacity').checkValidity()) throw new Error('SIMULATION_CAPACITY');
    const ids = new Set([...Object.keys(target.inventory), ...scenario.ports.catalog.blockIds.map(String)]);
    if (!ids.size) throw new Error('SIMULATION_BLOCK_IDS_REQUIRED');
    target.storage = { capacity: el('Capacity').valueAsNumber, volumes: Object.fromEntries([...ids].map(id => [id, catalog.volume({ [id]: 1 })])) };
    apply(decodeSimulationScenario(scenario));
  });
  bind('batch', (sim, draft, actor) => {
    const base = sim.record();
    if (!base.steps.length) base.steps = draft.steps.length ? draft.steps :
      [{ kind: 'enter', actor, invocationId: 'batch', dialogueRef: base.dialogueRef }, { kind: 'play', actor }];
    const cases = ['nominal','boundary','faultCase'].map(key => {
      const scenario = structuredClone(base);
      for (const p of scenario.ports.players) {
        if (key === 'boundary') p.credits = 0;
        if (key === 'faultCase') p.available = false;
      }
      try {
        const report = createProjectSimulator(snapshot(), scenario).run();
        return { key, scenario, report, paths: paths(snapshot().semantics, scenario.dialogueRef, report.inspection.trace) };
      } catch (error) { return { key, scenario, error: error.message }; }
    });
    el('Batch').textContent = cases.map(row => message(row.key) + ' · ' + (row.error ?? message(row.report.verdict))).join('\n');
    download(JSON.stringify({ version: 1, cases }), base.id + '.batch.json');
  });
  return { draw(s, fixture, inspection, selected) {
    if (last !== snapshot()) {
      if (last?.project.id !== snapshot().project.id) stops.clear();
      last = snapshot(); el('Batch').textContent = '';
    }
    const p = player(inspection.ports, fixture.actors[actor()]);
    el('Stops').textContent = [...stops].join(', ');
    const node = s.nodes.find(n => n.id === selected?.nodeId);
    el('Speech').hidden = !node;
    if (node) {
      const npc = s.npcs.find(n => n.id === fixture.actors[actor()].npcDefinitionId);
      el('Speech').textContent = npc.name + '  ▸  ' + (selected.displayText ?? speech(s, node));
    }
    const watch = { node: selected?.nodeId, variables: selected?.variables, credits: p?.credits, inventory: p?.inventory,
      persistent: inspection.ports.persistent };
    if (p?.storage) watch.volume = Object.entries(p.inventory).reduce((sum, [id, count]) => sum + count * p.storage.volumes[id], 0) + ' / ' + p.storage.capacity + ' m³';
    const changes = inspection.trace.filter(t => t.actor === actor()).flatMap(t => t.deltas.map(d =>
      '#' + t.sequence + ' ' + d.resource + ' ' + d.key + '   ' + JSON.stringify(d.before) + ' → ' + JSON.stringify(d.after)));
    el('Watch').textContent = [JSON.stringify(watch, null, 2), ...changes].join('\n');
    const { visited, missing } = paths(s, fixture.dialogueRef, inspection.trace);
    el('Paths').textContent = [visited.length + ' / ' + (visited.length + missing.length),
      ...visited.map(edge => '✓ ' + edge), ...missing.map(edge => '○ ' + edge)].join('\n');
  } };
}
