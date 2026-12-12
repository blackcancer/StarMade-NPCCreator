import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { createIsolatedSimulationScenario } from '../src/simulation/SimulationDefaults.js';
import { createNpcProject, compileProjectDialogue } from '../src/project/NpcProject.js';
import { appendProjectService, attachProjectService } from '../src/project/ServiceCreation.js';
import { wizardProject, installWizards, dependencyReport } from '../ui/src/authoringWizards.js';

let sequence = 0;
const next = () => 'new-' + ++sequence;
const base = { name: 'Guide', projectId: 'test', moduleId: 'guide', text: 'Hello' };
function fixture() {
  const empty = createNpcProject('World', campaignProjectFixture().semantics.targets, next);
  return wizardProject(empty, 'wizardNpc', base, next);
}
describe('Role, quest and scenario assistants', () => {
  it('duplicates a scoped NPC including service links while keeping original identities and authorization', () => {
    const initial = fixture(), s = initial.semantics, npc = s.npcs[0], dialogue = s.dialogues[0];
    const project = appendProjectService(initial, { id: 'crew', name: 'Crew', version: '1.0.0', service: 'recruitment', bindings: {}, keyScope: 'none' }).project;
    const source = attachProjectService(project, { name: 'Recruit', moduleRef: 'crew', dialogueRef: dialogue.id,
      ownerNodeRef: dialogue.rootNodeRef, namespaceRef: dialogue.namespaceRef, parameters: {}, label: 'Hire', text: 'Crew',
      results: { 0: 'Hired', '-2': 'Full', '-3': 'Mismatch' }, confirmationLabel: '', enablePersistence: false }, next).project;
    const options = { ...base, npcRef: npc.id, moduleId: 'copy' };
    const result = wizardProject(source, 'wizardNpcCopy', options, next);
    const copy = result.semantics.npcs[1];
    assert.notEqual(copy.id, npc.id); assert.deepEqual(result.semantics.npcs[0], npc);
    assert.equal(result.semantics.moduleInstances[1].npcRef, copy.id);
    assert.match(compileProjectDialogue(result, copy.dialogueRefs[0]).lua, /Hired/);
    assert.equal(result.semantics.texts.length, source.semantics.texts.length * 2);
    const shared = wizardProject(source, 'wizardNpcCopy', { ...options, shareTexts: true }, next);
    assert.equal(shared.semantics.texts.length, source.semantics.texts.length);
    assert.throws(() => wizardProject(source, 'wizardNpcCopy', { ...options, moduleId: base.moduleId }, next), /SCOPE_REUSED/);
    const broken = structuredClone(source); broken.semantics.moduleInstances[0].namespaceRef = 'foreign';
    assert.throws(() => wizardProject(broken, 'wizardNpcCopy', options, next), /CREATION_REFERENCE/);
    assert.throws(() => wizardProject(source, 'wizardNpcCopy', { ...options, npcRef: 'absent' }, next), /CREATION_REFERENCE/);
    const opaque = structuredClone(source); opaque.semantics.nodes[0].kind = 'opaque';
    assert.throws(() => wizardProject(opaque, 'wizardNpcCopy', options, next), /OPAQUE/);
  });
  it('checks multi-dialogue scopes, variables, text references and failed compilation', () => {
    const project = fixture(), s = project.semantics, npc = s.npcs[0];
    const options = { ...base, moduleId: 'other', npcRef: npc.id };
    s.variables.push({ id: next(), name: 'Flag', scope: 'module', symbol: 'flag', initialValue: 1, dialogueRef: s.dialogues[0].id });
    const extra = next(), node = next();
    s.dialogues.push({ ...s.dialogues[0], id: extra, rootNodeRef: node, namespaceRef: null });
    s.nodes.push({ ...structuredClone(s.nodes[0]), id: node, dialogueRef: extra });
    npc.dialogueRefs.push(extra);
    const result = wizardProject(project, 'wizardNpcCopy', options, next);
    assert.equal(result.semantics.variables.length, 2);
    assert.equal(result.semantics.namespaces.at(-1).moduleId, 'other_1');
    s.nodes[0].entry = { action: { textRef: s.texts[0].id, kind: 'invalid' } };
    assert.throws(() => wizardProject(project, 'wizardNpcCopy', options, next));
  });
  it('copies quests with new stage, transition and reward IDs, retaining external actors', () => {
    const project = campaignProjectFixture(), original = project.semantics.quests[0];
    const options = { name: 'Copy', questRef: original.id, storageKey: 'second' };
    const copy = wizardProject(project, 'wizardQuestCopy', options, next).semantics.quests.at(-1);
    assert.notEqual(copy.id, original.id); assert.notEqual(copy.stageRefs[0], original.stageRefs[0]);
    assert.equal(copy.definition.transitions[1].objectiveRefs[0], copy.definition.objectives[0].id);
    assert.equal(copy.definition.transitions[2].rewardRef, copy.definition.rewards[0].id);
    assert.deepEqual(copy.definition.transitions[0].npcRefs, ['recruiter']);
    assert.match(dependencyReport(project, 'dialogue-trader'), /→ Deliver →/);
    original.profile = 'legacy-quest-key/v1';
    assert.throws(() => wizardProject(project, 'wizardQuestCopy', options, next), /CREATION_KIND/);
    assert.doesNotMatch(dependencyReport(project, 'dialogue-trader'), /→ Deliver →/);
  });
  it('validates reward and objective references and rebinds only portable scenario actors', () => {
    const project = fixture(), s = project.semantics, dialogue = s.dialogues[0];
    const options = { name: 'Delivery', namespaceRef: dialogue.namespaceRef, storageKey: 'items', npcRef: dialogue.npcRef,
      items: [{ typeId: 5, name: 'Hull', count: 2 }], reward: { credits: 25, typeId: 0, count: 0, reputationNpcRef: null, reputationDelta: 0 } };
    const result = wizardProject(project, 'wizardQuest', options, next);
    assert.equal(result.semantics.quests[0].definition.rewards[0].credits, 25);
    assert.throws(() => wizardProject(project, 'wizardQuest', { ...options, name: ' ' }, next), /OPTIONS/);
    assert.throws(() => wizardProject(project, 'wizardQuest', { ...options, reward: { ...options.reward, typeId: 5 } }, next), /REWARD/);
    const scenario = structuredClone(createIsolatedSimulationScenario('a', 'external', 'stranger', 'Scenario'));
    scenario.steps.push({ kind: 'enter', actor: 'alice', invocationId: 'a', dialogueRef: 'external' }, { kind: 'play', actor: 'alice' });
    scenario.expected.push({ kind: 'credits', actor: 'alice', value: 100 });
    const importScenario = () => wizardProject(project, 'wizardScenario', { name: 'Visit', scenario, dialogueRef: dialogue.id }, next);
    const imported = importScenario().semantics.scenarios[0];
    assert.equal(imported.actors.alice.npcDefinitionId, dialogue.npcRef);
    assert.equal(imported.steps[0].dialogueRef, dialogue.id); assert.equal(imported.ports.npcs[0].definitionId, dialogue.npcRef);
    scenario.steps.push({ kind: 'replay', actor: 'alice', nodeId: 'old' });
    assert.throws(importScenario, /REBIND/);
    scenario.steps.pop(); scenario.steps.push({ kind: "enter-at", actor: "alice", dialogueRef: "external", invocationId: "b", nodeId: "old" });
    assert.throws(importScenario, /REBIND/);
  });
  it('reviews appended identities, reads local personality notes, supports catalog recipes and refuses stale applies', async () => {
    const { window } = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'), { url: 'https://wizard.test/' });
    const el = id => window.document.getElementById('wizard' + id);
    const project = fixture(), s = project.semantics, dialogue = s.dialogues[0];
    s.scenarios.push(createIsolatedSimulationScenario('sample', dialogue.id, dialogue.npcRef, 'Scenario'));
    let stamp = 1, apply = false, candidate;
    const ui = { businessDraft: () => ({ project, stamp }), controller: { dialogueId: () => dialogue.id },
      stageBusinessEdit(value, previous) { if (previous !== stamp) throw new Error('STALE'); candidate = value; return { stamp }; },
      applyBusinessDraft: async () => apply };
    try {
      installWizards(window, ui, { recipe: () => [{ typeId: 5, count: 2, name: 'Hull' }] });
      await el('Panel').ontoggle(); el('-role').value = 'wizardCourier'; el('-role').onchange();
      assert.match(el('-text').value, /delivery/);
      await el('Rewards').onclick(); assert.match(el('Status').textContent, /OPTIONS/);
      el('-name').value = 'Welcome'; el('-projectId').value = 'test'; el('-moduleId').value = 'other';
      await el('Review').onclick(); assert.match(el('Report').textContent, /Welcome/);
      stamp++; await el('Apply').onclick(); assert.equal(el('Status').textContent, 'STALE');
      el('-kind').value = 'wizardQuest'; el('-kind').onchange(); el('-storage').value = 'collection'; el('-item').value = '488';
      await el('Review').onclick(); assert.match(el('Report').textContent, /488/);
      await el('Apply').onclick(); assert.match(el('Status').textContent, /staged/);
      el('-credits').value = '35'; await el('Rewards').onclick(); el('-credits').value = '10'; el('-presets').onchange();
      assert.equal(el('-credits').value, '35');
      el('-recipe').checked = true; await el('Review').onclick(); apply = true; await el('Apply').onclick();
      assert.equal(candidate.semantics.quests[0].definition.objectives[0].typeId, 5);
      el('-profile').value = 'Careful'; await el('-profile').oninput(); el('-profile').value = ''; await el('-npc').onchange();
      assert.equal(el('-profile').value, 'Careful');
      el('-kind').value = 'wizardScenario'; el('-kind').onchange(); el('-library').onchange(); await el('Review').onclick();
      assert.match(el('Report').textContent, /simulated-world/);
      await el('Map').onclick(); assert.match(el('Report').textContent, /npcRef/);
    } finally { window.close(); }
  });
});
