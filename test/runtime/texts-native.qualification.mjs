/** Installed LuaJ/native factory/Java formatter qualification; isolated API fixtures, no world or proprietary source copy. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createLocalizedDialogueSample, LOCALIZED_DIALOGUE_SAMPLE, createLocalizedDisplaySample } from '../../src/project/ProjectTextSamples.ts';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { luaStringLiteral } from '../../src/emitter/LuaText.ts';

const expected = [
  ['Welcome, Fixture NPC. 100% ready.', 'You can ask another crew member.'],
  ['Bienvenue, Fixture NPC. Prêt à 100%.', 'Vous pouvez interroger un autre membre d’équipage.'],
  ['Willkommen, Fixture NPC. Zu 100% bereit.', 'Du kannst ein anderes Besatzungsmitglied fragen.'],
  ['Bienvenido, Fixture NPC. Listo al 100%.', 'Puedes preguntar a otro tripulante.'],
  ['Добро пожаловать, Fixture NPC. Готово на 100%.', 'Можно спросить другого члена экипажа.'],
  ['ようこそ、Fixture NPC。100%準備完了です。', '別の乗組員にも尋ねられます。'],
];
test('six chosen-language sample packages construct the native graph and format exact UTF-8 messages with literal percent signs', { timeout: 60000 }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-localized-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const call = args => {
    const result = spawnSync('java', args, { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr); return result;
  };
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch, ...sources]);
    for (const [index, locale] of LOCALIZED_DIALOGUE_SAMPLE.locales.entries()) {
      let next = 0;
      const project = createLocalizedDialogueSample({ engine: 'installed-fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'localized-' + ++next, locale);
      const compiled = compileProjectPackage(project, project.semantics.dialogues[0].id);
      assert.deepEqual(compiled.diagnostics, []);
      const source = compiled.package.scripts[0].lua + `
-- The existing native economy fixture provides the explicit name "Fixture NPC".
-- Formatter, factory and native graph states remain installed code.
local graph = create(native,luajava.newInstance("javax.script.SimpleBindings"))
assert(graph:getMainState() ~= nil, "native localized graph missing")
local Formatter = luajava.bindClass("org.schema.game.common.data.player.dialog.PlayerConversation")
local visited = luajava.newInstance("java.util.IdentityHashMap")
local queue, messages = {graph:getMainState()}, {}
while #queue > 0 do
  local state = table.remove(queue)
  if not visited:containsKey(state) then
    visited:put(state,true)
    if state.getMessage ~= nil then messages[Formatter:getFormatedMessage(state:getMessage())] = true end
    local nextStates = state:getStateData():getTransitions():values():iterator()
    while nextStates:hasNext() do queue[#queue+1] = nextStates:next() end
  end
end
assert(messages[${luaStringLiteral(expected[index][0])}], "localized native greeting changed")
assert(messages[${luaStringLiteral(expected[index][1])}], "localized native ending changed")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const path = join(scratch, locale + '.lua'); writeFileSync(path, source);
      const result = call(['-ea', '-Djava.io.tmpdir=' + scratch, '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path]);
      assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});

test('six native localized live balances invoke installed state hooks and keep two player message arrays independent', { timeout: 60000 }, () => {
  const rows = [
    ['Reading balance...', 'Balance: 100 credits. 100%', 'Balance: 75 credits. 100%', 'Continue'],
    ['Lecture du solde…', 'Solde : 100 crédits. 100%', 'Solde : 75 crédits. 100%', 'Continuer'],
    ['Kontostand wird gelesen…', 'Kontostand: 100 Credits. 100%', 'Kontostand: 75 Credits. 100%', 'Weiter'],
    ['Consultando saldo…', 'Saldo: 100 créditos. 100%', 'Saldo: 75 créditos. 100%', 'Continuar'],
    ['Проверка баланса…', 'Баланс: 100 кредитов. 100%', 'Баланс: 75 кредитов. 100%', 'Продолжить'],
    ['残高を確認中…', '残高：100クレジット。100%', '残高：75クレジット。100%', '続ける'],
  ];
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-live-localized-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const call = args => {
    const result = spawnSync('java', args, { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr); return result;
  };
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch, ...sources]);
    for (const [index, locale] of LOCALIZED_DIALOGUE_SAMPLE.locales.entries()) {
      let next = 0;
      const project = createLocalizedDisplaySample({ engine: 'installed-fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'native-balance-' + ++next, locale);
      const compiled = compileProjectPackage(project, project.semantics.dialogues[0].id);
      assert.deepEqual(compiled.diagnostics, []);
      const source = compiled.package.scripts[0].lua + `
-- Native routing records the hook transition at the existing API fixture boundary.
-- Native TextEntry, formatter, state hook invocation, credits and arrays are installed code.
local Formatter = luajava.bindClass("org.schema.game.common.data.player.dialog.PlayerConversation")
native:getEntity():setCredits(100); nativeOther:getEntity():setCredits(75)
local function inspect(actor)
  local graph = create(actor,luajava.newInstance("javax.script.SimpleBindings"))
  local visited = luajava.newInstance("java.util.IdentityHashMap")
  local queue, states = {graph:getMainState()}, {}
  while #queue > 0 do
    local state = table.remove(queue)
    if not visited:containsKey(state) then
      visited:put(state,true)
      if state.getMessage ~= nil then states[#states+1] = state end
      local nextStates = state:getStateData():getTransitions():values():iterator()
      while nextStates:hasNext() do queue[#queue+1] = nextStates:next() end
    end
  end
  local reads = 0
  for _,state in ipairs(states) do
    if Formatter:getFormatedMessage(state:getMessage()) == ${luaStringLiteral(rows[index][0])}
        and state:getAwnsers().length == 1 then state:onEnter(); reads = reads + 1 end
  end
  assert(reads == 1, "localized native read hook was not entered exactly once")
  local result = {}
  for _,state in ipairs(states) do
    result[Formatter:getFormatedMessage(state:getMessage())] = state:getMessage()
    local answers = state:getAwnsers()
    -- Last answer is the engine-owned Goodbye; its global language table is not initialized by this API fixture.
    -- Inspect every authored choice, without pretending to qualify engine UI localization.
    for i=1,answers.length-1 do result[Formatter:getFormatedMessage(answers[i].awnser)] = true end
  end
  assert(result[${luaStringLiteral(rows[index][3])}], "native localized continuation is missing")
  return result
end
local alice = inspect(native)
assert(alice[${luaStringLiteral(rows[index][1])}], "native balance did not observe Alice credits")
local bob = inspect(nativeOther)
assert(bob[${luaStringLiteral(rows[index][2])}], "native balance did not observe Bob credits")
assert(Formatter:getFormatedMessage(alice[${luaStringLiteral(rows[index][1])}]) == ${luaStringLiteral(rows[index][1])}, "second conversation overwrote first native message array")
assert(native:getEntity():getCredits()==100 and nativeOther:getEntity():getCredits()==75, "a read mutated player balances")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const path = join(scratch, locale + '.lua'); writeFileSync(path, source);
      assert.match(call(['-ea', '-Djava.io.tmpdir=' + scratch, '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path]).stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
