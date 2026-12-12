/** @fileoverview Admit business scenarios into the shared interpreter without mutating authoring data. */
import type { NpcProject } from '../project/ProjectTypes.js';
import { loadNpcProject, projectDialogueIR, serializeNpcProject } from '../project/NpcProject.js';
import { decodeSimulationScenario } from './ScenarioInput.js';
import { DialogueSimulator } from './DialogueSimulator.js';
import { SimulationError } from './SimulationTypes.js';

/**
 * Snapshot a business project and project only the dialogues used by one bounded fixture.
 * @param project Business document; the returned interpreter never retains this live object.
 * @param scenario Project-local scenario ID or a data-only SimulationScenario envelope.
 * @returns An isolated interpreter with checked NPC ownership and available authoring origins.
 * @throws {SimulationError} If project, scenario, required dialogue or ownership cannot be admitted.
 * @example createProjectSimulator(project, 'merchant-regression').run()
 */
export function createProjectSimulator(project: NpcProject, scenario: unknown): DialogueSimulator {
  const loaded = loadNpcProject(serializeNpcProject(project));
  if (!loaded.project || loaded.diagnostics.length) throw new SimulationError('SIMULATION_INVALID_PROJECT', JSON.stringify(loaded.diagnostics));
  const snapshot = loaded.project;
  const candidate = typeof scenario === 'string' ? snapshot.semantics.scenarios.find(s => s.id === scenario) : scenario;
  if (candidate === undefined) throw new SimulationError('SIMULATION_UNKNOWN_SCENARIO', String(scenario));
  const fixture = decodeSimulationScenario(candidate);
  const required = new Set([fixture.dialogueRef, ...fixture.steps.filter(s => s.kind === 'enter' || s.kind === 'enter-at').map(s => s.dialogueRef)]);
  const dialogues: Record<string, unknown> = {}, origins: Record<string, Record<string, string>> = {}, owners: Record<string, string> = {};
  for (const id of required) {
    const projection = projectDialogueIR(snapshot, id);
    if (!projection.ir || projection.diagnostics.length) throw new SimulationError('SIMULATION_INVALID_PROJECT_DIALOGUE', id + ':' + JSON.stringify(projection.diagnostics));
    dialogues[id] = projection.ir;
    owners[id] = snapshot.semantics.dialogues.find(d => d.id === id)!.npcRef;
    origins[id] = Object.fromEntries(projection.ir.nodes.flatMap(node => Object.hasOwn(snapshot.presentation.bindings, node.id)
      ? [[node.id, snapshot.presentation.bindings[node.id]]] : []));
  }
  return new DialogueSimulator(dialogues, fixture, origins, owners);
}
