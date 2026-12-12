/** Typed compiler-owned SQL batches, independent native data/cleanup oracles. */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { emitJdbcRuntime } from '../src/db/JdbcRuntime.js';
import { emitDialoguePersistence } from '../src/db/DialoguePersistence.js';
import { luaStringLiteral } from '../src/emitter/LuaText.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { EFFECT_JOURNAL_SCHEMAS, QUEST_EFFECT_SCHEMAS } from '../src/db/SqlSchema.js';
import { compileDialogue, DIALOGUE_SQL_READ_BATCH_OPTIONS, type DialogueIR } from '../src/index.js';
import { projectFromDialogue, compileProjectDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { compileProjectPreview } from '../ui/src/projectPreviewCompile.js';
import { createProjectEditor } from '../ui/src/projectEditor.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectStore } from '../ui/src/projectStore.js';
import { validateHookDefinition } from '../src/core/HookContract.js';
import { DIALOGUE_PERSISTENCE_FEATURES } from '../src/db/DialoguePersistence.js';

const profileInput = (): DialogueIR => ({ version: 1, name: 'profiles', root: 'write', persistence: {
  profile: 'hsqldb-world/v1', scope: { projectId: 'profiles', moduleId: 'main' }, tables: [], features: ['memory'],
}, nodes: [
  { id: 'write', kind: 'text', text: 'Write', duration: 0, choices: [], action: { kind: 'memory-set', key: 'visits', value: 1 }, reactions: [{ code: 0, target: 'done' }] },
  { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
] });

describe('Compiler-owned typed JDBC read batches', function () {
  this.timeout(120000);
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-jdbc-batch-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/*';
  const java = '/opt/starmade-java/jre21/bin/java';
  let sequence = 0;
  before(() => {
    const fixture = fileURLToPath(new URL('./runtime/java/GeneratedLuaTextFixture.java', import.meta.url));
    const native = fileURLToPath(new URL('./contracts/java/NativeHookFixture.java', import.meta.url));
    const result = spawnSync('/usr/bin/java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '--source', '21', '--target', '21',
      '--system', '/opt/starmade-java/jre21', '-cp', installed, '-d', scratch, native, fixture], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
  });
  after(() => rmSync(scratch, { recursive: true, force: true }));
  const run = (source: string, expected = 0, diagnostic = 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE') => {
    const path = join(scratch, 'case-' + ++sequence + '.lua'); writeFileSync(path, source);
    const result = spawnSync(java, ['-ea', '-Xmx512m', '-cp', scratch + ':' + installed, 'GeneratedLuaTextFixture', path],
      { cwd: scratch, encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.error, undefined); assert.equal(result.status, expected, result.stdout + result.stderr);
    assert.ok((result.stdout + result.stderr).includes(diagnostic), result.stdout + result.stderr);
    if (expected !== 0) assert.ok(!result.stdout.includes('GENERATED_LUA_TEXT_FIXTURE_COMPLETE'));
  };
  const completion = '\nreturn {{native:format("batch-ok"),"batch-ok"}}';
  it('reserves every owned persistence local against custom hook replacement in both compiler profiles', () => {
    const declaration = { profile: 'hsqldb-world/v1' as const, scope: { projectId: 'namespace', moduleId: 'main' }, tables: [], features: DIALOGUE_PERSISTENCE_FEATURES };
    const source = emitDialoguePersistence(declaration).join('\n');
    const locals = [...new Set([...source.matchAll(/\blocal\s+(?:function\s+)?(_[A-Za-z0-9_]+)/g)].map(match => match[1]))];
    assert.ok(locals.length > 70);
    for (const name of locals) assert.throws(() => validateHookDefinition({ funcName: name, body: ['return 0'] }), /reserved/, name);
    for (const name of ['_dbReadValue', '_dbOperation', '_dbGetRow', '_dbGetRows', '_dbExec', '_dbGet', '_dbSchema', '_memSet']) {
      const original = profileInput();
      const input: DialogueIR = { ...original, nodes: original.nodes.map(node => node.id === 'write' ? { ...node, action: undefined,
        customEffect: { name, body: ['return 0'], parameters: [], contract: { effects: [], capabilities: [],
          results: [{ code: 0, meaning: 'finished', classification: 'success' }], completion: 'return-only', retry: 'never' } } } : node) };
      for (const options of [{}, DIALOGUE_SQL_READ_BATCH_OPTIONS]) {
        const blocked = compileDialogue(input, {}, options);
        assert.equal(blocked.lua, null, name); assert.deepEqual(blocked.sourceMap, []);
        assert.ok(blocked.diagnostics.some(issue => issue.code === 'INVALID_CUSTOM_EFFECT' && issue.nodeId === 'write' && issue.property === 'customEffect.name'), JSON.stringify(blocked.diagnostics));
      }
    }
    validateHookDefinition({ funcName: '_ownedApplicationCallback', body: ['return 0'] });
    // A native data oracle qualifies the tripwire itself: bypassing compiler
    // admission must really lose the write, not only trigger a naming warning.
    const prefix = emitDialoguePersistence(profileInput().persistence!).join('\n')
      .replace(/local _ServerConfig[^\n]+/, 'local _ServerConfig={WORLD={getCurrentState=function() return "fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl="jdbc:hsqldb:mem:namespace_control;shutdown=false;hsqldb.write_delay=false"');
    const verify = `
_memSet("ENTITY_PLAYERSTATE_Alice","visits",7)
local verification=_DriverManager:getConnection(_npcDbUrl,"SA","")
verification:setSchema("NPC_P_PROFILES")
local statement=verification:createStatement()
local result=statement:executeQuery("SELECT COUNT(*) FROM npc_memory")
assert(result:next()); local count=result:getInt(1)
result:close(); statement:close(); verification:close()
assert(count==1,"PRIVATE_RUNTIME_SHADOW_DROPPED_SQL_WRITE")
_dbExec("SHUTDOWN")${completion}`;
    run(prefix + verify);
    for (const name of ['_dbOperation', '_dbExec', '_dbRun', '_memSet']) {
      run(prefix + '\nfunction ' + name + '(...) return 0 end\n' + verify, 1, 'PRIVATE_RUNTIME_SHADOW_DROPPED_SQL_WRITE');
    }
  });
  it('selects SQL lowering explicitly without changing default canonical bytes, business input or source-map ownership', async () => {
    const ir = profileInput(), before = JSON.stringify(ir);
    const legacy = compileDialogue(ir), optimized = compileDialogue(ir, {}, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    assert.deepEqual(legacy.diagnostics, []); assert.deepEqual(optimized.diagnostics, []);
    assert.doesNotMatch(legacy.lua!, /NPCC_JDBC_READ_BATCH_V1/); assert.match(optimized.lua!, /NPCC_JDBC_READ_BATCH_V1/);
    assert.deepEqual(compileDialogue(ir, {}, { sqlReads: 'scalar/v1' }), legacy);
    assert.equal(legacy.lua!.replace(emitDialoguePersistence(ir.persistence!, 'canonical', false).join('\n'),
      emitDialoguePersistence(ir.persistence!).join('\n')), optimized.lua);
    const shift = optimized.lua!.split('\n').length - legacy.lua!.split('\n').length;
    assert.ok(shift > 0);
    assert.deepEqual(optimized.sourceMap, legacy.sourceMap.map(span => ({ ...span, line: span.line + shift,
      start: { ...span.start, line: span.start.line + shift }, end: { ...span.end, line: span.end.line + shift } })));
    for (const sqlReads of ['', 'future', true, null, 1]) {
      const bad = compileDialogue(ir, {}, { sqlReads: Reflect.get({ sqlReads }, 'sqlReads') });
      assert.equal(bad.lua, null); assert.deepEqual(bad.sourceMap, []); assert.deepEqual(bad.declarationSourceMap, []);
      assert.deepEqual(bad.diagnostics, [{ severity: 'error', code: 'UNSUPPORTED_SQL_READ_PROFILE', nodeId: null, property: 'compilation.sqlReads' }]);
    }
    assert.equal(JSON.stringify(ir), before); assert.ok(Object.isFrozen(DIALOGUE_SQL_READ_BATCH_OPTIONS));
    let id = 0;
    const project = projectFromDialogue(ir, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'profile-' + ++id);
    const dialogue = project.semantics.dialogues[0].id, raw = serializeNpcProject(project);
    const ordinary = compileProjectDialogue(project, dialogue), batched = compileProjectDialogue(project, dialogue, undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    assert.doesNotMatch(ordinary.lua!, /NPCC_JDBC_READ_BATCH_V1/); assert.match(batched.lua!, /NPCC_JDBC_READ_BATCH_V1/);
    assert.equal(compileProjectPreview({ version: 1, revision: 1, project: raw, dialogueId: dialogue }).lua, batched.lua);
    const packed = compileProjectPackage(project, dialogue, undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    assert.deepEqual(packed.diagnostics, []); assert.equal(packed.package!.scripts[0].lua, batched.lua);
    const refused = compileProjectPackage(project, dialogue, undefined, { sqlReads: Reflect.get({ value: 'future' }, 'value') });
    assert.equal(refused.package, null); assert.ok(refused.diagnostics.some(issue => issue.code === 'UNSUPPORTED_SQL_READ_PROFILE'));
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const editor = createProjectEditor({ Blockly, workspace, targets: project.semantics.targets,
        store: createProjectStore(new IDBFactory()), allocate: () => 'view-' + ++id });
      await editor.open(raw, dialogue); assert.equal(editor.compile().lua, batched.lua);
    } finally { workspace.dispose(); }
    assert.equal(serializeNpcProject(project), raw);
  });
  it('opts into the same profile through IR/project/package CLI routes and rejects duplicate or validation flags before reads', async () => {
    let id = 0;
    const ir = profileInput(), project = projectFromDialogue(ir, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'cli-profile-' + ++id);
    const dialogue = project.semantics.dialogues[0].id;
    const execute = async (argv: string[], input: string) => {
      const output: string[] = [], errors: string[] = [], reads: string[] = [];
      const code = await runDialogueCli(argv, { readSource: async path => { reads.push(path); return input; },
        writeArtifact: async (path, data) => { assert.equal(path, 'new.lua'); output.push(data); }, stdout: async data => { output.push(data); }, stderr: async data => { errors.push(data); } });
      return { code, output, errors, reads };
    };
    for (const [argv, source, marker] of [
      [['compile', '-', '--batch-sql-reads'], JSON.stringify(ir), /NPCC_JDBC_READ_BATCH_V1/],
      [['compile', '-', '--batch-sql-reads', '--out', 'new.lua'], JSON.stringify(ir), /NPCC_JDBC_READ_BATCH_V1/],
      [['project-compile', '-', '--dialogue', dialogue, '--batch-sql-reads'], serializeNpcProject(project), /NPCC_JDBC_READ_BATCH_V1/],
      [['project-pack', '-', '--batch-sql-reads', '--dialogue', dialogue], serializeNpcProject(project), /NPCC_JDBC_READ_BATCH_V1/],
    ] as const) {
      const result = await execute([...argv], source); assert.equal(result.code, 0); assert.deepEqual(result.errors, []); assert.match(result.output[0], marker);
      const legacy = await execute(argv.filter(value => value !== '--batch-sql-reads'), source); assert.equal(legacy.code, 0); assert.doesNotMatch(legacy.output[0], marker);
    }
    for (const command of ['validate', 'project-validate', 'compile', 'project-compile', 'project-pack']) {
      const argv = [command, '-', '--batch-sql-reads'];
      if (!command.endsWith('validate')) argv.push('--batch-sql-reads');
      const denied = await execute(argv, 'must not read'); assert.equal(denied.code, 2); assert.deepEqual(denied.reads, []); assert.deepEqual(denied.output, []);
    }
    // Actual executable transport, not only the injected in-process CLI.
    const entry = fileURLToPath(new URL('../src/cli/main.ts', import.meta.url));
    const child = spawnSync(process.execPath, ['--import', 'tsx/esm', entry, 'compile', '-', '--batch-sql-reads', '--json'],
      { input: JSON.stringify(ir), encoding: 'utf8', timeout: 10000 });
    assert.equal(child.error, undefined); assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout), compileDialogue(ir, {}, DIALOGUE_SQL_READ_BATCH_OPTIONS));
  });
  it('emits an explicit canonical batch profile while retaining both frozen legacy presentations', () => {
    const value = { profile: 'hsqldb-world/v1' as const, scope: { projectId: 'batch', moduleId: 'main' }, tables: [], features: ['memory' as const] };
    const canonical = emitDialoguePersistence(value).join('\n');
    assert.match(canonical, /NPCC_JDBC_READ_BATCH_V1/); assert.match(canonical, /_dbGetRow\(/); assert.match(canonical, /_dbGetRows\(/);
    for (const mode of ['api', 'visual'] as const) assert.doesNotMatch(emitDialoguePersistence(value, mode).join('\n'), /NPCC_JDBC_READ_BATCH_V1|_dbGetRows/);
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    let source: string;
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting',
        fields: { TEXT: 'Root', PROJECT_ID: 'batch', MODULE_ID: 'main' }, inputs: { CHOICES: { block: { type: 'npc_choice',
          inputs: { ACTIONS: { block: { type: 'npc_memory_set', fields: { KEY: 'visits', VALUE: '1' } } } } } } } }] } }, workspace);
      const compiled = compileWorkspace(workspace, 'batch');
      source = createGenerator(compiled.state).emitLua('batch', value.scope);
    } finally { workspace.dispose(); }
    const current = parseLuaToBlocklyState(source); assert.deepEqual(current.npcImport.issues, []);
    const canonicalSource = source.replace(emitDialoguePersistence(value, 'visual').join('\n'), canonical);
    assert.notEqual(canonicalSource, source);
    assert.deepEqual(parseLuaToBlocklyState(canonicalSource).npcImport.issues, []);
    for (const [original, replacement] of [
      ['WHERE TABLE_SCHEM=\'PUBLIC\' AND TABLE_NAME IN', 'WHERE TABLE_SCHEM=\'PUBLIC\' OR TABLE_NAME IN'],
      ['contract[2] ~= 1', 'contract[2] ~= 2'],
      ['columns > 32', 'columns > 64'],
      ['if rs:wasNull() then return nil end', 'if false then return nil end'],
      ['local function _dbGetRows(sql, ...)', 'local function _unknownGetRows(sql, ...)'],
    ]) {
      const altered = canonicalSource.replace(original, replacement);
      assert.notEqual(altered, canonicalSource);
      assert.ok(parseLuaToBlocklyState(altered).npcImport.issues.length > 0, original);
    }
    assert.doesNotMatch(emitJdbcRuntime('open()'), /_dbGetRows/);
    assert.match(emitJdbcRuntime('open()', undefined, true), /_dbGetRows/);
  });
  it('preserves scalar/row/list types, SQL NULL holes, transactions and actual HSQLDB resource ownership', () => {
    const runtime = emitJdbcRuntime('manager:getConnection("jdbc:hsqldb:mem:typed_batch","SA","")', '"PUBLIC"', true);
    const source = `luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local manager=luajava.bindClass("java.sql.DriverManager")
${runtime}
_dbExec("CREATE TABLE typed_values (id INTEGER PRIMARY KEY, yes BOOLEAN, zero INTEGER, fraction DOUBLE, text LONGVARCHAR, absent INTEGER)")
_dbExec("INSERT INTO typed_values VALUES(?,?,?,?,?,?)",1,false,0,-1.25,"literal é|false",nil)
_dbExec("INSERT INTO typed_values VALUES(?,?,?,?,?,?)",2,true,-2,0.5,"",7)
local row=_dbGetRow("SELECT absent,yes,zero,fraction,text,id FROM typed_values WHERE id=?",1)
assert(row[1]==nil and row[2]==false and row[3]==0 and row[4]==-1.25 and row[5]=="literal é|false" and row[6]==1)
assert(_dbGetRow("SELECT id FROM typed_values WHERE id=99")==nil)
assert(#_dbGetRows("SELECT id FROM typed_values WHERE id=99")==0)
local rows=_dbGetRows("SELECT id,yes,text,absent FROM typed_values ORDER BY id")
assert(#rows==2 and rows[1][1]==1 and rows[1][2]==false and rows[1][4]==nil and rows[2][1]==2 and rows[2][2]==true and rows[2][3]=="" and rows[2][4]==7)
assert(_dbGet("SELECT yes FROM typed_values WHERE id=1")==false)
assert(_dbRun("row", "SELECT zero FROM typed_values WHERE id=1")==0,"legacy truthy query flag is scalar")
assert(_dbTransaction(function()
  _dbExec("UPDATE typed_values SET zero=9 WHERE id=1")
  assert(_dbGetRow("SELECT yes,zero FROM typed_values WHERE id=1")[2]==9)
  return #_dbGetRows("SELECT id FROM typed_values")
end)==2)
local ok=pcall(_dbTransaction,function() _dbExec("UPDATE typed_values SET zero=99 WHERE id=1"); _dbGetRows("SELECT missing FROM typed_values") end)
assert(not ok and _dbGetRow("SELECT zero FROM typed_values WHERE id=1")[1]==9)
rows[1][1]=999; assert(_dbGetRows("SELECT id FROM typed_values ORDER BY id")[1][1]==1,"rows are invocation-owned")
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
_dbExec("SHUTDOWN")${completion}`;
    run(source);
    const mutant = source.replace('if rs:wasNull() then return nil end', 'if false then return nil end');
    assert.notEqual(mutant, source); run(mutant, 1, 'LuaError');
  });
  it('closes every acquired resource on row/list failures, bounds malformed cursors and preserves primary errors', () => {
    const source = `local stage,closeFault,closed,index,types,values,nulls,columns,rows
local function step(name) if stage==name then error("fault:"..name,0) end end
local function resource(name) return {close=function() closed[#closed+1]=name; if closeFault==name or closeFault=="all" then error("close:"..name,0) end end} end
local function open()
  step("open"); local c,ps,rs=resource("connection"),resource("statement"),resource("result")
  c.setAutoCommit=function() step("autocommit") end; c.setSchema=function() step("schema") end
  c.prepareStatement=function() step("prepare"); return ps end
  ps.setString=function() step("bind") end
  ps.executeQuery=function() step("query"); return rs end
  rs.next=function() step("next"); index=index+1; if index==2 then step("next-row") end; return index<=rows end
  rs.getMetaData=function() step("metadata"); return {getColumnCount=function() step("columns"); return columns end,getColumnType=function(self,n) step("type"); return types[n] end} end
  for _,method in ipairs({"getBoolean","getDouble","getString"}) do rs[method]=function(self,n) step("value"); return values[n] end end
  rs.wasNull=function() step("null"); return nulls[index] end
  return c
end
${emitJdbcRuntime('open()', '"PUBLIC"', true)}
local function reset() stage,closeFault,closed,index,types,values,nulls,columns,rows="","",{},0,{4},{0},{false},1,2 end
for _,read in ipairs({_dbGetRow,_dbGetRows}) do
  for _,fault in ipairs({"open","autocommit","schema","prepare","bind","query","next","metadata","columns","type","value","null"}) do
    reset(); stage=fault; local ok,err=pcall(read,"SQL","bound")
    assert(not ok and tostring(err):find("fault:"..fault,1,true),tostring(err))
    local expected="result,statement,connection"
    if fault=="open" then expected="" elseif fault=="autocommit" or fault=="schema" or fault=="prepare" then expected="connection" elseif fault=="bind" or fault=="query" then expected="statement,connection" end
    assert(table.concat(closed,",")==expected,"cleanup:"..fault)
  end
  for _,fault in ipairs({"result","statement","connection","all"}) do
    reset(); closeFault=fault; local ok,err=pcall(read,"SQL")
    assert(not ok and tostring(err):find("close:",1,true)); assert(table.concat(closed,",")=="result,statement,connection")
  end
  reset(); stage,closeFault="value","all"; local ok,err=pcall(read,"SQL")
  assert(not ok and tostring(err):find("fault:value",1,true) and tostring(err):find("JDBC cleanup failed",1,true)); assert(#closed==3)
  for _,n in ipairs({0,-1,1.5,33,"1",false}) do reset(); columns=n; local ok,err=pcall(read,"SQL"); assert(not ok and tostring(err):find("INVALID_JDBC_ROW_COLUMNS",1,true) and #closed==3) end
end
reset(); stage="next-row"; local ok,err=pcall(_dbGetRows,"SQL"); assert(not ok and tostring(err):find("fault:next-row",1,true) and #closed==3)
reset(); rows=257; local ok,err=pcall(_dbGetRows,"SQL"); assert(not ok and tostring(err):find("JDBC_ROW_LIMIT",1,true) and #closed==3)
for _,kind in ipairs({16,-7,-6,5,4,-5,6,7,8,2,3,12}) do
  reset(); types={kind}; values={false}; if kind~=16 and kind~=-7 then values={0} end
  assert(_dbGetRow("SQL")[1]==values[1] and #closed==3)
end
for _,value in ipairs({0/0,math.huge,-math.huge,9007199254740992}) do reset(); values={value}; local ok,err=pcall(_dbGetRows,"SQL"); assert(not ok and tostring(err):find("UNSAFE_JDBC_NUMBER",1,true) and #closed==3) end
reset(); rows=0; assert(_dbGetRow("SQL")==nil and #closed==3)
reset(); rows=0; assert(#_dbGetRows("SQL")==0 and #closed==3)
reset(); rows=0; assert(_dbGet("SQL")==nil and #closed==3)
reset(); nulls={true,true}; local nullRows=_dbGetRows("SQL"); assert(#nullRows==2 and nullRows[1][1]==nil and nullRows[2][1]==nil and #closed==3)
${completion}`;
    run(source);
    const mutant = source.replace('resources[#resources + 1] = rs', '-- result deliberately leaked');
    assert.notEqual(mutant, source); run(mutant, 1, 'cleanup:next');
  });
  it('rechecks exact native identity/schema contracts and preserves nonempty legacy data on every reopen', () => {
    const value = { profile: 'hsqldb-world/v1' as const, scope: { projectId: 'batch_scope', moduleId: 'main' }, tables: [], features: ['memory' as const] };
    const prefix = emitDialoguePersistence(value).join('\n')
      .replace(/local _ServerConfig[^\n]+/, 'local _ServerConfig={WORLD={getCurrentState=function() return "fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl="jdbc:hsqldb:mem:batch_scope;shutdown=false;hsqldb.write_delay=false"');
    const opener = prefix + '\nreturn {get=_dbGet,exec=_dbExec,row=_dbGetRow,rows=_dbGetRows}';
    run(`local function open() return assert(load(${luaStringLiteral(opener)}))() end
local function refuses(code) local ok,err=pcall(open); assert(not ok and tostring(err):find(code,1,true),tostring(err)) end
local first=open(); first.exec("INSERT INTO npc_memory VALUES(?,?,?)","ENTITY_PLAYERSTATE_Alice","main:key","7")
assert(open().get("SELECT v FROM npc_memory")=="7")
for _,value in ipairs({"batch_scope ","BATCH_SCOPE","wrong"}) do first.exec("UPDATE npc_creator_schema SET project_id=?",value); refuses("UNSUPPORTED_PROJECT_SCHEMA"); assert(first.get("SELECT project_id FROM npc_creator_schema")==value) end
first.exec("UPDATE npc_creator_schema SET project_id='batch_scope',version=2"); refuses("UNSUPPORTED_PROJECT_SCHEMA")
first.exec("UPDATE npc_creator_schema SET version=1,id=2"); refuses("UNSUPPORTED_PROJECT_SCHEMA")
first.exec("INSERT INTO npc_creator_schema VALUES(1,1,'batch_scope')"); refuses("UNSUPPORTED_PROJECT_SCHEMA")
first.exec("DELETE FROM npc_creator_schema WHERE id=2"); assert(open().get("SELECT v FROM npc_memory")=="7")
first.exec("UPDATE PUBLIC.npc_creator_identity_contract SET profile='playerstate-name/v1 '"); refuses("UNSUPPORTED_PERSISTENCE_IDENTITY_PROFILE")
first.exec("UPDATE PUBLIC.npc_creator_identity_contract SET profile='playerstate-name/v1',id=2"); refuses("UNSUPPORTED_PERSISTENCE_IDENTITY_PROFILE")
first.exec("INSERT INTO PUBLIC.npc_creator_identity_contract VALUES(1,'playerstate-name/v1')"); refuses("UNSUPPORTED_PERSISTENCE_IDENTITY_PROFILE")
first.exec("DELETE FROM PUBLIC.npc_creator_identity_contract WHERE id=2")
first.exec("CREATE TABLE PUBLIC.npc_world_state (n INTEGER)"); assert(open().get("SELECT COUNT(*) FROM PUBLIC.npc_world_state")==0)
first.exec("INSERT INTO PUBLIC.npc_world_state VALUES(42)"); refuses("LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED")
assert(first.get("SELECT n FROM PUBLIC.npc_world_state")==42 and first.get("SELECT v FROM npc_memory")=="7")
first.exec("DELETE FROM PUBLIC.npc_world_state")
first.exec("DELETE FROM npc_creator_schema"); refuses("UNVERSIONED_PROJECT_SCHEMA")
assert(first.get("SELECT COUNT(*) FROM npc_creator_schema")==0 and first.get("SELECT v FROM npc_memory")=="7")
first.exec("DROP TABLE npc_creator_schema"); refuses("UNVERSIONED_PROJECT_SCHEMA")
assert(first.get("SELECT v FROM npc_memory")=="7")
first.exec("SHUTDOWN")${completion}`);
  });
  it('checks every legacy table at the canonical 128-custom-table bound, without cursor truncation', () => {
    const tables = Array.from({ length: 128 }, (_, index) => ({ name: 'CUSTOM_' + String(index).padStart(3, '0'), columns: 'n INTEGER' }));
    const legacy = ['npc_quests', 'npc_memory', 'npc_reputation', 'npc_cooldowns', 'npc_shop_stock', 'npc_world_state',
      ...Object.keys(EFFECT_JOURNAL_SCHEMAS), ...Object.keys(QUEST_EFFECT_SCHEMAS), ...tables.map(table => table.name)];
    assert.equal(new Set(legacy.map(name => name.toUpperCase())).size, 141);
    const prefix = emitDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'maximum', moduleId: 'main' }, tables, features: ['memory'] }).join('\n')
      .replace(/local _ServerConfig[^\n]+/, 'local _ServerConfig={WORLD={getCurrentState=function() return "fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl="jdbc:hsqldb:mem:maximum_batch;shutdown=false;hsqldb.write_delay=false"');
    run(`luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local manager=luajava.bindClass("java.sql.DriverManager")
${emitJdbcRuntime('manager:getConnection("jdbc:hsqldb:mem:maximum_batch;shutdown=false;hsqldb.write_delay=false","SA","")', '"PUBLIC"', true)}
${legacy.map(name => '_dbExec(' + luaStringLiteral('CREATE TABLE PUBLIC."' + name.toUpperCase() + '" (n INTEGER)') + ')').join('\n')}
assert(#_dbGetRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM='PUBLIC'")==141)
local function open() return assert(load(${luaStringLiteral(prefix + '\nreturn {get=_dbGet,exec=_dbExec}') }))() end
local current=open(); assert(current.get("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM='NPC_P_MAXIMUM'")==130)
_dbExec("INSERT INTO PUBLIC.CUSTOM_127 VALUES(42)")
local ok,err=pcall(open); assert(not ok and tostring(err):find("LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED: CUSTOM_127",1,true),tostring(err))
assert(_dbGet("SELECT n FROM PUBLIC.CUSTOM_127")==42)
_dbExec("DELETE FROM PUBLIC.CUSTOM_127"); assert(open().get("SELECT COUNT(*) FROM CUSTOM_127")==0)
_dbExec("SHUTDOWN")${completion}`);
  });
});
