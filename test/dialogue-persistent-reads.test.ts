/** Typed persistent observations and independent native HSQLDB/condition controls. */
import assert from 'node:assert/strict';
import { decodeDialoguePersistentRead, compileDialoguePersistentRead, DIALOGUE_PERSISTENT_READS,
  validateDialoguePersistentReadPersistence, type DialoguePersistentRead } from '../src/core/DialoguePersistentReads.js';
import type { DialoguePersistence } from '../src/db/DialoguePersistence.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { compileDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { decodeDialogueCondition } from '../src/core/DialogueConditions.js';

const reads: DialoguePersistentRead[] = [
  { kind: 'memory-number', key: 'visits', defaultValue: 0.5 },
  { kind: 'memory-text', key: 'greeting', defaultValue: '' },
  { kind: 'memory-exists', key: 'seen' }, { kind: 'flag', flagName: 'delivered' },
  { kind: 'quest-status', questId: 'delivery' }, { kind: 'quest-step', questId: 'delivery' },
  { kind: 'reputation', npcId: 'guild' }, { kind: 'cooldown-active', actionId: 'daily' },
  { kind: 'cooldown-remaining', actionId: 'daily' }, { kind: 'stock', shopId: 'trader', typeId: 488 },
  { kind: 'world-number', key: 'weather', defaultValue: -0.25 },
  { kind: 'world-text', key: 'event', defaultValue: 'none' },
  { kind: 'table-number', table: 'visits', column: 'count', defaultValue: 0 },
  { kind: 'table-text', table: 'visits', column: 'name', defaultValue: '' },
  { kind: 'table-exists', table: 'visits' },
];
function declaration(): DialoguePersistence {
  return { profile: 'hsqldb-world/v1', scope: { projectId: 'guild', moduleId: 'npc' },
    features: ['memory', 'quests', 'reputation', 'cooldowns', 'stock', 'world-state'],
    tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, count DOUBLE, name LONGVARCHAR' }] };
}

describe('Typed persistent reads', () => {
  it('owns every read signature, explicit storage scope, type and feature requirement', () => {
    assert.deepEqual(Object.keys(DIALOGUE_PERSISTENT_READS), reads.map(read => read.kind));
    assert.equal(Object.isFrozen(DIALOGUE_PERSISTENT_READS), true);
    for (const read of reads) {
      const contract = DIALOGUE_PERSISTENT_READS[read.kind];
      assert.equal(contract.effect, 'none');
      assert.equal(contract.failurePolicy, 'raise-not-default');
      assert.equal(contract.execution, 'qualified-lua-storage');
      for (const layer of [contract, contract.signature, contract.features]) assert.equal(Object.isFrozen(layer), true);
      assert.deepEqual(Object.keys(contract.signature).sort(), Object.keys(read).filter(key => key !== 'kind').sort());
      assert.deepEqual(validateDialoguePersistentReadPersistence(read, declaration()), []);
    }
    assert.equal(DIALOGUE_PERSISTENT_READS.stock.scope, 'project-shop');
    assert.equal(DIALOGUE_PERSISTENT_READS.reputation.scope, 'player-npc-definition');
    assert.equal(DIALOGUE_PERSISTENT_READS['quest-step'].scope, 'player-module');
    assert.equal(DIALOGUE_PERSISTENT_READS['cooldown-active'].clock, 'native-wall-clock');
    assert.equal(DIALOGUE_PERSISTENT_READS['memory-exists'].clock, null);
  });

  it('decodes only complete snapshots, preserving false-equivalent scalars and normalizing SQL identifiers', () => {
    for (const read of reads) {
      const decoded = decodeDialoguePersistentRead(read);
      assert.deepEqual(decoded.diagnostics, []); assert.notEqual(decoded.read, read);
      const expected = read.kind.startsWith('table-') ? { ...read, table: 'VISITS', ...('column' in read ? { column: read.column.toUpperCase() } : {}) } : read;
      assert.deepEqual(decoded.read, expected);
      assert.deepEqual(compileDialoguePersistentRead(decoded.read!).diagnostics, []);
    }
    const text: DialoguePersistentRead = { kind: 'memory-text', key: 'a "quote"\n漢', defaultValue: 'false\n"zero"' };
    assert.deepEqual(decodeDialoguePersistentRead(text).read, text);
    assert.match(compileDialoguePersistentRead(text).lua!, /\\"quote\\"\\010漢/);
    const input = { kind: 'memory-number', key: 'key', defaultValue: 0 };
    const decoded = decodeDialoguePersistentRead(input); input.key = 'changed';
    assert.equal(decoded.read!.kind, 'memory-number'); assert.equal(Reflect.get(decoded.read!, 'key'), 'key');
  });

  it('rejects malformed, partial, executable and out-of-range declarations without coercion or partial success', () => {
    const refused = (value: unknown, code: string, property: string) => {
      const decoded = decodeDialoguePersistentRead(value); assert.equal(decoded.read, null);
      assert.ok(decoded.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(decoded));
    };
    for (const value of [null, undefined, [], false, 1, 'read()']) refused(value, 'EXPECTED_OBJECT', '');
    for (const kind of [null, 1, 'constructor', 'toString', 'future']) refused({ kind }, 'UNSUPPORTED_PERSISTENT_READ', 'kind');
    for (const read of reads) {
      refused({ ...read, source: 'read()' }, 'UNSUPPORTED_PROPERTY', 'source');
      for (const field of Object.keys(DIALOGUE_PERSISTENT_READS[read.kind].signature)) {
        const data = { ...read }; Reflect.deleteProperty(data, field);
        assert.equal(decodeDialoguePersistentRead(data).read, null, read.kind + '/' + field);
      }
    }
    for (const key of ['', 'a'.repeat(256), '漢'.repeat(86)]) refused({ kind: 'memory-exists', key }, 'INVALID_PERSISTENT_ARGUMENT', 'key');
    for (const key of [true, null, 1]) refused({ kind: 'memory-exists', key }, 'EXPECTED_STRING', 'key');
    refused({ kind: 'world-text', key: 'event', defaultValue: 'a'.repeat(65537) }, 'PERSISTENT_TEXT_LIMIT', 'defaultValue');
    for (const defaultValue of [NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      refused({ kind: 'memory-number', key: 'value', defaultValue }, 'INVALID_PERSISTENT_ARGUMENT', 'defaultValue');
    }
    refused({ kind: 'memory-number', key: 'value', defaultValue: '0' }, 'EXPECTED_NUMBER', 'defaultValue');
    for (const typeId of [0, 32768, 0.5, NaN]) refused({ kind: 'stock', shopId: 'shop', typeId }, 'INVALID_PERSISTENT_ARGUMENT', 'typeId');
    refused({ kind: 'stock', shopId: 'shop', typeId: '488' }, 'EXPECTED_NUMBER', 'typeId');
    for (const table of ['schema.table', 't; DROP TABLE x', '', 't'.repeat(129), true]) refused({ kind: 'table-exists', table }, 'INVALID_SQL_IDENTIFIER', 'table');
    refused({ kind: 'table-number', table: 'visits', column: 'x; select', defaultValue: 0 }, 'INVALID_SQL_IDENTIFIER', 'column');
    const bad = { ...reads[0] }; Reflect.set(bad, 'defaultValue', 'error("execute")');
    assert.deepEqual(compileDialoguePersistentRead(bad).lua, null);
    assert.deepEqual(compileDialoguePersistentRead(bad).capabilities, []);
  });

  it('emits explicit observed-value guards instead of silently hiding malformed stored data behind defaults', () => {
    for (const read of reads) {
      const compiled = compileDialoguePersistentRead(read);
      assert.deepEqual(compiled.diagnostics, []); assert.match(compiled.lua!, /^\(function\(\)/);
      assert.deepEqual(compileDialoguePersistentRead(read), compiled);
      assert.deepEqual(compiled.features, DIALOGUE_PERSISTENT_READS[read.kind].features);
      assert.equal(compiled.valueType, DIALOGUE_PERSISTENT_READS[read.kind].valueType);
      if (compiled.valueType === 'number') assert.match(compiled.lua!, /PERSISTENT_NUMBER_REQUIRED/);
      if (compiled.valueType === 'boolean') assert.match(compiled.lua!, /PERSISTENT_(?:BOOLEAN|FLAG)_REQUIRED/);
      if (compiled.valueType === 'text') assert.match(compiled.lua!, /PERSISTENT_TEXT_REQUIRED/);
    }
    const memory = compileDialoguePersistentRead(reads[0]).lua!;
    assert.match(memory, /_dbGet\("SELECT v FROM npc_memory WHERE player=\? AND k=\?", _playerKey\(dialogObject\), _moduleKey\("visits"\)\)/);
    assert.doesNotMatch(memory, /_memGetNumber/);
    assert.match(compileDialoguePersistentRead(reads[10]).lua!, /SELECT \\"VALUE\\" FROM npc_world_state WHERE \\"KEY\\"=\?/);
    assert.match(compileDialoguePersistentRead(reads[3]).lua!, /observed ~= "0" and observed ~= "1"/);
    assert.match(compileDialoguePersistentRead(reads[12]).lua!, /_dbGetPlayerValue\("VISITS", "COUNT", _playerKey\(dialogObject\), nil\)/);
  });

  it('blocks missing features, UTF-8 module-key overflow and undeclared or ambiguous custom-table identities', () => {
    const has = (read: DialoguePersistentRead, persistence: unknown, code: string, property: string) => {
      assert.ok(validateDialoguePersistentReadPersistence(read, persistence).some(d => d.code === code && d.property === property));
    };
    for (const value of [undefined, null]) has(reads[0], value, 'PERSISTENCE_REQUIRED', 'persistence');
    has(reads[0], { ...declaration(), profile: 'sqlite' }, 'UNSUPPORTED_PERSISTENCE_PROFILE', 'persistence.profile');
    const malformed = { ...reads[0] }; Reflect.set(malformed, 'key', 1);
    has(malformed, declaration(), 'EXPECTED_STRING', 'key');
    for (const read of reads) for (const feature of DIALOGUE_PERSISTENT_READS[read.kind].features) {
      const incomplete = declaration(); Reflect.set(incomplete, 'features', incomplete.features.filter(value => value !== feature));
      has(read, incomplete, 'PERSISTENCE_FEATURE_REQUIRED', 'persistence.features');
    }
    const read: DialoguePersistentRead = { kind: 'memory-exists', key: 'a'.repeat(252) };
    has(read, declaration(), 'PERSISTENCE_KEY_LIMIT', 'key');
    has({ kind: 'flag', flagName: '漢'.repeat(83) }, declaration(), 'PERSISTENCE_KEY_LIMIT', 'flagName');
    has({ kind: 'quest-status', questId: '漢'.repeat(84) }, declaration(), 'PERSISTENCE_KEY_LIMIT', 'questId');
    assert.deepEqual(validateDialoguePersistentReadPersistence({ kind: 'memory-exists', key: 'a'.repeat(251) }, declaration()), []);
    assert.deepEqual(validateDialoguePersistentReadPersistence({ kind: 'world-text', key: 'a'.repeat(255), defaultValue: '' }, declaration()), []);
    has(reads[12], { ...declaration(), tables: [] }, 'UNDECLARED_PERSISTENCE_TABLE', 'table');
    has({ kind: 'table-text', table: 'visits', column: 'unknown', defaultValue: '' }, declaration(), 'UNKNOWN_PERSISTENCE_COLUMN', 'column');
    for (const columns of ['value LONGVARCHAR', 'player VARCHAR(255), value LONGVARCHAR',
      'other VARCHAR(255) PRIMARY KEY, text LONGVARCHAR DEFAULT \'"PLAYER" VARCHAR(255) PRIMARY KEY\'']) {
      has({ kind: 'table-exists', table: 'visits' }, { ...declaration(), tables: [{ name: 'visits', columns }] }, 'PERSISTENT_PLAYER_KEY_REQUIRED', 'table');
    }
    for (const columns of ['player VARCHAR(255) UNIQUE, value DOUBLE', 'player VARCHAR(255), value DOUBLE, PRIMARY KEY(player)',
      'player VARCHAR(255) PRIMARY KEY, value DOUBLE DEFAULT 0', 'player VARCHAR(255) NOT NULL UNIQUE, value LONGVARCHAR DEFAULT \'comma, "PLAYER" DOUBLE\'']) {
      assert.deepEqual(validateDialoguePersistentReadPersistence({ kind: 'table-exists', table: 'visits' },
        { ...declaration(), tables: [{ name: 'visits', columns }] }), []);
    }
    has({ kind: 'table-exists', table: 'visits' }, { ...declaration(), tables: [{ name: 'visits',
      columns: 'player VARCHAR(255), other INTEGER, PRIMARY KEY(player,other)' }] }, 'PERSISTENT_PLAYER_KEY_REQUIRED', 'table');
  });

  it('executes all observations on actual HSQLDB/native players and rejects corrupt values and a wrong module-key contract', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-persistent-reads-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativePlayerSaveFixture.java',
          'test/runtime/java/NativeEconomyFixture.java'].map(path => join(root, path))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const expressions = reads.map(read => compileDialoguePersistentRead(read).lua!);
      const expected = [2.5, 'hello', true, false, 'active', 3, 15, true, 0, 3, -1.25, 'storm', 0, 'Alice', true];
      const conditions = reads.map((read, index) => decodeDialogueCondition({ kind: 'persistent', read,
        operator: index === 8 ? '>' : '==', value: expected[index] }).condition!);
      const ir: DialogueIR = { version: 1, name: 'observations', root: 'root', persistence: declaration(), nodes: [
        { id: 'root', kind: 'text', text: 'Root', duration: 0,
          choices: conditions.map((_, i) => ({ label: String(i), target: 'check_' + String(i).padStart(2, '0') })) },
        ...conditions.map((condition, i) => ({ id: 'check_' + String(i).padStart(2, '0'), kind: 'text' as const,
          text: 'Checking...', duration: 0, choices: [], condition, reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] })),
        { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] }, { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
      ] };
      const native = compileDialogue(ir); assert.deepEqual(native.diagnostics, []);
      const prefix = native.lua!
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "SYNTHETIC" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:prepared_reads"');
      const program = prefix + `
local alice,bob=_playerKey(native),_playerKey(nativeOther)
_memSet(alice,"visits",2.5)
_memSet(alice,"greeting","hello")
_dbExec("INSERT INTO npc_memory(player,k,v) VALUES(?,?,NULL)",alice,_moduleKey("seen"))
_flagSet(alice,"delivered",false)
_dbExec("INSERT INTO npc_quests(player,quest_id,status,step) VALUES(?,?,?,?)",alice,_moduleKey("delivery"),"active",3)
_repSet(alice,"guild",15)
_cooldownSet(alice,"daily",120000)
_stockSet("trader",488,3)
_worldSet("weather",-1.25)
_worldSet("event","storm")
_dbUpsert("VISITS","PLAYER",alice,"COUNT",0)
_dbUpsert("VISITS","PLAYER",alice,"NAME","Alice")
local graph=create(native,luajava.newInstance("javax.script.SimpleBindings"))
assert(graph:getMainState() ~= nil)
${conditions.map((_, i) => `assert(condition_entry_${i}(native)==0,"native predicate ${i} mismatch")`).join('\n')}
${[false,false,false,true,false,false,false,false,false,true,true,true,true,false,false].map((value, i) =>
  `assert(condition_entry_${i}(nativeOther)==${value ? 0 : -1},"native player isolation predicate ${i} mismatch")`).join('\n')}
dialogObject=native
assert(${expressions[0]}==2.5,"module memory read mismatch")
assert(${expressions[1]}=="hello")
assert(${expressions[2]}==true,"NULL value is not an absent memory row")
assert(${expressions[3]}==false)
assert(${expressions[4]}=="active" and ${expressions[5]}==3)
assert(${expressions[6]}==15)
assert(${expressions[7]}==true)
local remaining=${expressions[8]}
assert(remaining>0 and remaining<=120000)
assert(${expressions[9]}==3)
assert(${expressions[10]}==-1.25 and ${expressions[11]}=="storm")
assert(${expressions[12]}==0 and ${expressions[13]}=="Alice" and ${expressions[14]}==true)
dialogObject=nativeOther
assert(${expressions[0]}==0.5 and ${expressions[1]}=="" and ${expressions[2]}==false)
assert(${expressions[3]}==false and ${expressions[4]}=="none" and ${expressions[5]}==0)
assert(${expressions[6]}==0 and ${expressions[7]}==false and ${expressions[8]}==0)
assert(${expressions[9]}==3 and ${expressions[10]}==-1.25 and ${expressions[11]}=="storm")
assert(${expressions[12]}==0 and ${expressions[13]}=="" and ${expressions[14]}==false)
dialogObject=native
local function refuses(fn,code)
  local ok,err=pcall(fn)
  assert(not ok and tostring(err):find(code,1,true),"invalid read became a default or success: "..tostring(err))
end
_memSet(alice,"visits","not-a-number")
refuses(function() return ${expressions[0]} end,"PERSISTENT_NUMBER_REQUIRED")
_dbExec("UPDATE npc_memory SET v=NULL WHERE player=? AND k=?",alice,_moduleKey("visits"))
assert(${expressions[0]}==0.5,"SQL NULL did not use the explicit numeric default")
_worldSet("weather","not-a-number")
refuses(function() return ${expressions[10]} end,"PERSISTENT_NUMBER_REQUIRED")
refuses(function() return ${compileDialoguePersistentRead({kind:'table-number',table:'visits',column:'name',defaultValue:0}).lua} end,"PERSISTENT_NUMBER_REQUIRED")
_memSet(alice,"flag:delivered","false")
refuses(function() return ${expressions[3]} end,"PERSISTENT_FLAG_REQUIRED")
_dbExec("UPDATE npc_quests SET step=-1 WHERE player=? AND quest_id=?",alice,_moduleKey("delivery"))
refuses(function() return ${expressions[5]} end,"PERSISTENT_NUMBER_REQUIRED")
_dbExec("UPDATE npc_shop_stock SET quantity=-1 WHERE shop_id=? AND item_type=?","trader",488)
refuses(function() return ${expressions[9]} end,"PERSISTENT_NUMBER_REQUIRED")
local original=_cooldownActive
_cooldownActive=function() return 1 end
refuses(function() return ${expressions[7]} end,"PERSISTENT_BOOLEAN_REQUIRED")
_cooldownActive=original
-- Semantic transport fault: a corrupt native read must not become zero/false.
local originalDbGet=_dbGet
_dbGet=function() return "not-a-number" end
${[0,5,6,9,10,12].map(i => `refuses(function() return condition_entry_${i}(native) end,"PERSISTENT_NUMBER_REQUIRED")`).join('\n')}
_dbGet=originalDbGet
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const variants = [
        { source: program, status: 0, diagnostic: null },
        { source: program.replace(expressions[0], expressions[0].replace('_moduleKey("visits")', '_moduleKey("wrong")')), status: 1, diagnostic: /native predicate 0 mismatch/ },
      ];
      for (const variant of variants) {
        if (variant.status !== 0) assert.notEqual(variant.source, program);
        const path = join(scratch, 'reads.lua'); writeFileSync(path, variant.source);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, variant.status, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), variant.status === 0);
        if (variant.diagnostic) assert.match(result.stderr, variant.diagnostic);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
