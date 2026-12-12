/** Structural import of a declared native graph grammar; no Lua execution or regex reconstruction. */
import luaparse, { type Expression, type Node, type Statement } from 'luaparse';
import { decodeLuaStringContent, restorePlaceholders, formatArgs } from '../emitter/LuaText.js';
import type { DialogueIR, DialogueIRNode } from '../core/DialogueIR.js';
import { decodeDialogueInput } from '../core/DialogueInput.js';
import { createNpcProject, projectFromDialogue, type ProjectIdFactory } from './NpcProject.js';
import { PROJECT_LIMITS, ProjectError } from './ProjectSchema.js';
import type { NpcProject, ProjectDiagnostic, ProjectOriginal, ProjectTargets } from './ProjectTypes.js';
import { normalizeNativeConstruction } from '../emitter/NativeConstructionImport.js';
import { projectLuaConditions } from './ProjectLuaConditions.js';

type RangedNode = Node & { range?: [number, number] };
const identifier = (value: Expression | null | undefined, name: string) => value?.type === 'Identifier' && value.name === name;
function call(value: Expression | undefined, owner: string, member: string, indexer: '.' | ':'): Expression[] | null {
  return value?.type === 'CallExpression' && value.base.type === 'MemberExpression'
    && value.base.indexer === indexer && identifier(value.base.base, owner) && value.base.identifier.name === member ? value.arguments : null;
}
function literal(value: Expression): string {
  if (value.type !== 'StringLiteral') throw new ProjectError('LUA_NONLITERAL_TEXT');
  const raw = value.raw;
  if (raw[0] === '"' || raw[0] === "'") {
    // Lua decimal escapes encode bytes, while editor text is Unicode. The
    // shared short-string codec cannot prove their UTF-8 meaning; preserve such
    // source rather than double-encoding it. Escaped backslashes stay literal.
    for (const escape of raw.matchAll(/\\(\d{1,3}|[\s\S])/g)) {
      if (/^\d/.test(escape[1]) && Number(escape[1]) >= 128) throw new ProjectError('LUA_BYTE_STRING_UNSUPPORTED');
    }
    return decodeLuaStringContent(raw.slice(1, -1));
  }
  const open = raw.indexOf('[', 1), close = raw.length - open - 1;
  // The pinned parser emits only valid short or long StringLiteral tokens.
  return raw.slice(open + 1, close).replace(/^(?:\r\n|\n\r|\n|\r)/, '').replace(/\r\n|\n\r|\r/g, '\n');
}
function text(value: Expression): string {
  let result: string;
  if (value.type === 'StringLiteral') result = literal(value);
  else {
    const args = call(value, 'dialogObject', 'format', ':');
    if (!args?.length) throw new ProjectError('LUA_DYNAMIC_TEXT');
    result = restorePlaceholders(literal(args[0]), args.slice(1).map(literal));
  }
  // Literal constructor/format strings are already rendered text, not editor
  // placeholder declarations. Never introduce engine reads during migration.
  try {
    if (formatArgs(result).length) throw new ProjectError('LUA_LITERAL_PLACEHOLDER');
  } catch (error) {
    if (error instanceof RangeError) throw new ProjectError('LUA_LITERAL_PLACEHOLDER');
    throw error;
  }
  return result;
}

/** Preserve even syntax failures/unknown profiles as a blocked, editable original-bearing document. */
export function projectFromOpaqueSource(source: string, kind: ProjectOriginal['kind'], name: string,
  targets: ProjectTargets, allocate: ProjectIdFactory, code: string): NpcProject {
  if (new TextEncoder().encode(source).length > 2097152) throw new ProjectError('PROJECT_ORIGINAL_LIMIT');
  const project = createNpcProject(name, targets, allocate), npc = allocate(), dialogue = allocate(), node = allocate(), original = allocate(), opaque = allocate();
  return { ...project, semantics: { ...project.semantics,
    npcs: [{ id: npc, name, dialogueRefs: [dialogue] }],
    dialogues: [{ id: dialogue, name, npcRef: npc, namespaceRef: null, rootNodeRef: node, persistence: null }],
    nodes: [{ id: node, dialogueRef: dialogue, kind: 'opaque', enabled: true, textRef: null, duration: 0,
      choiceRefs: [], reactions: [], entry: {}, opaqueRef: opaque }] },
    preservation: { originals: [{ id: original, kind, source }],
      opaque: [{ id: opaque, originalRef: original, code, start: 0, end: source.length, ownerRef: node }],
      migrations: [{ version: 1, adapter: 'preserve-original/v1', originalRef: original, ids: { npc, dialogue, node, opaque } }] } };
}

export interface ProjectLuaImportResult {
  readonly project: NpcProject;
  readonly supported: boolean;
  readonly diagnostics: readonly ProjectDiagnostic[];
}

/**
 * Lua 5.2 AST permits formatting/comments/quote variations, not guessed semantics.
 * Text constructors, marking, choices, canonical guarded predicates, root and
 * factory lifecycle are admitted; other actions/prefixes are retained and blocked.
 */
export function importProjectLua(source: string, name: string, targets: ProjectTargets, allocate: ProjectIdFactory): ProjectLuaImportResult {
  if (new TextEncoder().encode(source).length > 2097152) throw new ProjectError('PROJECT_ORIGINAL_LIMIT');
  let offending: RangedNode | null = null;
  let normalized = false;
  try {
    let count = 0;
    const parserSource = normalizeNativeConstruction(source);
    normalized = parserSource !== source;
    const ast = luaparse.parse(parserSource, { luaVersion: '5.2', comments: true, ranges: true, locations: true,
      encodingMode: 'none', onCreateNode: () => { if (++count > PROJECT_LIMITS.objects) throw new ProjectError('LUA_AST_LIMIT'); } });
    if (!ast.body.length || ast.body.some(node => node.type !== 'FunctionDeclaration')) throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
    const functions = ast.body as import('luaparse').FunctionDeclaration[];
    const creates = functions.filter(fn => identifier(fn.identifier, 'create'));
    // Preserve the original diagnostic for a single malformed factory header.
    const create = functions.length === 1 ? functions[0] : creates.length === 1 ? creates[0] : null;
    if (!create) throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
    offending = create;
    if (create.isLocal || !identifier(create.identifier, 'create') || create.parameters.length !== 2
        || !identifier(create.parameters[0], 'dialogObject') || !identifier(create.parameters[1], 'bindings')) throw new ProjectError('LUA_UNSUPPORTED_CREATE');
    const predicates = projectLuaConditions(functions.filter(fn => fn !== create), parserSource);
    const nodes: DialogueIRNode[] = [], nodeIndexes = new Map<string, number>(), declarations = new Set<string>(), aliases = new Map<string, string>();
    const hooks = new Map<string, string>(), attachments = new Map<string, string>();
    let system = false, factory = false, root: string | null = null, added = false, returned = false;
    const reference = (value: Expression | undefined): string => {
      if (value?.type !== 'Identifier' || !nodeIndexes.has(value.name)) throw new ProjectError('LUA_UNKNOWN_NODE');
      return value.name;
    };
    const replaceNode = (id: string, update: (node: DialogueIRNode) => DialogueIRNode) => {
      const index = nodeIndexes.get(id)!; nodes[index] = update(nodes[index]);
    };
    const process = (statement: Statement) => {
      offending = statement;
      if (statement.type === 'LocalStatement') {
        if (statement.variables.length !== 1 || statement.init.length !== 1) throw new ProjectError('LUA_MULTI_DECLARATION');
        const id = statement.variables[0].name, init = statement.init[0];
        if (declarations.has(id) || ['dialogObject', 'bindings', 'luajava', '_ENV'].includes(id)) throw new ProjectError('LUA_SHADOWED_DECLARATION');
        declarations.add(id);
        if (id === 'dSys') {
          const args = call(init, 'luajava', 'newInstance', '.');
          if (!args || args.length !== 2 || literal(args[0]) !== 'org.schema.game.common.data.player.dialog.DialogSystem'
              || !identifier(args[1], 'dialogObject')) throw new ProjectError('LUA_UNSUPPORTED_SYSTEM');
          system = true; return;
        }
        if (id === 'factory') {
          const args = call(init, 'dSys', 'getFactory', ':');
          if (!system || !args || args.length !== 1 || !identifier(args[0], 'bindings')) throw new ProjectError('LUA_UNSUPPORTED_FACTORY');
          factory = true; return;
        }
        if (id === 'TextEntry' || id === 'HookLua') {
          const expected = 'org.schema.game.common.data.player.dialog.' + (id === 'TextEntry' ? 'TextEntry' : 'DialogTextEntryHookLua');
          if (literal(init) !== expected) throw new ProjectError('LUA_UNSUPPORTED_ALIAS'); aliases.set(id, expected); return;
        }
        const args = call(init, 'luajava', 'newInstance', '.');
        const className = args?.[0].type === 'Identifier' ? aliases.get(args[0].name) : args ? literal(args[0]) : null;
        if (factory && args?.length === 3 && className === 'org.schema.game.common.data.player.dialog.DialogTextEntryHookLua') {
          if (args[2].type !== 'TableConstructorExpression' || args[2].fields.length) throw new ProjectError('LUA_UNSUPPORTED_CONDITION_ARGUMENTS');
          hooks.set(id, literal(args[1])); return;
        }
        if (!factory || !args || args.length !== 3 || className !== 'org.schema.game.common.data.player.dialog.TextEntry'
            || args[2].type !== 'NumericLiteral') throw new ProjectError('LUA_UNSUPPORTED_NODE');
        nodeIndexes.set(id, nodes.length);
        nodes.push({ id, kind: 'text', text: text(args[1]), duration: args[2].value, choices: [] }); return;
      }
      if (statement.type === 'ReturnStatement') {
        if (!added || statement.arguments.length !== 1 || !identifier(statement.arguments[0], 'dSys')) throw new ProjectError('LUA_UNSUPPORTED_RETURN');
        returned = true; return;
      }
      if (statement.type !== 'CallStatement' || statement.expression.type !== 'CallExpression') throw new ProjectError('LUA_UNSUPPORTED_STATEMENT');
      const expression = statement.expression;
      const rootArgs = call(expression, 'factory', 'setRootEntry', ':');
      if (rootArgs) {
        if (root !== null || rootArgs.length !== 1) throw new ProjectError('LUA_DUPLICATE_ROOT'); root = reference(rootArgs[0]); return;
      }
      const addArgs = call(expression, 'dSys', 'add', ':');
      if (addArgs) {
        if (!root || added || addArgs.length !== 1 || !identifier(addArgs[0], 'factory')) throw new ProjectError('LUA_UNSUPPORTED_ADD_FACTORY');
        added = true; return;
      }
      const base = expression.base;
      if (base.type !== 'MemberExpression' || base.indexer !== ':' || base.base.type !== 'Identifier') throw new ProjectError('LUA_UNSUPPORTED_CALL');
      const owner = reference(base.base), args = expression.arguments;
      if (base.identifier.name === 'add' && args.length === 2) {
        const target = reference(args[0]), label = text(args[1]);
        replaceNode(owner, node => ({ ...node, choices: [...node.choices, { label, target }] })); return;
      }
      if (base.identifier.name === 'setEntryMarking' && args.length === 1) {
        const marking = literal(args[0]);
        if (nodes[nodeIndexes.get(owner)!].marking !== undefined) throw new ProjectError('LUA_DUPLICATE_MARKING');
        replaceNode(owner, node => ({ ...node, marking })); return;
      }
      if (base.identifier.name === 'setHook' && args.length === 1) {
        if (args[0].type !== 'Identifier' || !hooks.has(args[0].name)) throw new ProjectError('LUA_UNSUPPORTED_CALL');
        if (attachments.has(owner)) throw new ProjectError('LUA_UNSUPPORTED_CONDITION_ATTACHMENT');
        attachments.set(owner, args[0].name); return;
      }
      if (base.identifier.name === 'addReaction' && args.length === 3) {
        if (args[0].type !== 'Identifier' || attachments.get(owner) !== args[0].name) throw new ProjectError('LUA_UNSUPPORTED_CONDITION_ATTACHMENT');
        const code = args[1].type === 'NumericLiteral' ? args[1].value
          : args[1].type === 'UnaryExpression' && args[1].operator === '-' && args[1].argument.type === 'NumericLiteral' ? -args[1].argument.value : null;
        if (code === null || !Number.isInteger(code) || code < -2147483648 || code > 2147483647) throw new ProjectError('LUA_UNSUPPORTED_CONDITION_RESULT');
        const target = reference(args[2]);
        replaceNode(owner, node => ({ ...node, reactions: [...node.reactions ?? [], { code, target }] })); return;
      }
      throw new ProjectError('LUA_UNSUPPORTED_CALL');
    };
    create.body.forEach(process);
    if (!returned || !root) throw new ProjectError('LUA_INCOMPLETE_FACTORY');
    const usedHooks = new Set<string>();
    for (const [owner, hook] of attachments) {
      const codes = nodes[nodeIndexes.get(owner)!].reactions?.map(reaction => reaction.code) ?? [];
      const condition = predicates.resolve(hooks.get(hook)!, codes);
      replaceNode(owner, node => ({ ...node, condition })); usedHooks.add(hook);
    }
    if (usedHooks.size !== hooks.size) throw new ProjectError('LUA_UNUSED_CONDITION_HOOK');
    predicates.finish();
    const decoded = decodeDialogueInput({ version: 1, name, root, nodes });
    if (!decoded.ir) throw new ProjectError('LUA_INVALID_GRAPH', decoded.diagnostics[0].property);
    const project = projectFromDialogue(decoded.ir, targets, allocate), originalId = allocate();
    return { project: { ...project, preservation: { ...project.preservation,
      originals: [...project.preservation.originals, { id: originalId, kind: 'lua', source }] } }, supported: true, diagnostics: [] };
  } catch (error) {
    const code = error instanceof ProjectError ? error.code : error instanceof RangeError ? 'LUA_AST_LIMIT' : 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED';
    const project = projectFromOpaqueSource(source, 'lua', name, targets, allocate, code);
    const range = offending as RangedNode | null;
    const diagnostics: ProjectDiagnostic[] = [{ severity: 'error', code, entityId: project.semantics.nodes[0].id,
      property: range?.range && !normalized ? `original[${range.range[0]}:${range.range[1]}]` : 'original' }];
    return { project, supported: false, diagnostics };
  }
}
