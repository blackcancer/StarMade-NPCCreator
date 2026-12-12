/** Closed AST inverse for compiler-owned table/helper construction; never executes Lua. */
import luaparse from 'luaparse';
import { emitNativeScaleRuntime } from './NativeScaleRuntime.js';
import { NATIVE_CONSTRUCTION_HELPER_STATEMENTS } from './NativeConstructionLayout.js';

type Ast = { type: string; range: [number, number]; [key: string]: any };
type Patch = { start: number; end: number; text: string };
const kinds = new Set(['nodes', 'hooks', 'messages']);
const id = (node: Ast | undefined, name: string): boolean => node?.type === 'Identifier' && node.name === name;
const reject = (): never => { throw new Error('INVALID_SCALED_NATIVE_CONSTRUCTION'); };
const parse = (source: string): Ast => {
  let count = 0;
  return luaparse.parse(source, { luaVersion: '5.2', ranges: true, comments: true, encodingMode: 'none',
    // The fixed 5,000-node shared/conditional outputs measure 230,113/210,926
    // AST nodes. This separate bounded parse budget covers the full target
    // corpus; source bytes, graph nodes and emitted helper sizes remain capped.
    onCreateNode: () => { if (++count > 250000) throw new Error('SCALED_NATIVE_AST_LIMIT'); } }) as unknown as Ast;
};

/** Walk parsed nodes iteratively, including expressions in captured callbacks. */
function walk(node: Ast, visit: (node: Ast) => boolean): void {
  const pending: unknown[] = [node];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') continue;
    if (Array.isArray(value)) { pending.push(...value); continue; }
    const candidate = value as Ast;
    if (typeof candidate.type === 'string' && !visit(candidate)) continue;
    pending.push(...Object.values(value));
  }
}

function reference(node: Ast | undefined): { kind: string; name: string } | null {
  if (node?.type !== 'MemberExpression' || node.indexer !== '.' || node.base.type !== 'MemberExpression'
      || node.base.indexer !== '.' || !id(node.base.base, '__npc_graph')) return null;
  if (!kinds.has(node.base.identifier.name) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(node.identifier.name)) reject();
  return { kind: node.base.identifier.name, name: node.identifier.name };
}

/**
 * Return a parser-only flat view after proving the closed generated grammar.
 * The original source remains authoritative provenance; this view is never
 * emitted/executed. Runtime removal requires its exact complete AST top-level
 * segment, not a marker or matching text hidden in a comment/string.
 */
export function normalizeNativeConstruction(source: string): string {
  if (!source.includes('__npc_graph') && !source.includes('NPCC_ITERATIVE_GRAPH_RUNTIME_V1')) return source;
  const ast = parse(source);
  const creates: Ast[] = ast.body.filter((node: Ast) => node.type === 'FunctionDeclaration' && id(node.identifier, 'create'));
  if (creates.length !== 1) reject();
  const create = creates[0];
  const declarations: Ast[] = create.body.filter((node: Ast) => node.type === 'LocalStatement' && node.variables.some((variable: Ast) => id(variable, '__npc_graph')));
  if (!declarations.length) return source;
  if (declarations.length !== 1) reject();
  const declaration = declarations[0], table = declaration.init[0];
  if (declaration.variables.length !== 1 || declaration.init.length !== 1 || table?.type !== 'TableConstructorExpression'
      || table.fields.length !== 3 || !table.fields.every((field: Ast, index: number) => field.type === 'TableKeyString'
        && field.key.name === ['nodes', 'hooks', 'messages'][index] && field.value.type === 'TableConstructorExpression' && field.value.fields.length === 0)) reject();
  // Match a whole generated segment using its original byte positions.
  // Normalizing the entire file would alter authored Lua and AST ranges.
  const lf = emitNativeScaleRuntime(), crlf = lf.replaceAll('\n', '\r\n');
  const runtime = source.includes(crlf) ? crlf : lf;
  if (runtime === crlf && source.includes(lf)) reject();
  const offset = source.indexOf(runtime);
  if (offset < 0 || offset >= create.range[0] || source.indexOf(runtime, offset + 1) !== -1) reject();
  const runtimeNodes = parse(runtime).body;
  const actualNodes = ast.body.filter((node: Ast) => node.range[0] >= offset && node.range[1] <= offset + runtime.length);
  if (actualNodes.length !== runtimeNodes.length || actualNodes.some((node: Ast, index: number) =>
    node.range[0] - offset !== runtimeNodes[index].range[0] || node.range[1] - offset !== runtimeNodes[index].range[1])) reject();
  const patches: Patch[] = [{ start: offset, end: offset + runtime.length, text: '' },
    { start: declaration.range[0], end: declaration.range[1], text: '' }];
  const adapters: Ast[] = create.body.filter((node: Ast) => node.type === 'AssignmentStatement' && node.variables.length === 1
    && id(node.variables[0], 'factory') && node.init[0]?.type === 'CallExpression' && id(node.init[0].base, '__npcScaleFactory'));
  if (adapters.length !== 1) reject();
  const adapter = adapters[0], args = adapter.init[0].arguments;
  if (adapter.init.length !== 1 || args.length !== 4 || !args.every((arg: Ast, index: number) => id(arg, ['dSys', 'factory', 'dialogObject', 'bindings'][index]))
      || adapter.range[0] >= declaration.range[0]) reject();
  patches.push({ start: adapter.range[0], end: adapter.range[1], text: '' });
  const names = new Set<string>();
  const normalize = (statement: Ast, offset = 0) => {
    if (statement.type === 'AssignmentStatement') {
      if (statement.variables.length !== 1 || statement.init.length !== 1) reject();
      const target = statement.variables[0], slot = reference(target);
      if (slot) {
        if (names.has(slot.name)) reject(); names.add(slot.name);
        patches.push({ start: offset + statement.range[0], end: offset + statement.range[0], text: 'local ' });
      } else if (target.type !== 'MemberExpression' || target.indexer !== '.' || !id(target.base, '__npc_values')
          || !/^bound_[1-9][0-9]*$/.test(target.identifier.name)) reject();
    } else if (statement.type === 'CallStatement' && statement.expression.type === 'CallExpression') {
      const base = statement.expression.base;
      if (base.type !== 'MemberExpression' || base.indexer !== ':') reject();
      if (id(base.base, 'bindings')) { if (base.identifier.name !== 'put') reject(); }
      else if (id(base.base, 'factory')) { if (base.identifier.name !== 'setRootEntry') reject(); }
      else if (!reference(base.base) || reference(base.base)!.kind !== 'nodes'
          || !['add', 'addReaction', 'setHook', 'setEntryMarking'].includes(base.identifier.name)) reject();
    } else reject();
    walk(statement, node => {
      const slot = reference(node);
      if (slot) { patches.push({ start: offset + node.range[0], end: offset + node.range[1], text: slot.name }); return false; }
      return true;
    });
  };
  for (const statement of create.body as Ast[]) {
    if (statement.type !== 'CallStatement' || statement.expression?.type !== 'CallExpression'
        || statement.expression.base.type !== 'FunctionDeclaration') continue;
    const fn = statement.expression.base;
    if (statement.range[0] < declaration.range[1] || statement.expression.arguments.length || fn.identifier !== null
        || fn.parameters.length || fn.body.length < 1 || fn.body.length > NATIVE_CONSTRUCTION_HELPER_STATEMENTS) reject();
    const openingEnd = source.indexOf(')', fn.range[0]) + 1;
    const openingStart = source[statement.range[0] - 1] === ';' ? statement.range[0] - 1 : statement.range[0];
    patches.push({ start: openingStart, end: openingEnd, text: '' },
      { start: fn.range[1] - 3, end: statement.range[1], text: '' });
    for (const child of fn.body as Ast[]) normalize(child);
  }
  // Disabled drafts are compiler-owned single-line payloads, not executable
  // AST nodes. Parse their full payload with the same closed statement grammar;
  // never replace identifiers inside authored strings or ordinary comments.
  for (const comment of ast.comments as Ast[]) {
    if (comment.range[0] < create.range[0] || comment.range[1] > create.range[1]) continue;
    const text = source.slice(comment.range[0], comment.range[1]);
    const marker = /^--\s*\[DISABLED\]\s+/.exec(text);
    if (!marker) continue;
    const payload = parse(text.slice(marker[0].length));
    if (payload.body.length !== 1) reject();
    normalize(payload.body[0], comment.range[0] + marker[0].length);
  }
  // The compiler binds wait entries only after the factory has constructed.
  // Preserve the call in full, replacing only its owned table references.
  for (const statement of create.body as Ast[]) if (statement.type === 'CallStatement'
      && statement.expression.type === 'CallExpression' && id(statement.expression.base, '_npcWaitBindEntry')) {
    walk(statement, node => {
      const slot = reference(node);
      if (slot) { patches.push({ start: node.range[0], end: node.range[1], text: slot.name }); return false; }
      return true;
    });
  }
  patches.sort((a, b) => a.start - b.start || a.end - b.end);
  let cursor = 0, result = '';
  for (const patch of patches) {
    if (patch.start < cursor) reject();
    result += source.slice(cursor, patch.start) + patch.text; cursor = patch.end;
  }
  return result + source.slice(cursor);
}
