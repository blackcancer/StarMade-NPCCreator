/** Shared world-bound HSQLDB declarations, never raw paths/drivers or compiler I/O. */
import assert from 'node:assert/strict';
import { HsqlState, DialogNode, ScriptDefinition, compileDialogue, decodeDialogueInput,
  dialogueFromScript, dialogueFromGenerator, type DialogueIR } from '../src/index.js';
import { decodeDialoguePersistence, emitDialoguePersistence, dialoguePersistenceFromVisual,
  DIALOGUE_PERSISTENCE_FEATURES, DIALOGUE_PERSISTENCE_LIMITS, type DialoguePersistence } from '../src/db/DialoguePersistence.js';
import { lowerGeneratorState } from '../ui/src/generator/emitter.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { createHash } from 'node:crypto';
import { createState } from '../ui/src/generator/state.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { luaStringLiteral } from '../src/emitter/LuaText.js';

const scope = { projectId: 'shared', moduleId: 'npc' };
function declaration(): DialoguePersistence {
  return { profile: 'hsqldb-world/v1', scope: { ...scope }, tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, n INTEGER DEFAULT 0' }], features: [] };
}
function input(persistence = declaration()): DialogueIR {
  return { version: 1, name: 'persisted', root: 'root', persistence,
    nodes: [{ id: 'root', kind: 'text', text: 'Hello', duration: 0, choices: [] }] };
}
function refused(value: unknown, code: string, property: string) {
  const result = decodeDialoguePersistence(value);
  assert.equal(result.persistence, null);
  assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(result));
  const raw = { ...input(), persistence: value };
  const decoded = decodeDialogueInput(raw);
  assert.equal(decoded.ir, null);
  assert.ok(decoded.diagnostics.some(d => d.code === code && d.property === 'persistence' + (property ? '.' + property : '')));
}

describe('Shared HSQLDB declaration pipeline', () => {
  it('normalizes and snapshots explicit scopes/tables without inventing world IDs or external database paths', () => {
    const decoded = decodeDialoguePersistence(declaration());
    assert.deepEqual(decoded.diagnostics, []);
    assert.deepEqual(decoded.persistence!.scope, scope);
    assert.deepEqual(decoded.persistence!.tables, [{ name: 'VISITS', columns: '"PLAYER" VARCHAR(255) PRIMARY KEY, "N" INTEGER DEFAULT 0' }]);
    assert.deepEqual(decodeDialogueInput(input()).diagnostics, []);
    assert.deepEqual(decodeDialogueInput(input()).ir!.persistence, decoded.persistence);
    const lua = compileDialogue(input()).lua!;
    assert.match(lua, /NPCC_PERSISTENCE_SCOPE_V1 shared npc/);
    assert.match(lua, /org.hsqldb.jdbc.JDBCDriver/);
    assert.doesNotMatch(lua, /org.sqlite|jdbc:sqlite/);
  });

  it('adapts equivalent API and visual declarations into the same deterministic compilation IR', () => {
    const db = new HsqlState(scope).defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', n: 'INTEGER DEFAULT 0' });
    const script = new ScriptDefinition({ name: 'persisted', db }); script.root = new DialogNode('root', 'Hello', 0);
    const generator = createGenerator(); generator.state.rootVar = 'root';
    generator.state.nodes.push({ varName: 'root', text: 'Hello', ms: 0, hook: null, choices: [], reactions: [] });
    generator.state.dbTables.set('visits', { cols: declaration().tables[0].columns });
    const visual = dialogueFromGenerator(generator.state, 'persisted', scope);
    assert.deepEqual(visual.diagnostics, []);
    assert.deepEqual(dialogueFromScript(script), visual);
    assert.deepEqual(compileDialogue(visual.ir!), compileDialogue(dialogueFromScript(script).ir!));
    assert.deepEqual(db.declaration(), visual.ir!.persistence);
    assert.equal(dialogueFromGenerator(generator.state, 'missing').ir, null);
  });

  it('uses one prefix backend while preserving both existing authoring presentations', () => {
    const db = new HsqlState(scope).defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', n: 'INTEGER DEFAULT 0' });
    assert.equal(db.emitInit(), emitDialoguePersistence(db.declaration(), 'api').join('\n'));
    const generator = createGenerator(); generator.state.dbTables.set('visits', { cols: declaration().tables[0].columns });
    const emitted = lowerGeneratorState(generator.state, 'persisted', scope);
    assert.deepEqual(emitted.prefix.slice(2), emitDialoguePersistence(declaration(), 'visual'));
    const original = declaration(); const before = JSON.stringify(original); emitDialoguePersistence(original);
    assert.equal(JSON.stringify(original), before);
  });

  it('refuses malformed objects, unknown properties and non-world profiles at their exact paths', () => {
    for (const value of [null, false, 1, 'db', []]) refused(value, 'EXPECTED_OBJECT', '');
    const script = new ScriptDefinition({ name: 'tampered', db: new HsqlState(scope) });
    script.root = new DialogNode('root', 'Root', 0);
    Reflect.set(script.db!, 'declaration', () => null);
    const tampered = dialogueFromScript(script);
    assert.equal(tampered.ir, null);
    assert.ok(tampered.diagnostics.some(d => d.code === 'EXPECTED_OBJECT' && d.property === 'persistence'));
    for (const property of ['path', 'driver', 'url', 'worldId', 'source']) {
      refused({ ...declaration(), [property]: 'external' }, 'UNSUPPORTED_PROPERTY', property);
      refused({ ...declaration(), scope: { ...scope, [property]: 'external' } }, 'UNSUPPORTED_PROPERTY', 'scope.' + property);
    }
    refused({ ...declaration(), profile: 'sqlite' }, 'UNSUPPORTED_PERSISTENCE_PROFILE', 'profile');
    for (const value of [null, [], '', 17]) refused({ ...declaration(), scope: value }, 'EXPECTED_OBJECT', 'scope');
    for (const projectId of ['', 'Uppercase', '_prefix', '../world', 'a'.repeat(49), false, null]) {
      refused({ ...declaration(), scope: { ...scope, projectId } }, 'INVALID_PERSISTENCE_SCOPE', 'scope');
    }
    refused({ ...declaration(), scope: { projectId: 'a', moduleId: 'a-b' } }, 'INVALID_PERSISTENCE_SCOPE', 'scope');
    for (const value of [undefined, null, {}, 'tables']) {
      refused({ ...declaration(), tables: value }, 'EXPECTED_ARRAY', 'tables');
      refused({ ...declaration(), features: value }, 'EXPECTED_ARRAY', 'features');
    }
  });

  it('rejects invented, duplicate, reserved and executable SQL declarations', () => {
    for (const value of [null, [], false, 1, 'table']) {
      refused({ ...declaration(), tables: [value] }, 'EXPECTED_OBJECT', 'tables.0');
    }
    refused({ ...declaration(), tables: [{ ...declaration().tables[0], source: 'query' }] }, 'UNSUPPORTED_PROPERTY', 'tables.0.source');
    for (const name of ['', 'x; DROP TABLE y', 'project.table', 5, null, 'x'.repeat(129)]) {
      refused({ ...declaration(), tables: [{ name, columns: 'id INTEGER' }] }, 'INVALID_PERSISTENCE_TABLE', 'tables.0');
    }
    for (const columns of [null, [], false, '', 'x INTEGER); DROP TABLE y; --', 'x INTEGER, x INTEGER', 'x INTEGER DEFAULT (call())', ' '.repeat(16385)]) {
      refused({ ...declaration(), tables: [{ name: 'valid', columns }] }, 'INVALID_PERSISTENCE_TABLE', 'tables.0');
    }
    for (const name of ['npc_memory', 'NPC_CREATOR_IDENTITY_CONTRACT', 'npc_creator_migrations']) {
      refused({ ...declaration(), tables: [{ name, columns: 'id INTEGER' }] }, 'RESERVED_PERSISTENCE_TABLE', 'tables.0.name');
    }
    refused({ ...declaration(), tables: [{ name: 'same', columns: 'id INTEGER' }, { name: 'SAME', columns: 'id INTEGER' }] },
      'DUPLICATE_PERSISTENCE_TABLE', 'tables.1.name');
    for (const feature of [false, null, {}, 'sqlite', 'future']) {
      refused({ ...declaration(), features: [feature] }, 'UNSUPPORTED_PERSISTENCE_FEATURE', 'features.0');
    }
    refused({ ...declaration(), features: ['memory', 'memory'] }, 'DUPLICATE_PERSISTENCE_FEATURE', 'features.1');
    for (const feature of ['quest-effects', 'stock-purchases']) {
      refused({ ...declaration(), features: [feature] }, 'PERSISTENCE_DEPENDENCY_REQUIRED', 'features');
    }
    refused({ ...declaration(), features: Array(DIALOGUE_PERSISTENCE_FEATURES.length + 1).fill('memory') }, 'PERSISTENCE_DECLARATION_LIMIT', 'features');
    const malformed = input(); Reflect.set(malformed, 'persistence', false);
    assert.equal(compileDialogue(malformed).lua, null);
    assert.ok(compileDialogue(malformed).diagnostics.some(d => d.property === 'persistence'));
    assert.throws(() => emitDialoguePersistence(malformed.persistence!), /EXPECTED_OBJECT/);
    assert.throws(() => emitDialoguePersistence(declaration(), Reflect.get({ mode: 'future' }, 'mode')), /UNSUPPORTED_PERSISTENCE_PRESENTATION/);
  });

  it('bounds the public IR without dropping pre-existing API or visual table declarations', () => {
    const db = new HsqlState(scope); const visual = createGenerator(); visual.state.rootVar = 'root';
    visual.state.nodes.push({ varName: 'root', text: 'Hello', ms: 0, hook: null, choices: [], reactions: [] });
    for (let i = 0; i < 129; i++) {
      db.defineTable('table_' + i, { player: 'VARCHAR(255) PRIMARY KEY', value: 'INTEGER' });
      visual.state.dbTables.set('table_' + i, { cols: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' });
    }
    const value = db.declaration();
    refused(value, 'PERSISTENCE_DECLARATION_LIMIT', 'tables');
    assert.equal([...db.emitInit().matchAll(/CREATE CACHED TABLE IF NOT EXISTS \\"TABLE_/g)].length, 129);
    assert.equal([...lowerGeneratorState(visual.state, 'many', scope).prefix.join('\n').matchAll(/CREATE CACHED TABLE IF NOT EXISTS \\"TABLE_/g)].length, 129);
    assert.throws(() => emitDialoguePersistence(value), /PERSISTENCE_DECLARATION_LIMIT/);
    const script = new ScriptDefinition({ name: 'large', db }); script.root = new DialogNode('root', 'Hello', 0);
    for (const adapted of [dialogueFromScript(script), dialogueFromGenerator(visual.state, 'large', scope)]) {
      assert.equal(adapted.ir, null);
      assert.ok(adapted.diagnostics.some(d => d.code === 'PERSISTENCE_DECLARATION_LIMIT' && d.property === 'persistence.tables'));
    }
    assert.equal(decodeDialoguePersistence({ ...value, tables: value.tables.slice(0, 128) }).diagnostics.length, 0);
    assert.deepEqual(DIALOGUE_PERSISTENCE_LIMITS, { tables: 128, schema: 16384 });
    assert.equal(Object.isFrozen(DIALOGUE_PERSISTENCE_FEATURES), true);
    assert.equal(Object.isFrozen(DIALOGUE_PERSISTENCE_LIMITS), true);
  });

  it('canonicalizes ordering, snapshots independent data and keeps project/module identity explicit', () => {
    const original: DialoguePersistence = { ...declaration(), features: [...DIALOGUE_PERSISTENCE_FEATURES],
      tables: [{ name: 'z', columns: 'id INTEGER' }, { name: 'a', columns: 'id INTEGER' }] };
    const reversed = { ...original, tables: [...original.tables].reverse(), features: [...original.features].reverse() };
    assert.deepEqual(decodeDialoguePersistence(original), decodeDialoguePersistence(reversed));
    assert.deepEqual(compileDialogue(input(original)), compileDialogue(input(reversed)));
    const decoded = decodeDialoguePersistence(original).persistence!;
    Reflect.set(original.scope, 'projectId', 'changed');
    Reflect.set(original.tables[0], 'columns', 'broken');
    assert.deepEqual(decoded.scope, scope);
    assert.equal(decoded.tables[1].columns, '"ID" INTEGER');
    const db = new HsqlState(scope).defineTable('z', { id: 'INTEGER' }).defineTable('a', { id: 'INTEGER' });
    const first = db.declaration(); Reflect.set(first.scope, 'moduleId', 'other');
    Reflect.set(first.tables[0], 'columns', 'bad');
    assert.equal(db.declaration().scope.moduleId, 'npc');
    assert.equal(db.declaration().tables[0].columns, '"ID" INTEGER');
    assert.notEqual(compileDialogue(input()).lua, compileDialogue(input({ ...declaration(), scope: { ...scope, moduleId: 'second' } })).lua);
    assert.deepEqual(decodeDialoguePersistence({ ...declaration(), scope: { projectId: 'a'.repeat(48), moduleId: '0' } }).diagnostics, []);
  });

  it('collects only explicit visual features and refuses malformed declaration state', () => {
    const state = createState();
    assert.equal(dialoguePersistenceFromVisual(state, null), null);
    const sparse = { dbTables: new Map() };
    assert.equal(dialoguePersistenceFromVisual(sparse, undefined), null);
    const malformed = createState(); Reflect.set(malformed, 'usesHsqlMemory', 'true');
    assert.throws(() => dialoguePersistenceFromVisual(malformed, scope), /INVALID_PERSISTENCE_FEATURE_FLAG: usesHsqlMemory/);
    const active = createState(); active.usesHsqlMemory = true;
    for (const extra of ['driver', 'worldId', 'path']) {
      assert.throws(() => dialoguePersistenceFromVisual(active, { ...scope, [extra]: 'external' }), /UNSUPPORTED_PERSISTENCE_SCOPE_PROPERTY/);
    }
    assert.throws(() => dialoguePersistenceFromVisual(active, Object.assign([], scope)), /UNSUPPORTED_PERSISTENCE_SCOPE_PROPERTY/);
    for (const table of [null, false, [], 'table', {}, { cols: 0 }, { cols: 'id INTEGER', other: true }]) {
      state.dbTables.set('t', table);
      assert.throws(() => dialoguePersistenceFromVisual(state, scope), /INVALID_PERSISTENCE_TABLE_DECLARATION/);
    }
    state.dbTables.clear(); state.usesQuestEffects = true;
    const generator = createGenerator(); Object.assign(generator.state, state);
    generator.state.rootVar = 'root';
    generator.state.nodes.push({ varName: 'root', text: 'Hello', ms: 0, hook: null, choices: [], reactions: [] });
    const missingDependency = dialogueFromGenerator(generator.state, 'dependency', scope);
    assert.ok(missingDependency.diagnostics.some(d => d.code === 'PERSISTENCE_DEPENDENCY_REQUIRED' && d.property === 'persistence.features'));
    generator.state.dbTables.set('invalid', { cols: '' }); generator.state.usesQuestTable = true;
    assert.ok(dialogueFromGenerator(generator.state, 'schema', scope).diagnostics.some(d => d.property === 'persistence.tables.0'));
    assert.throws(() => lowerGeneratorState(generator.state, 'schema', scope), /INVALID_SQL_SCHEMA/);
    generator.state.dbTables.clear(); generator.state.usesQuestEffects = false; generator.state.usesQuestTable = false;
    assert.equal(dialogueFromGenerator(generator.state, 'empty', scope).ir!.persistence, undefined);
  });

  it('retains independent byte oracles from the preceding qualified API and visual emitters', () => {
    // Captured from commit 7383633, not computed from the new shared backend.
    const apiHashes = [
      '294a4664458cfa4b7f4062901466309822644a6d9f9016486eeea8c1987581a1',
      '827f65259186702a219e05907e005790ef5eae8373229645287293803b1768be',
      '0d84d2a17f3dcb59d3c48573ff6cd5dbe2f6e5c1e4e37a1aaf5e7cf8bd9e1b19',
      'bb702510972a0362203cea48381ba32a2d252696ba798732d5cbd5d144f39047',
      '52ba27cd088dff57165b7ae400c4db442f6a251abdedd6ead9a2abbd12904c53',
      'ec2d80a36e03e447699e313d73801c452e8b43d7e486d349735fb6de01c1a114',
      'a337b9fa17e6b9d9a370e645e6296f7962c2ef47808a04e259736fbaf3bdf60f',
      'ffdcc8923c9526c8e2fd1729a728cae2fdf460771da2d4e4f89692cc7a2900b2',
    ];
    const hash = (source: string) => createHash('sha256').update(source).digest('hex');
    for (let flags = 0; flags < 8; flags++) {
      const db = new HsqlState(scope).defineTable('z_last', { player: 'VARCHAR(255) PRIMARY KEY', value: 'INTEGER' })
        .defineTable('a_first', { player: 'VARCHAR(255) PRIMARY KEY', value: 'INTEGER' });
      if (flags & 1) db.questStartHook('quest');
      if (flags & 2) db.enablePaidActivations();
      if (flags & 4) db.dailyRewardHook('daily', 3);
      assert.equal(hash(db.emitInit()), apiHashes[flags], 'API feature combination ' + flags);
      assert.deepEqual(decodeDialoguePersistence(db.declaration()).diagnostics, []);
    }
    const selections = [[], ['usesHsqlMemory'], ['usesQuestTable'], ['usesQuestTable', 'usesQuestEffects'], ['usesReputation'],
      ['usesCooldowns'], ['usesShopStock'], ['usesShopStock', 'usesStockPurchases'], ['usesPaidActivations'], ['usesWorldState'],
      // Frozen preceding-prefix oracle: the new daily-reward flag is covered
      // by its own action tests, not silently added to this historical corpus.
      ['usesHsqlMemory', 'usesQuestTable', 'usesQuestEffects', 'usesReputation', 'usesCooldowns',
        'usesShopStock', 'usesStockPurchases', 'usesPaidActivations', 'usesWorldState']];
    const hashes = [
      'cf73fd7b1fb3b85cc75ad4fc9f7a192dd1a108fd8f6c79f0a219c0c5cba4530e',
      '6afebb082e1ce468d1e4335a511c903e95b5e56b041ec8d52d650cef1834df9a',
      'bba6f2aebba9a6dcaa1125178c1146fccefc0793342aa7b1b3a4450085aa0a5a',
      '02627573f71d966cb345c64f28962858ef4c283f1a37435a2f413ec8b84c38a1',
      '03ac6473d5f292f9042f27b4b487a550809850da6946211153c6d11d382c72ec',
      'f8e7a597126c373ac9276687ad2b9336428684c23663064795b38e9bc4cf330c',
      '9f2d42b7cf4f29d971f90c538be6b4da9df17158eb634830104570146a9a2044',
      '1806742bdb0f0ab3099f43151c4f8a2634123d999bc2a3353609a0ccfec9e42c',
      '9d05d37dc0ca4b66808351c489a9ee2acda0ff2de934289a7251521353583bf1',
      '02461e99147c27d0d849a80d243c6d0b114d68d76c93abc2f800303a895d555c',
      'ed826acbe723f46ec27e4cdaf2cc16f74115e2536dcced3b9635a6a758139d3d',
    ];
    for (const [i, flags] of selections.entries()) {
      const state = createState(); for (const flag of flags) Reflect.set(state, flag, true);
      state.dbTables.set('z_last', { cols: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' });
      state.dbTables.set('a_first', { cols: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' });
      assert.equal(hash(lowerGeneratorState(state, 'preserved', scope).prefix.slice(2).join('\n')), hashes[i], 'Visual feature selection ' + i);
    }
    const empty = createState(); empty.usesHsqlMemory = true;
    assert.deepEqual(lowerGeneratorState(empty, 'no-custom-tables', scope).prefix.slice(2),
      emitDialoguePersistence({ ...declaration(), tables: [], features: ['memory'] }, 'visual'));
  });

  it('preserves declarations through real Blockly JSON save/reload and canonical API parity', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
        { type: 'npc_greeting', fields: { TEXT: 'Hello', PROJECT_ID: 'shared', MODULE_ID: 'npc' } },
        { type: 'npc_sqlite_table', fields: { TABLE: 'visits', COLS: declaration().tables[0].columns } },
      ] } }, workspace);
      const initial = compileWorkspace(workspace, 'workspace');
      const before = dialogueFromGenerator(initial.state, 'workspace', scope);
      assert.deepEqual(before.diagnostics, []);
      const saved = Blockly.serialization.workspaces.save(workspace);
      workspace.clear(); Blockly.serialization.workspaces.load(saved, workspace);
      assert.deepEqual(dialogueFromGenerator(compileWorkspace(workspace, 'workspace').state, 'workspace', scope), before);
      const api = new ScriptDefinition({ name: 'workspace', db: new HsqlState(scope)
        .defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', n: 'INTEGER DEFAULT 0' }) });
      const node = before.ir!.nodes[0]; api.root = new DialogNode(node.id, node.text, node.duration);
      assert.deepEqual(dialogueFromScript(api), before);
      const compiled = compileDialogue(before.ir!);
      assert.deepEqual(compiled, compileDialogue(dialogueFromScript(api).ir!));
      const textSpan = compiled.sourceMap.find(span => span.property === 'text')!;
      assert.match(compiled.lua!.split('\n')[textSpan.start.line - 1], /Hello/);
    } finally { workspace.dispose(); }
  });

  it('strictly checks public declarations and prohibits database source/path/driver overrides', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-persistence-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'persistence.mts');
      writeFileSync(path, `import {decodeDialoguePersistence,compileDialogue,type DialoguePersistence,type DialogueIR} from ${JSON.stringify(join(root, 'src/index.js'))};
        const declaration: DialoguePersistence = ${JSON.stringify(declaration())};
        const project: DialogueIR = ${JSON.stringify(input())};
        compileDialogue(project); decodeDialoguePersistence(declaration);
        // @ts-expect-error no SQLite profile
        const profile: DialoguePersistence['profile'] = 'sqlite';
        // @ts-expect-error unsupported features cannot masquerade as qualified capabilities
        const features: DialoguePersistence['features'] = ['future'];
        // @ts-expect-error filesystem path is selected by the installed world runtime
        const path: DialoguePersistence = {...declaration,path:'/other-world'};
        // @ts-expect-error no external driver override
        const driver: DialoguePersistence = {...declaration,driver:'other.Driver'};
        // @ts-expect-error raw SQL source is not a declarative table schema
        const source: DialoguePersistence = {...declaration,source:'DROP TABLE x'};
        // @ts-expect-error the bounded public decoder has no caller-supplied limit bypass
        decodeDialoguePersistence(declaration,Infinity);
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 20000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('executes canonical persistence on actual HSQLDB/native players and detects a wrong module-scope contract', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-persistence-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const sources = ['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativeEconomyFixture.java',
        'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/GeneratedLuaTextFixture.java'];
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...sources.map(source => join(root, source))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const db = new HsqlState(scope).defineTable('probe', { player: 'VARCHAR(255) PRIMARY KEY',
        value: 'INTEGER', enabled: 'BOOLEAN', note: 'TEXT' });
      const probe: DialoguePersistence = { ...db.declaration(), features: ['memory'] };
      const project: DialogueIR = { ...input(probe), nodes: [
        { ...input().nodes[0], customEffect: { name: 'writeState', parameters: [], body: [
          'local player = _playerKey(dialogObject)', ...db.linesSet('probe', 'value', '0', 'player'),
          ...db.linesSet('probe', 'enabled', 'false', 'player'), ...db.linesSet('probe', 'note', 'nil', 'player'),
          `assert(${db.exprGet('probe', 'value', 'player', 'error("zero lost")')} == 0)`,
          `assert(${db.exprGet('probe', 'enabled', 'player', 'error("false lost")')} == false)`,
          `assert(${db.exprGet('probe', 'note', 'player', '"fallback"')} == "fallback")`,
          ...db.linesSet('probe', 'note', luaStringLiteral('quote " and 漢'), 'player'),
          '_memSet(player, "seen", _moduleId)', 'return 0',
        ], contract: { effects: [{ resource: 'persistence', scope: 'player', access: 'write' }],
          capabilities: ['persistence.hsqldb-world.v1'], completion: 'return-only', retry: 'never',
          results: [{ code: 0, meaning: 'written', classification: 'success' }] } }, reactions: [{ code: 0, target: 'done' }] },
        { id: 'done', kind: 'text', text: 'Saved', duration: 0, choices: [] },
      ] };
      // Only world selection and URL are doubled; JDBC, typed values, PlayerState and graph factories are real.
      const output = compileDialogue(project);
      assert.deepEqual(output.diagnostics, []);
      const source = output.lua!
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "SYNTHETIC" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:canonical_persistence"');
      const suffix = `
local function perform(ai)
  local bindings=luajava.newInstance("javax.script.SimpleBindings")
  for name,value in pairs(_G) do if type(value)=="function" then bindings:put(name,value) end end
  local graph=create(ai,bindings)
  local T=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
  local action=graph:getFromState():getStateData():getOutput(T.NEXT,0):getStateData():getOutput(T.NEXT,0)
  luajava.bindClass("GeneratedLuaTextFixture"):enterAndAssert(action,ai,0)
end
return {perform=perform,key=_playerKey,read=function(player) return _dbGet("SELECT value FROM probe WHERE player=?",player) end,
  memory=function(player,module) return _dbGet("SELECT v FROM npc_memory WHERE player=? AND k=?",player,module..":seen") end,
  note=function(player) return _dbGet("SELECT note FROM probe WHERE player=?",player) end,
  close=function() _dbExec("SHUTDOWN") end}
`;
      const assertions = `
local first=assert(load(${luaStringLiteral(source + suffix)}))()
local alice,bob=first.key(native),first.key(nativeOther)
first.perform(native)
assert(first.read(alice)==0 and first.read(bob)==nil,"player rows crossed")
assert(first.note(alice)==${luaStringLiteral('quote " and 漢')})
assert(first.memory(alice,"npc")=="npc","wrong module-scoped key")
assert(first.memory(bob,"npc")==nil,"other player memory changed")
local second=assert(load(${luaStringLiteral(source.replace('local _moduleId = "npc"', 'local _moduleId = "second"') + suffix)}))()
assert(second.read(alice)==0,"custom table must remain project-shared")
assert(second.memory(alice,"second")==nil,"module key leaked")
second.perform(nativeOther)
assert(second.memory(bob,"second")=="second" and second.memory(bob,"npc")==nil)
local other=assert(load(${luaStringLiteral(source.replace('local _projectId = "shared"', 'local _projectId = "other"') + suffix)}))()
assert(other.read(alice)==nil and other.read(bob)==nil,"project rows leaked")
assert(other.memory(alice,"npc")==nil,"project memory leaked")
other.perform(native)
assert(first.memory(alice,"npc")=="npc" and first.read(alice)==0,"other project changed original rows")
first.close()
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      for (const mutated of [false, true]) {
        const path = join(scratch, 'persistence.lua');
        const script = mutated ? assertions.replaceAll('return _moduleId ..', 'return tostring(123) ..') : assertions;
        if (mutated) assert.notEqual(script, assertions);
        writeFileSync(path, script);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, Number(mutated), result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), !mutated);
        if (mutated) assert.match(result.stderr, /wrong module-scoped key/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
