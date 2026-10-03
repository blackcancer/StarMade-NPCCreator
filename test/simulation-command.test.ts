import assert from 'node:assert/strict';
import { projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import type { NpcProject, ProjectScenario } from '../src/project/ProjectTypes.js';
import { createProjectSimulator } from '../src/simulation/ProjectSimulation.js';
import { runSimulationCli, SIMULATION_CLI_USAGE } from '../src/cli/SimulationCommand.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import type { DialogueCliIO } from '../src/cli/DialogueCommand.js';
import { simulationFixture, simulationActionIr } from './simulation-fixtures.js';

function project(): NpcProject {
  let next = 0;
  const base = projectFromDialogue(simulationActionIr({ kind: 'adjust-credits', amount: -25 }), {
    engine: 'qualified-fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'business-' + ++next);
  const dialogue = base.semantics.dialogues[0], node = base.semantics.nodes[0], scenario = simulationFixture();
  const fixture = { ...scenario, dialogueRef: dialogue.id, actors: Object.fromEntries(Object.entries(scenario.actors).map(([id, actor]) => [id, { ...actor, npcDefinitionId: dialogue.npcRef }])),
    ports: { ...scenario.ports, npcs: scenario.ports.npcs.map(npc => ({ ...npc, definitionId: dialogue.npcRef })) },
    steps: [{ kind: 'enter', actor: 'alice', dialogueRef: dialogue.id, invocationId: 'a' }, { kind: 'play', actor: 'alice' }],
    expected: [{ kind: 'credits', actor: 'alice', value: 75 }, { kind: 'result', actor: 'alice', nodeId: node.id, code: 0 }] };
  return { ...base, semantics: { ...base.semantics, scenarios: [fixture as unknown as ProjectScenario] },
    presentation: { ...base.presentation, bindings: { [node.id]: 'actual-origin-block' } } };
}
function io(source: string): { io: DialogueCliIO; out: string[]; errors: string[]; writes: [string, string][]; reads: [string, number | undefined][] } {
  const out: string[] = [], errors: string[] = [], writes: [string, string][] = [], reads: [string, number | undefined][] = [];
  return { out, errors, writes, reads, io: {
    readSource: async (path, maximum) => { reads.push([path, maximum]); return source; },
    writeArtifact: async (path, value) => { writes.push([path, value]); },
    stdout: async value => { out.push(value); }, stderr: async value => { errors.push(value); },
  } };
}

describe('Project simulation and headless command boundary', () => {
  it('executes the selected admitted business fixture with source origins and no authoring mutation', async () => {
    const document = project(), before = serializeNpcProject(document), host = io(before);
    assert.equal(await runDialogueCli(['scenario-test', '-', '--scenario', 'deterministic-example'], host.io), 0);
    assert.equal(host.errors.length, 0); assert.equal(host.reads[0][1], 32 * 1024 * 1024);
    const report = JSON.parse(host.out[0]);
    assert.equal(report.verdict, 'passed'); assert.equal(report.nativeQualified, false);
    assert.equal(report.inspection.trace[1].blockId, 'actual-origin-block'); assert.equal(serializeNpcProject(document), before);
    const exported = io(before);
    assert.equal(await runSimulationCli(['scenario-test', 'project.json', '--out', 'new-report.json', '--scenario', 'deterministic-example'], exported.io), 0);
    assert.equal(exported.writes[0][0], 'new-report.json'); assert.equal(exported.out.length, 0);
  });
  it('rejects ambiguous flags without reading and returns usage errors', async () => {
    for (const args of [[], ['other', 'p'], ['scenario-test'], ['scenario-test', '--input'], ['scenario-test', 'p'],
      ['scenario-test', 'p', '--scenario'], ['scenario-test', 'p', '--scenario', 'id', '--scenario', 'id'],
      ['scenario-test', 'p', '--out', '-'], ['scenario-test', 'p', '--out', '--bad'], ['scenario-test', 'p', '--what', 'id'],
      ['scenario-test', 'p', '--out', 'a', '--out', 'b']]) {
      const host = io('must not read'); assert.equal(await runSimulationCli(args, host.io), 2);
      assert.deepEqual(host.errors, [SIMULATION_CLI_USAGE]); assert.deepEqual(host.reads, []);
    }
  });
  it('distinguishes input/scenario/expectation failures from host I/O failures', async () => {
    const args = ['scenario-test', 'p', '--scenario', 'deterministic-example'];
    const invalid = io('{}'); assert.equal(await runSimulationCli(args, invalid.io), 1); assert.match(invalid.errors[0], /diagnostics/);
    const missing = io(serializeNpcProject(project())); assert.equal(await runSimulationCli(['scenario-test', 'p', '--scenario', 'missing'], missing.io), 1);
    assert.match(missing.errors[0], /SIMULATION_UNKNOWN_SCENARIO/);
    const changed = project(); (changed.semantics.scenarios[0].expected[0] as { value: number }).value = 74;
    const failing = io(serializeNpcProject(changed)); assert.equal(await runSimulationCli(args, failing.io), 1);
    assert.equal(JSON.parse(failing.out[0]).verdict, 'failed');
    const host = io(serializeNpcProject(project())); host.io.writeArtifact = async () => { throw new Error('Existing output preserved'); };
    assert.equal(await runSimulationCli([...args, '--out', 'exists'], host.io), 2); assert.match(host.errors[0], /SIMULATION_CLI_IO_ERROR/);
    host.io.readSource = async () => { throw 'Unavailable input'; };
    assert.equal(await runSimulationCli(args, host.io), 2); assert.match(host.errors[1], /Simulation operation failed/);
  });
  it('refuses cross-definition actors and unavailable inventory assertions instead of a false PASS', () => {
    const document = project(), fixture = structuredClone(document.semantics.scenarios[0]);
    (fixture.actors.alice as unknown as { npcDefinitionId: string }).npcDefinitionId = 'wrong-definition';
    (fixture.actors.bob as unknown as { npcDefinitionId: string }).npcDefinitionId = 'wrong-definition';
    (fixture.ports.npcs as unknown as { definitionId: string }[])[0].definitionId = 'wrong-definition';
    assert.throws(() => createProjectSimulator(document, fixture).run(), /DIALOGUE_ACTOR_OWNER/);
    assert.throws(() => createProjectSimulator(document, 'missing'), /UNKNOWN_SCENARIO/);
    const brokenProject = structuredClone(document); brokenProject.semantics.scenarios[0].dialogueRef = 'missing-dialogue';
    assert.throws(() => createProjectSimulator(brokenProject, fixture), /SIMULATION_INVALID_PROJECT/);
    const source = simulationFixture(); source.ports.players = [];
    const unavailable = { ...source, expected: [{ kind: 'inventory', actor: 'alice', typeId: 5, value: 0 }] };
    const simulator = createProjectSimulator(document, { ...unavailable, dialogueRef: document.semantics.dialogues[0].id });
    assert.equal(simulator.report().verdict, 'failed'); assert.deepEqual(simulator.assertions()[0].actual, { unavailable: true });
  });
});
