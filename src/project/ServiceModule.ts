/** Declarative binding/revision foundation; project execution remains separately gated. */
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import type { ProjectJson, ProjectObject, ProjectModule, ProjectModuleInstance } from './ProjectTypes.js';
import { dialogueActionContract, type DialogueAction } from '../core/DialogueActions.js';
import { decodeDialogueAction } from '../core/DialogueActionInput.js';

export const SERVICE_MODULE_PROFILE = 'npc-service/action/v1' as const;
export type ServiceKind = 'recruitment' | 'merchant' | 'toll' | 'delivery' | 'reward-claim';
export interface ServiceModuleCreation {
  readonly id: string; readonly name: string; readonly version: string; readonly service: ServiceKind;
  readonly bindings: ProjectObject; readonly keyScope: 'none' | 'instance' | 'namespace';
}
export interface ServiceModuleDiff {
  readonly from: { readonly moduleRef: string; readonly version: string };
  readonly to: { readonly moduleRef: string; readonly version: string };
  readonly changes: readonly { readonly path: string; readonly before: ProjectJson; readonly after: ProjectJson }[];
}
const actions = Object.freeze({ recruitment: 'hire', merchant: 'stock-purchase', toll: 'paid-block-activation',
  delivery: 'campaign-transition', 'reward-claim': 'campaign-transition' } as const);
interface Definition {
  readonly version: 1; readonly service: ServiceKind; readonly bindings: ProjectObject;
  readonly keyScope: 'none' | 'instance' | 'namespace';
}
const closed = (value: unknown, fields: readonly string[]): value is Record<string, unknown> => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const object = (value: unknown): value is ProjectObject => value !== null && typeof value === 'object' && !Array.isArray(value);
const identity = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
const version = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9][0-9]{0,9})\.(0|[1-9][0-9]{0,9})\.(0|[1-9][0-9]{0,9})$/.test(value);
function fail(code: string, property = ''): never { throw new ProjectError(code, property); }

function admit(module: ProjectModule): { module: ProjectModule; definition: Definition; inputs: Record<string, string> } {
  assertProjectJson(module, 512 * 1024);
  if (!closed(module, ['id', 'name', 'version', 'profile', 'definition']) || !identity(module.id) || typeof module.name !== 'string'
      || module.name.length > 1024 || !version(module.version) || module.profile !== SERVICE_MODULE_PROFILE) fail('SERVICE_MODULE');
  const data = module.definition;
  if (!closed(data, ['version', 'service', 'bindings', 'keyScope']) || data.version !== 1 || typeof data.service !== 'string'
      || !Object.hasOwn(actions, data.service) || !object(data.bindings)) fail('SERVICE_DEFINITION');
  if (data.service === 'merchant' ? !['instance', 'namespace'].includes(data.keyScope as string) : data.keyScope !== 'none') fail('SERVICE_KEY_SCOPE');
  const definition = structuredClone(data) as unknown as Definition;
  const signature: Readonly<Record<string, string>> = dialogueActionContract(actions[definition.service]).signature;
  if (!closed(definition.bindings, Object.keys(signature))) fail('SERVICE_BINDINGS');
  const inputs: Record<string, string> = {};
  for (const [field, binding] of Object.entries(definition.bindings)) {
    if (object(binding)) {
      if (!closed(binding, ['parameter']) || typeof binding.parameter !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(binding.parameter)
          || ['constructor', 'prototype'].includes(binding.parameter)) fail('SERVICE_PARAMETER', field);
      if (Object.hasOwn(inputs, binding.parameter) && inputs[binding.parameter] !== signature[field]) fail('SERVICE_PARAMETER_TYPE', binding.parameter);
      inputs[binding.parameter] = signature[field];
    } else if (!['string', 'number', 'boolean'].includes(typeof binding)) fail('SERVICE_BINDING_LITERAL', field);
  }
  return { module: structuredClone(module), definition, inputs };
}

/** Construct a pinned, data-only action service. Literal legality is checked with actual inputs at binding. */
export function createServiceModule(options: ServiceModuleCreation): ProjectModule {
  assertProjectJson(options, 512 * 1024);
  if (!closed(options, ['id', 'name', 'version', 'service', 'bindings', 'keyScope'])) fail('SERVICE_CREATION');
  const module: ProjectModule = { id: options.id, name: options.name, version: options.version, profile: SERVICE_MODULE_PROFILE,
    definition: { version: 1, service: options.service, bindings: options.bindings, keyScope: options.keyScope } };
  return admit(module).module;
}

/** Read the closed input/result/effect contract without manufacturing instance values or invoking effects. */
export function describeServiceModule(source: ProjectModule): {
  readonly service: ServiceKind; readonly keyScope: Definition['keyScope']; readonly inputs: Readonly<Record<string, string>>;
  readonly contract: ReturnType<typeof dialogueActionContract>;
} {
  const { definition, inputs } = admit(source);
  return { service: definition.service, keyScope: definition.keyScope, inputs,
    contract: structuredClone(dialogueActionContract(actions[definition.service])) };
}

/**
 * Bind closed literal inputs through the existing qualified action decoder.
 * No code, effects or storage is executed. Namespace/NPC identities are retained
 * for the project integration layer to validate, not resolved from display names.
 * Merchant instance prefixes are injective even when IDs/keys contain colons.
 * Delivery/reward references still need campaign actor/stage/objective checks.
 */
export function bindServiceModule(source: ProjectModule, instance: ProjectModuleInstance): {
  readonly action: DialogueAction; readonly inputs: Readonly<Record<string, string>>;
  readonly contract: ReturnType<typeof dialogueActionContract>; readonly namespaceRef: string;
  readonly npcRef: string; readonly operationIdentity: 'attachment-owned';
} {
  const { module, definition, inputs } = admit(source);
  assertProjectJson(instance, 512 * 1024);
  if (!closed(instance, ['id', 'name', 'moduleRef', 'version', 'npcRef', 'namespaceRef', 'parameters']) || !identity(instance.id)
      || typeof instance.name !== 'string' || instance.name.length > 1024 || !identity(instance.npcRef) || !identity(instance.namespaceRef)
      || instance.moduleRef !== module.id || instance.version !== module.version) fail('SERVICE_INSTANCE');
  if (!closed(instance.parameters, Object.keys(inputs))) fail('SERVICE_INPUTS');
  instance = structuredClone(instance);
  const action: Record<string, ProjectJson> = { kind: actions[definition.service] };
  for (const [field, binding] of Object.entries(definition.bindings)) {
    const value = object(binding) ? instance.parameters[binding.parameter as string] : binding;
    if (!['string', 'number', 'boolean'].includes(typeof value)) fail('SERVICE_INPUT_LITERAL', field);
    action[field] = value;
  }
  if (definition.service === 'merchant') {
    // Stock helpers are project-global, unlike module-scoped cooldowns. Both
    // modes therefore need an injective owner prefix; a raw shop literal must
    // not leak from one namespace into another within the same project.
    const prefix = definition.keyScope === 'instance' ? 'service:' + instance.id.length + ':' + instance.id + ':'
      : 'namespace:' + instance.namespaceRef.length + ':' + instance.namespaceRef + ':';
    for (const field of ['shopId', 'cooldownId']) if (typeof action[field] === 'string' && action[field] !== '') action[field] = prefix + action[field];
  }
  const decoded = decodeDialogueAction(action, 1024);
  if (!decoded.action) fail('SERVICE_ACTION_INVALID', decoded.diagnostics[0].property);
  return { action: decoded.action, inputs, contract: structuredClone(dialogueActionContract(decoded.action.kind)),
    npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, operationIdentity: 'attachment-owned' };
}

/** Stable semantic comparison; display names and authored JSON key ordering are not rule changes. */
export function diffServiceModules(before: ProjectModule, after: ProjectModule): ServiceModuleDiff {
  const left = admit(before), right = admit(after);
  const changes: { path: string; before: ProjectJson; after: ProjectJson }[] = [];
  const compare = (a: ProjectJson | undefined, b: ProjectJson | undefined, path: string): void => {
    if (object(a) && object(b)) {
      for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) compare(a[key], b[key], path + '.' + key);
    } else if (a !== b) changes.push({ path, before: a ?? null, after: b ?? null });
  };
  compare(left.module.definition, right.module.definition, 'definition');
  return { from: { moduleRef: left.module.id, version: left.module.version }, to: { moduleRef: right.module.id, version: right.module.version }, changes };
}
