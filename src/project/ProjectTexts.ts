/**
 * @fileoverview Central dialogue translations and native-bound placeholder contracts.
 * Authored locales never select the interface language or imply per-player localization.
 * Reports inspect inert documents; updates preserve identities and all shared references.
 */
import { assertProjectJson, projectShapeDiagnostics, ProjectError } from './ProjectSchema.js';
import type { NpcProject, ProjectText, ProjectJson, ProjectObject, ProjectDiagnostic } from './ProjectTypes.js';
import { nativeTextPlaceholders } from '../emitter/LuaText.js';
import { dialogueDisplayPlaceholders, decodeDialogueValueRead, compileDialogueValueRead } from '../core/DialogueDisplays.js';

type ValueType = ProjectText['placeholders'][number]['type'];
export interface ProjectTextUsage {
  readonly entityId: string;
  readonly dialogueRef: string;
  readonly active: boolean;
  readonly rendering: 'native' | 'display';
  readonly valueType: ValueType | null;
}
export interface ProjectTextRow {
  readonly textRef: string;
  readonly key: string;
  readonly contract: ProjectText['placeholders'];
  readonly usages: readonly ProjectTextUsage[];
  readonly diagnostics: readonly ProjectDiagnostic[];
}
const object = (value: ProjectJson): value is ProjectObject => value !== null && typeof value === 'object' && !Array.isArray(value);
const snapshot = (source: NpcProject): NpcProject => {
  assertProjectJson(source);
  const issues = projectShapeDiagnostics(source as unknown as ProjectJson);
  if (issues.length) throw new ProjectError('PROJECT_INVALID_SHAPE', issues[0].property);
  return JSON.parse(JSON.stringify(source));
};
function localeName(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 64 || value.trim() !== value || /[\x00-\x20\x7f,]/.test(value))
    throw new ProjectError('PROJECT_TEXT_LOCALE');
}
function usageIndex(project: NpcProject): Map<string, ProjectTextUsage[]> {
  const nodes = project.semantics.nodes, byId = new Map(nodes.map(node => [node.id, node]));
  const displays = new Map<string, { owner: typeof nodes[number]; valueType: ValueType | null }[]>();
  for (const owner of nodes) {
    const spec = owner.entry.display;
    if (!object(spec) || !('nodeRef' in spec) || typeof spec.nodeRef !== 'string') continue;
    const read = decodeDialogueValueRead(spec.read);
    const contexts = displays.get(spec.nodeRef) ?? [];
    contexts.push({ owner, valueType: read.read ? compileDialogueValueRead(read.read).valueType : null });
    displays.set(spec.nodeRef, contexts);
  }
  const result = new Map<string, ProjectTextUsage[]>();
  const add = (textRef: string | null, use: ProjectTextUsage) => {
    if (textRef === null) return;
    const uses = result.get(textRef) ?? []; uses.push(use); result.set(textRef, uses);
  };
  for (const node of nodes) {
    const found = displays.get(node.id) ?? [], active = node.enabled && node.kind === 'text';
    const uses = found.length ? found.map(({ owner, valueType }) => ({ entityId: node.id, dialogueRef: node.dialogueRef,
      active: active && owner.enabled && owner.kind === 'text', rendering: 'display' as const, valueType }))
      : [{ entityId: node.id, dialogueRef: node.dialogueRef, active, rendering: 'native' as const, valueType: null }];
    for (const use of uses) add(node.textRef, use);
  }
  for (const choice of project.semantics.choices) {
    const owner = byId.get(choice.ownerNodeRef);
    add(choice.textRef, { entityId: choice.id, dialogueRef: owner ? owner.dialogueRef : '',
      active: Boolean(choice.enabled && owner?.enabled && owner.kind === 'text' && owner.choiceRefs.includes(choice.id)),
      rendering: 'native' as const, valueType: null });
  }
  return result;
}
function row(text: ProjectText, locales: readonly string[], uses: readonly ProjectTextUsage[]): ProjectTextRow {
  const active = uses.filter(use => use.active);
  const contexts = active.length ? active : uses;
  const dynamic = contexts.some(use => use.rendering === 'display');
  const plain = contexts.length === 0 || contexts.some(use => use.rendering === 'native');
  const occurrences = (value: string) => dynamic ? dialogueDisplayPlaceholders(value) : nativeTextPlaceholders(value);
  const names = [...new Set(Object.values(text.values).flatMap(occurrences))].sort();
  const types = new Set(contexts.filter(use => use.rendering === 'display').map(use => use.valueType));
  const contract = text.placeholders.length ? text.placeholders : names.map(name => ({ name,
    type: name === 'value' && types.size === 1 && !types.has(null) ? [...types][0]! : 'text' as const }));
  const diagnostics: ProjectDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ severity: 'error', code, entityId: text.id, property });
  if (new Set(contract.map(slot => slot.name)).size !== contract.length) report('PROJECT_DUPLICATE_PLACEHOLDER', 'placeholders');
  const requiresValue = contract.some(slot => slot.name === 'value');
  if (requiresValue && dynamic && plain) report('PROJECT_TEXT_RENDERING_CONFLICT', 'placeholders.value');
  if (requiresValue && dynamic && (types.size !== 1 || types.has(null))) report('PROJECT_TEXT_VALUE_TYPE_CONFLICT', 'placeholders.value');
  for (const slot of contract) {
    const native = nativeTextPlaceholders('{' + slot.name + '}').length === 1;
    if (!native && !(slot.name === 'value' && dynamic)) report('PROJECT_TEXT_UNBOUND_PLACEHOLDER', 'placeholders.' + slot.name);
    else if (native && slot.type !== 'text' || slot.name === 'value' && types.size === 1 && !types.has(slot.type))
      report('PROJECT_TEXT_PLACEHOLDER_TYPE', 'placeholders.' + slot.name);
  }
  for (const locale of locales) {
    const value = Object.hasOwn(text.values, locale) ? text.values[locale] : undefined, property = 'values.' + locale;
    if (value === undefined) { report('PROJECT_MISSING_TRANSLATION', property); continue; }
    const present = occurrences(value);
    for (const slot of contract) if (!present.includes(slot.name)) report('PROJECT_TEXT_MISSING_PLACEHOLDER', property + '.' + slot.name);
    for (const name of new Set(present)) if (!contract.some(slot => slot.name === name)) report('PROJECT_TEXT_UNDECLARED_PLACEHOLDER', property + '.' + name);
    if (plain && nativeTextPlaceholders(value).length > 5) report('PROJECT_TEXT_PLACEHOLDER_ARITY', property);
  }
  return { textRef: text.id, key: text.key, contract, usages: uses, diagnostics };
}

/**
 * Report translations across explicit authored locales, including unused/draft text.
 * An empty legacy declaration is inferred from native tokens, never arbitrary braces.
 * Dynamic `%s` has the observation's type; ordinary `%s` remains literal text.
 * @param source Inert complete project; malformed shapes are refused before inspection.
 * @param requested Optional locale set; defaults to the dialogue locale and all saved locale keys.
 * @returns Versioned deterministic report with references, types and missing/invalid translations.
 * @throws {ProjectError} Unsafe document, malformed locale or invalid explicit locale list.
 * @example projectTextReport(project, ['en', 'fr']);
 */
export function projectTextReport(source: NpcProject, requested?: readonly string[]) {
  return projectTextReportFromAdmitted(snapshot(source), requested);
}

/** Internal read-only derivation, like the compiler index below; never DTO admission or edit authority. */
export function projectTextReportFromAdmitted(project: NpcProject, requested?: readonly string[]) {
  if (requested !== undefined) {
    assertProjectJson(requested);
    if (!Array.isArray(requested) || requested.length === 0 || requested.length > 64) throw new ProjectError('PROJECT_TEXT_LOCALES');
  }
  const locales = [...new Set(requested ?? [project.semantics.dialogueLocale, ...project.semantics.texts.flatMap(text => Object.keys(text.values))])].sort();
  locales.forEach(localeName);
  const uses = usageIndex(project);
  const texts = project.semantics.texts.map(text => row(text, locales, uses.get(text.id) ?? []));
  return { version: 1 as const, dialogueLocale: project.semantics.dialogueLocale, locales, texts,
    diagnostics: texts.flatMap(text => text.diagnostics) };
}

/** Compiler port: inspect only one selected text/locale; unrelated missing translations do not prevent export. */
export function projectTextTranslationDiagnostics(project: NpcProject, textRef: string, locale: string): readonly ProjectDiagnostic[] {
  const admitted = snapshot(project);
  return projectTextTranslationIndex(admitted, locale).get(textRef) ?? [];
}

/** Already-admitted compiler port: index once per dialogue, not once per consumer. */
export function projectTextTranslationIndex(project: NpcProject, locale: string): ReadonlyMap<string, readonly ProjectDiagnostic[]> {
  localeName(locale);
  const uses = usageIndex(project);
  return new Map(project.semantics.texts.map(text => [text.id, row(text, [locale], uses.get(text.id) ?? []).diagnostics]));
}

/**
 * Atomically replace one central text without cloning its consumers or progression.
 * Missing translations and placeholder defects remain recoverable authoring drafts;
 * the compiler independently blocks invalid selected translations. Old workspaces
 * for every consumer are invalidated; identities/layout/originals/history are retained.
 * @param source Complete admitted snapshot; never modified.
 * @param textRef Existing stable identity, not a key or display label.
 * @param replacement Exact key/values/placeholders fields; no implicit merge or locale fallback.
 * @returns Detached updated project; no storage or native effect.
 * @throws {ProjectError} Unknown identity, extra fields, duplicate key or malformed bounded data.
 * @example updateProjectText(project, 'greeting', {key:'greeting',values:{en:'Hello',fr:'Bonjour'},placeholders:[]});
 */
export function updateProjectText(source: NpcProject, textRef: string, replacement: Omit<ProjectText, 'id'>): NpcProject {
  const project = snapshot(source);
  assertProjectJson(replacement);
  if (!replacement || typeof replacement !== 'object' || Array.isArray(replacement)
      || Object.keys(replacement).sort().join(',') !== 'key,placeholders,values') throw new ProjectError('PROJECT_TEXT_UPDATE');
  if (!project.semantics.texts.some(text => text.id === textRef)) throw new ProjectError('PROJECT_TEXT_NOT_FOUND', textRef);
  if (project.semantics.texts.some(text => text.id !== textRef && text.key === replacement.key)) throw new ProjectError('PROJECT_DUPLICATE_TEXT_KEY', textRef);
  const next = { ...project, semantics: { ...project.semantics,
    texts: project.semantics.texts.map(text => text.id === textRef ? { ...replacement, id: textRef } : text) } };
  const admitted = snapshot(next);
  for (const use of usageIndex(project).get(textRef) ?? []) delete (admitted.presentation.workspaces as Record<string, ProjectJson>)[use.dialogueRef];
  return admitted;
}
