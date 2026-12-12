/** Cross-check NPC Creator against the local SDKs using installed config and disposable SQL data. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDocument, tryOpenDocument } from '../../../StarMade-Decoder/dist/index.js';
import { HSQLManager, JDBCConnectionFactory } from '../../../StarMade-DB/dist/core/index.js';
import { compileDialogue, DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';
import { parseBlockCatalog } from '../../src/project/BlockCatalogParser.ts';

const configDir = '/srv/StarMade/data/config';
const java = '/opt/starmade-java/jre21/bin/java';
const driver = '/srv/StarMade/lib/hsqldb.jar';
const luaJ = '/srv/StarMade/lib/luaj-jse-3.0.jar';

test('Decoder and NPC Creator agree on installed catalogue IDs, names and authored flags', async () => {
  const paths = ['BlockConfig.xml', 'BlockTypes.properties'].map(name => join(configDir, name));
  const inputs = await Promise.all(paths.map(path => readFile(path)));
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const items = parseBlockCatalog(utf8.decode(inputs[0]), utf8.decode(inputs[1]));
  // Use the installed properties independently of the NPC Creator parser.
  const mappings = new Map(utf8.decode(inputs[1]).trim().split(/\r?\n/).map(line => {
    const [key, id] = line.split('=');
    return [key, Number(id)];
  }));
  const options = { format: 'block-config', blockTypes: mappings, maxInputBytes: 16 * 1024 * 1024 };
  const { document } = openDocument(inputs[0], options);
  const present = items.filter(item => item.status !== 'removed');
  assert.equal(document.size, present.length);
  assert.ok(present.length > 1000);
  assert.ok(items.some(item => item.status === 'removed'));
  for (const item of present) {
    const block = document.getByTypeName(item.key);
    assert.ok(block, item.key);
    assert.equal(block.id, item.typeId, item.key);
    assert.equal(block.name, item.name, item.key);
    if (item.status !== 'unknown') assert.equal(block.isDeprecated, item.status === 'deprecated', item.key);
    if (item.inShop !== null) assert.equal(block.inShop, item.inShop, item.key);
  }
  for (const item of items.filter(item => item.status === 'removed')) {
    assert.equal(document.getById(item.typeId), undefined, item.key);
  }
  const error = tryOpenDocument(inputs[0], { ...options, maxInputBytes: 1 });
  assert.equal(error.ok, false);
  assert.equal(error.diagnostic.code, 'E_LIMIT');
  assert.deepEqual(await Promise.all(paths.map(path => readFile(path))), inputs);
  console.log(`Compared ${present.length} populated and ${items.length - present.length} removed catalogue IDs`);
});

const fixtureScript = `
local bind = luajava.bindClass
luajava.bindClass = function(name)
  if name == "org.schema.game.server.data.ServerConfig" then
    return { WORLD = { getCurrentState = function() return "sdk_interop" end } }
  end
  return bind(name)
end
`;

const exercise = `
local function actor(name)
  local player = {
    getName = function() return name end,
    getUniqueIdentifier = function() return "ENTITY_PLAYERSTATE_" .. name end,
  }
  return { getEntity = function() return player end }
end
assert(__npc_result_1(actor("Alice")) == 0)
assert(__npc_result_2(actor("Bob")) == 0)
local ok, failure = pcall(_dbTransaction, function()
  _memSet("ENTITY_PLAYERSTATE_Alice", "visits", "rollback")
  _memSet("ENTITY_PLAYERSTATE_Charlie", "visits", "rollback")
  error("SDK_FIXTURE_ROLLBACK", 0)
end)
assert(not ok and tostring(failure):find("SDK_FIXTURE_ROLLBACK", 1, true))
_dbExec("SHUTDOWN")
print("NPC_SDK_WRITER_COMPLETE")
`;

test('StarMade-DB reads durable NPC rows after independent LuaJ writes and rollback', { timeout: 120000 }, async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'npcc-sdk-interop-'));
  const world = join(scratch, 'server-database', 'sdk_interop');
  const base = join(world, 'npc_data', 'npc_state');
  const factory = new JDBCConnectionFactory();
  try {
    await mkdir(join(world, 'npc_data'), { recursive: true });
    for (const [projectId, options] of [['sdk_scalar', {}], ['sdk_batch', DIALOGUE_SQL_READ_BATCH_OPTIONS]]) {
      const compiled = compileDialogue({ version: 1, name: 'SDK interop', root: 'alice',
        persistence: { profile: 'hsqldb-world/v1', scope: { projectId, moduleId: 'main' }, tables: [], features: ['memory'] },
        nodes: [
          { id: 'alice', kind: 'text', text: 'Alice', duration: 0, choices: [],
            action: { kind: 'memory-set', key: 'visits', value: 'Café' }, reactions: [{ code: 0, target: 'bob' }] },
          { id: 'bob', kind: 'text', text: 'Bob', duration: 0, choices: [],
            action: { kind: 'memory-set', key: 'visits', value: '0' }, reactions: [{ code: 0, target: 'done' }] },
          { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
        ],
      }, {}, options);
      assert.deepEqual(compiled.diagnostics, []);
      assert.ok(compiled.lua);
      assert.equal(compiled.lua.includes('NPCC_JDBC_READ_BATCH_V1'), projectId === 'sdk_batch');
      const path = join(scratch, `${projectId}.lua`);
      await writeFile(path, fixtureScript + compiled.lua + exercise);
      const result = execFileSync(java, ['-cp', `${luaJ}:${driver}`, 'lua', path],
        { cwd: scratch, encoding: 'utf8', timeout: 30000 });
      assert.match(result, /^NPC_SDK_WRITER_COMPLETE$/m);
    }

    const manager = new HSQLManager({ starmadeDir: scratch, worldName: 'sdk_interop',
      logging: { level: 'error', enableConsole: false, enableFile: false } });
    try {
      await factory.initialize(manager);
    } finally {
      await manager.destroy();
    }
    const connection = await factory.createConnection({
      url: `jdbc:hsqldb:file:${base};ifexists=true;readonly=true;shutdown=true`,
      timeoutMs: 30000, autoCommit: true, readOnly: true, poolConfig: { minpoolsize: 1, maxpoolsize: 1 },
    });
    try {
      const identity = await connection.execute('SELECT PROFILE FROM PUBLIC.NPC_CREATOR_IDENTITY_CONTRACT');
      assert.deepEqual(identity.rows, [['playerstate-name/v1']]);
      for (const schema of ['NPC_P_SDK_SCALAR', 'NPC_P_SDK_BATCH']) {
        const project = await connection.execute(`SELECT VERSION, PROJECT_ID FROM ${schema}.NPC_CREATOR_SCHEMA`);
        assert.deepEqual(project.rows, [[1, schema.slice('NPC_P_'.length).toLowerCase()]]);
        const sql = `SELECT PLAYER, K, V FROM ${schema}.NPC_MEMORY ORDER BY PLAYER`;
        const expected = [['ENTITY_PLAYERSTATE_Alice', 'main:visits', 'Café'], ['ENTITY_PLAYERSTATE_Bob', 'main:visits', '0']];
        assert.deepEqual((await connection.execute(sql)).rows, expected);
        assert.deepEqual((await connection.execute(sql, [], { batchRows: true })).rows, expected);
        await assert.rejects(connection.execute(`DELETE FROM ${schema}.NPC_MEMORY`), /read.only/i);
      }
    } finally {
      await connection.close();
    }
  } finally {
    try {
      await factory.destroy();
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
});
