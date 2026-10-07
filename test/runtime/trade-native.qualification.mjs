/** Composed project offers on installed LuaJ/HSQLDB/native hooks and effect methods, isolated API fixtures. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createNpcProject } from '../../src/project/NpcProject.ts';
import { appendProjectNpc } from '../../src/project/ProjectCreation.ts';
import { appendProjectService } from '../../src/project/ServiceCreation.ts';
import { attachProjectTradeOffer } from '../../src/project/TradeOffer.ts';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { luaStringLiteral } from '../../src/emitter/LuaText.ts';

function fixture() {
  let next = 0; const allocate = () => 'native-trade-' + ++next;
  let project = createNpcProject('Native trade', { engine: 'installed-fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, allocate);
  project = appendProjectService(project, { id: 'merchant', name: 'Trade', version: '1.0.0', service: 'merchant', keyScope: 'namespace',
    bindings: { shopId: 'ore', typeId: 424, count: 1, price: 25, cooldownId: 'wait', cooldownMs: 60000 } }).project;
  const rows = [];
  for (const moduleId of ['first', 'shared', 'isolated']) {
    const npc = appendProjectNpc(project, { name: moduleId, dialogueName: moduleId, text: 'Menu', scope: { projectId: 'trade_native', moduleId } }, allocate);
    project = npc.project;
    const namespaceRef = moduleId === 'shared' ? rows[0].namespaceRef : npc.namespaceId;
    project.semantics.dialogues.find(row => row.id === npc.dialogueId).namespaceRef = namespaceRef;
    const attached = attachProjectTradeOffer(project, { service: { name: moduleId, moduleRef: 'merchant', dialogueRef: npc.dialogueId, ownerNodeRef: project.semantics.dialogues.find(row => row.id === npc.dialogueId).rootNodeRef,
      namespaceRef, parameters: {}, label: 'Buy', text: 'Trade', results: { 0: 'Confirmed or recorded', 1: 'Refused without delivery' }, confirmationLabel: '', enablePersistence: true },
      condition: { kind: 'credits', operator: '>=', amount: 25 }, stock: { mode: 'initialize-if-missing', count: 1 }, refusal: { conditionText: 'Condition refused', choice: null } }, allocate);
    project = attached.project;
    // Distinct inert durations let the driver find the installed states without
    // reflection on private game fields or changing hook bodies/economy rules.
    for (const [id, duration] of [[attached.conditionNodeId, 11], [attached.stockNodeId, 12], [attached.nodeId, 13]]) project.semantics.nodes.find(row => row.id === id).duration = duration;
    rows.push({ dialogueId: npc.dialogueId, namespaceRef, shopId: attached.offer.stock.shopId });
  }
  assert.equal(rows[0].shopId, rows[1].shopId); assert.notEqual(rows[0].shopId, rows[2].shopId);
  const sources = rows.map(row => {
    const compiled = compileProjectPackage(project, row.dialogueId); assert.deepEqual(compiled.diagnostics, []);
    const source = compiled.package.scripts[0].lua.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "trade_fixture" end}}');
    const init = source.match(/function (_npc_store_stock_initialize_\d+)\(dialogObject\)/)[1];
    return source + `
local normalExec = _dbExec
local ownedBindings=luajava.newInstance("javax.script.SimpleBindings")
for name,value in pairs(_G) do if type(value)=="function" then ownedBindings:put(name,value) end end
return {create=create,bindings=ownedBindings,buy=_npc_stock_purchase,query=_dbGet,exec=_dbExec,key=_playerKey,stock=_stockGet,shop=${luaStringLiteral(row.shopId)},initialize=${init},
  failSql=function(enabled) if enabled then _dbExec=function() error("INJECTED_TRADE_SQL_FAILURE",0) end else _dbExec=normalExec end end}
`;
  });
  return sources;
}

test('structured offers retain exact native routes, SQL scopes, saved effects, replay and unresolved barriers', { timeout: 120000 }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-trade-native-')), installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const call = args => {
    const result = spawnSync('java', args, { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr); return result;
  };
  try {
    const paths = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeEconomyFixture.java', 'java/GeneratedLuaTextFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch, ...paths]);
    const sources = fixture();
    for (const mode of ['last-unit', 'zero-stock', 'condition-false', 'post-effect', 'storage-fault', 'namespace-sharing']) {
      const source = `
local mode=${luaStringLiteral(mode)}
local first,shared,isolated=${sources.map(source => 'assert(load(' + luaStringLiteral(source.replace('"trade_fixture"', luaStringLiteral('trade_fixture_' + mode))) + '))()').join(',')}
local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe=luajava.bindClass("GeneratedLuaTextFixture")
local function states(api,actor)
  local graph=api.create(actor,api.bindings)
  local visited=luajava.newInstance("java.util.IdentityHashMap")
  local pending,result={graph:getMainState()},{}
  while #pending>0 do
    local state=table.remove(pending)
    if not visited:containsKey(state) then
      visited:put(state,true)
      if state.getDurationInMs~=nil then result[state:getDurationInMs()]=state end
      local values=state:getStateData():getTransitions():values():iterator()
      while values:hasNext() do pending[#pending+1]=values:next() end
    end
  end
  assert(result[11] and result[12] and result[13],"native composed states missing")
  assert(result[11]:getStateData():getOutput(Transition.DIALOG_HOOK,0)==result[12],"condition pass route changed")
  assert(result[12]:getStateData():getOutput(Transition.DIALOG_HOOK,0)==result[13],"initializer route changed")
  return result
end
local function enter(state,actor,code) Probe:enterAndAssert(state,actor,code) end
local function refuses(callback,diagnostic)
  local ok,err=pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"expected raised "..diagnostic.."; "..tostring(err))
end
native:getEntity():setCredits(100);nativeOther:getEntity():setCredits(100)
local alice,bob=states(first,native),states(first,nativeOther)
if mode=="condition-false" then
  native:getEntity():setCredits(24);enter(alice[11],native,-1)
  assert(first.query("SELECT COUNT(*) FROM npc_shop_stock")==0 and first.query("SELECT COUNT(*) FROM npc_effect_operations")==0,"false condition prepared effects")
elseif mode=="storage-fault" then
  first.failSql(true);refuses(function() first.initialize(native) end,"INJECTED_TRADE_SQL_FAILURE");first.failSql(false)
  assert(first.query("SELECT COUNT(*) FROM npc_shop_stock")==0 and first.query("SELECT COUNT(*) FROM npc_effect_operations")==0,"SQL failure prepared effects")
elseif mode=="zero-stock" then
  first.exec("INSERT INTO npc_shop_stock(shop_id,item_type,quantity) VALUES(?,?,?)",first.shop,424,0)
  enter(alice[11],native,0);enter(alice[12],native,0);enter(alice[13],native,1)
  assert(first.stock(first.shop,424)==0,"initializer reset existing zero stock")
elseif mode=="post-effect" then
  enter(alice[11],native,0);enter(alice[12],native,0);native.boundary.failNotification=true
  -- Canonical wrapped callback is exercised directly for raised failures; native
  -- DialogTextEntryHook error termination is a separate engine lifecycle gate.
  refuses(function() first.buy(native,"ambiguous",first.shop,424,1,25,"",0) end,"PURCHASE_FAILED")
  assert(native:getEntity():getInventory():getOverallQuantity(424)==1 and native:getEntity():getCredits()==100,"ambiguous effect was refunded or repeated")
  native.boundary.failNotification=false
  refuses(function() first.buy(native,"ambiguous",first.shop,424,1,25,"",0) end,"PURCHASE_reconciliation_required")
  refuses(function() first.buy(native,"fresh",first.shop,424,1,25,"",0) end,"PURCHASE_busy")
  assert(first.query("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",first.key(native),"purchase:ambiguous")=="reconciliation_required")
  assert(first.query("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",first.key(native))==1 and first.stock(first.shop,424)==0)
  assert(native:getEntity():getInventory():getOverallQuantity(424)==1 and native:getEntity():getCredits()==100)
elseif mode=="namespace-sharing" then
  local same,outside=states(shared,nativeOther),states(isolated,nativeOther)
  enter(alice[11],native,0);enter(alice[12],native,0);enter(alice[13],native,0)
  enter(same[11],nativeOther,0);enter(same[12],nativeOther,0);enter(same[13],nativeOther,1)
  enter(outside[11],nativeOther,0);enter(outside[12],nativeOther,0);enter(outside[13],nativeOther,0)
  assert(native:getEntity():getCredits()==75 and nativeOther:getEntity():getCredits()==75)
  assert(first.stock(first.shop,424)==0 and isolated.stock(isolated.shop,424)==0)
else
  enter(alice[11],native,0);enter(alice[12],native,0);enter(alice[13],native,0);native:assertSaved(75,1)
  enter(alice[13],native,0);assert(native:getEntity():getCredits()==75 and native:getEntity():getInventory():getOverallQuantity(424)==1,"replay delivered twice")
  enter(bob[11],nativeOther,0);enter(bob[12],nativeOther,0);enter(bob[13],nativeOther,1)
  assert(nativeOther:getEntity():getCredits()==100 and nativeOther:getEntity():getInventory():getOverallQuantity(424)==0)
  -- Restocking is an explicit test setup, never offer initialization/reset.
  first.exec("UPDATE npc_shop_stock SET quantity=2 WHERE shop_id=? AND item_type=?",first.shop,424)
  local fresh=states(first,native);enter(fresh[11],native,0);enter(fresh[12],native,0);enter(fresh[13],native,1)
  assert(first.stock(first.shop,424)==2,"cooldown refusal consumed stock")
  first.exec("UPDATE npc_cooldowns SET expires_at=0")
  enter(fresh[13],native,0);assert(first.stock(first.shop,424)==1);native:assertSaved(50,2)
end
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const path = join(scratch, mode + '.lua'); writeFileSync(path, source);
      assert.match(call(['-ea', '-Djava.io.tmpdir=' + scratch, '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path]).stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, mode);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
