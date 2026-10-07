/** @fileoverview Bounded data-only decoding at the shared compiler boundary. */
import { validateDialogue, type DialogueIR, type DialogueIRNode, type DialogueDiagnostic } from './DialogueIR.js';
import type { DialogueAction } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { decodeDialogueCampaignBundle, type DialogueCampaignBundle } from './DialogueCampaigns.js';
import { decodeDialogueCondition, type DialogueCondition } from './DialogueConditions.js';
import { decodeDialogueWait, type DialogueWait } from './DialogueWaits.js';
import { decodeDialogueCustomEffect, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { decodeDialoguePersistence, dialoguePersistenceProperty, type DialoguePersistence } from '../db/DialoguePersistence.js';
import { isDialogueMenuKind, type DialogueMenuKind } from './DialogNode.js';
import { decodeDialogueDisplay, type DialogueDisplay } from './DialogueDisplays.js';
import { decodeDialogueRuntimeRead, decodeDialogueActionBindings, decodeDialogueModuleVariables,
  type DialogueRuntimeRead, type DialogueActionBinding, type DialogueModuleVariable } from './DialogueVariables.js';

/** Input limits, separate from the qualified native create-function local limit. */
export const DIALOGUE_INPUT_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, nodes: 5000, edgesPerNode: 5000, totalEdges: 20000,
  identifier: 512, name: 128, text: 65536 });

/** No unsupported or malformed content is returned as a partially decoded IR. */
export interface DialogueInputResult {
  readonly ir: DialogueIR | null;
  readonly diagnostics: readonly DialogueDiagnostic[];
}

/** A transport adapter can report invalid data without exposing source contents. */
export class DialogueInputError extends Error {
  constructor(readonly code: 'INPUT_BYTE_LIMIT' | 'INVALID_UTF8' | 'INVALID_INPUT_BUDGET') { super(code); }
}

/** A JSON record; no coercion or executable-source evaluation. */
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Decode parsed JSON into the typed compilation IR, not a business project.
 * Unknown fields block conversion instead of being silently dropped. The caller
 * owns JSON parsing and the byte limit; array/string limits are checked here.
 * @returns Complete validated IR or structured blocking shape/semantic errors.
 */
export function decodeDialogueInput(value: unknown): DialogueInputResult {
  const diagnostics: DialogueDiagnostic[] = [];
  const report = (code: string, nodeId: string | null, property: string) => {
    diagnostics.push({ severity: 'error', code, nodeId, property });
  };
  const fields = (data: Record<string, unknown>, names: readonly string[], nodeId: string | null, prefix: string) => {
    for (const key of Object.keys(data)) if (!names.includes(key)) report('UNSUPPORTED_PROPERTY', nodeId, prefix + key);
  };
  const string = (data: unknown, limit: number, nodeId: string | null, property: string): string | null => {
    if (typeof data !== 'string') { report('EXPECTED_STRING', nodeId, property); return null; }
    if (data.length > limit) { report('INPUT_STRING_LIMIT', nodeId, property); return null; }
    return data;
  };
  let totalEdges = 0;
  const array = (data: unknown, limit: number, nodeId: string | null, property: string): data is unknown[] => {
    if (!Array.isArray(data)) { report('EXPECTED_ARRAY', nodeId, property); return false; }
    if (data.length > limit) { report('INPUT_ARRAY_LIMIT', nodeId, property); return false; }
    if (property !== 'nodes') {
      totalEdges += data.length;
      if (totalEdges > DIALOGUE_INPUT_LIMITS.totalEdges) { report('INPUT_EDGE_LIMIT', nodeId, property); return false; }
    }
    return true;
  };
  if (!record(value)) { report('EXPECTED_OBJECT', null, ''); return { ir: null, diagnostics }; }
  fields(value, ['version', 'name', 'root', 'nodes', 'persistence', 'variables', 'campaigns'], null, '');
  let campaigns: DialogueCampaignBundle | undefined;
  if (value.campaigns !== undefined) {
    const decoded = decodeDialogueCampaignBundle(value.campaigns);
    for (const issue of decoded.diagnostics) report(issue.code, null, 'campaigns' + (issue.property ? '.' + issue.property : ''));
    if (decoded.bundle) campaigns = decoded.bundle;
  }
  let variables: DialogueModuleVariable[] | undefined;
  if (value.variables !== undefined) {
    const decoded = decodeDialogueModuleVariables(value.variables);
    for (const diagnostic of decoded.diagnostics) report(diagnostic.code, null, 'variables' + (diagnostic.property ? '.' + diagnostic.property : ''));
    if (decoded.variables) variables = decoded.variables;
  }
  let persistence: DialoguePersistence | undefined;
  if (value.persistence !== undefined) {
    const decoded = decodeDialoguePersistence(value.persistence);
    for (const diagnostic of decoded.diagnostics) report(diagnostic.code, null,
      dialoguePersistenceProperty(diagnostic.property));
    if (decoded.persistence !== null) persistence = decoded.persistence;
  }
  if (value.version !== 1) report('UNSUPPORTED_IR_VERSION', null, 'version');
  const validName = string(value.name, DIALOGUE_INPUT_LIMITS.name, null, 'name');
  const validRoot = string(value.root, DIALOGUE_INPUT_LIMITS.identifier, null, 'root');
  const nodes: DialogueIRNode[] = [];
  if (array(value.nodes, DIALOGUE_INPUT_LIMITS.nodes, null, 'nodes')) {
    for (const [index, candidate] of value.nodes.entries()) {
      if (!record(candidate)) { report('EXPECTED_OBJECT', null, `nodes.${index}`); continue; }
      const nodeId = typeof candidate.id === 'string' ? candidate.id : null;
      fields(candidate, ['id', 'kind', 'text', 'duration', 'choices', 'action', 'condition', 'wait', 'customEffect', 'display', 'runtimeRead', 'bindings', 'reactions', 'marking', 'menuKind', 'objectiveQuestId'], nodeId, '');
      const validId = string(candidate.id, DIALOGUE_INPUT_LIMITS.identifier, nodeId, 'id');
      if (candidate.kind !== 'text') report('UNSUPPORTED_NODE_KIND', nodeId, 'kind');
      const validText = string(candidate.text, DIALOGUE_INPUT_LIMITS.text, nodeId, 'text');
      const validDuration = typeof candidate.duration === 'number';
      if (!validDuration) report('EXPECTED_NUMBER', nodeId, 'duration');
      const choices: { label: string; target: string }[] = [];
      if (array(candidate.choices, DIALOGUE_INPUT_LIMITS.edgesPerNode, nodeId, 'choices')) {
        for (const [i, choice] of candidate.choices.entries()) {
          if (!record(choice)) { report('EXPECTED_OBJECT', nodeId, `choices.${i}`); continue; }
          fields(choice, ['label', 'target'], nodeId, `choices.${i}.`);
          const validLabel = string(choice.label, DIALOGUE_INPUT_LIMITS.text, nodeId, `choices.${i}.label`);
          const validTarget = string(choice.target, DIALOGUE_INPUT_LIMITS.identifier, nodeId, `choices.${i}.target`);
          if (validLabel !== null && validTarget !== null) choices.push({ label: validLabel, target: validTarget });
        }
      }
      const reactions: { code: number; target: string }[] = [];
      if (candidate.reactions !== undefined && array(candidate.reactions, DIALOGUE_INPUT_LIMITS.edgesPerNode, nodeId, 'reactions')) {
        for (const [i, reaction] of candidate.reactions.entries()) {
          if (!record(reaction)) { report('EXPECTED_OBJECT', nodeId, `reactions.${i}`); continue; }
          fields(reaction, ['code', 'target'], nodeId, `reactions.${i}.`);
          const validCode = typeof reaction.code === 'number' ? reaction.code : null;
          if (validCode === null) report('EXPECTED_NUMBER', nodeId, `reactions.${i}.code`);
          const validTarget = string(reaction.target, DIALOGUE_INPUT_LIMITS.identifier, nodeId, `reactions.${i}.target`);
          if (validCode !== null && validTarget !== null) reactions.push({ code: validCode, target: validTarget });
        }
      }
      let action: DialogueAction | undefined;
      if (candidate.action !== undefined) {
        const decoded = decodeDialogueAction(candidate.action, DIALOGUE_INPUT_LIMITS.identifier);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId,
          'action' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (decoded.action !== null) action = decoded.action;
      }
      let wait: DialogueWait | undefined;
      if (candidate.wait !== undefined) {
        const decoded = decodeDialogueWait(candidate.wait);
        for (const issue of decoded.diagnostics) report(issue.code, nodeId, 'wait' + (issue.property ? '.' + issue.property : ''));
        if (decoded.wait) wait = decoded.wait;
      }
      let marking: string | undefined;
      let objectiveQuestId: string | undefined;
      if (candidate.objectiveQuestId !== undefined) {
        const decoded = string(candidate.objectiveQuestId, DIALOGUE_INPUT_LIMITS.identifier, nodeId, 'objectiveQuestId');
        if (decoded !== null) objectiveQuestId = decoded;
      }
      let runtimeRead: DialogueRuntimeRead | undefined;
      if (candidate.runtimeRead !== undefined) {
        const decoded = decodeDialogueRuntimeRead(candidate.runtimeRead);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId, 'runtimeRead' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (decoded.read) runtimeRead = decoded.read;
      }
      let bindings: DialogueActionBinding[] | undefined;
      if (candidate.bindings !== undefined) {
        if (!action) report('ACTION_BINDINGS_REQUIRE_ACTION', nodeId, 'bindings');
        else {
          const decoded = decodeDialogueActionBindings(action, candidate.bindings);
          for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId, 'bindings' + (diagnostic.property ? '.' + diagnostic.property : ''));
          if (decoded.bindings) bindings = decoded.bindings;
        }
      }
      let display: DialogueDisplay | undefined;
      if (candidate.display !== undefined) {
        const decoded = decodeDialogueDisplay(candidate.display);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId, 'display' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (decoded.display) display = decoded.display;
      }
      let menuKind: DialogueMenuKind | undefined;
      if (candidate.menuKind !== undefined) {
        if (isDialogueMenuKind(candidate.menuKind)) menuKind = candidate.menuKind;
        else report('INVALID_MENU_PRESENTATION', nodeId, 'menuKind');
      }
      let customEffect: DialogueCustomEffect | undefined;
      if (candidate.customEffect !== undefined) {
        const decoded = decodeDialogueCustomEffect(candidate.customEffect);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId,
          'customEffect' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (decoded.effect !== null) customEffect = decoded.effect;
      }
      let condition: DialogueCondition | undefined;
      if (candidate.condition !== undefined) {
        const decoded = decodeDialogueCondition(candidate.condition);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, nodeId,
          'condition' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (decoded.condition !== null) condition = decoded.condition;
      }
      if (candidate.marking !== undefined) {
        const decodedMarking = string(candidate.marking, DIALOGUE_INPUT_LIMITS.identifier, nodeId, 'marking');
        if (decodedMarking !== null) marking = decodedMarking;
      }
      if (validId !== null && candidate.kind === 'text' && validText !== null && typeof candidate.duration === 'number') {
        nodes.push({ id: validId, kind: 'text', text: validText, duration: candidate.duration,
          choices, ...(candidate.reactions === undefined ? {} : { reactions }),
          ...(action === undefined ? {} : { action }), ...(condition === undefined ? {} : { condition }), ...(wait === undefined ? {} : { wait }),
          ...(customEffect === undefined ? {} : { customEffect }),
          ...(display === undefined ? {} : { display }),
          ...(runtimeRead === undefined ? {} : { runtimeRead }), ...(bindings === undefined ? {} : { bindings }),
          ...(menuKind === undefined ? {} : { menuKind }),
          ...(objectiveQuestId === undefined ? {} : { objectiveQuestId }),
          ...(marking === undefined ? {} : { marking }) });
      }
    }
  }
  // Returned strings were checked, not asserted as a typed document. Empty
  // strings remain available for semantic name/ID validation.
  if (validName === null || validRoot === null || diagnostics.length) return { ir: null, diagnostics };
  const ir: DialogueIR = { version: 1, name: validName, root: validRoot, nodes,
    ...(variables === undefined ? {} : { variables }),
    ...(campaigns === undefined ? {} : { campaigns }),
    ...(persistence === undefined ? {} : { persistence }) };
  const semantic = validateDialogue(ir);
  return { ir: semantic.length ? null : ir, diagnostics: semantic };
}
