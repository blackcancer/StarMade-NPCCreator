import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { IDBFactory } from 'fake-indexeddb';
import { assertProjectJson, PROJECT_LIMITS, ProjectError } from '../src/project/ProjectSchema.js';
import { assertProjectResourcePath, compileProjectDialogue, loadNpcProject, projectDialogueIR,
  projectFromDialogue, projectSemanticSnapshot, serializeNpcProject, validateNpcProject } from '../src/project/NpcProject.js';
import { importProjectLua, projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import { projectBackup, projectDigest, validateProjectBundle } from '../src/project/ProjectBundle.js';
import { createProjectSession } from '../src/project/ProjectSession.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';
import type { DialogueIR } from '../src/core/DialogueIR.js';
import { createProjectStore } from '../ui/src/projectStore.js';

type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[]
  : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;

const targets: ProjectTargets = { engine: 'StarMade qualification fixture', lua: '5.2',
  runtimeAbi: 'native-fixture/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const abcHash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const hostDigest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const copy = <T>(value: T): Mutable<T> => structuredClone(value) as Mutable<T>;
const allocator = () => { let next = 0; return () => 'business-' + ++next; };

/** Hand-authored business fixture: no production decoder supplies the expected graph. */
function document(): Mutable<NpcProject> {
  return { format: 'npc-project', schemaVersion: 1, project: { id: 'project', name: 'Campaign' }, semantics: {
    targets: copy(targets), dialogueLocale: 'en',
    namespaces: [{ id: 'namespace', projectId: 'existing_world', moduleId: 'existing_merchant' }],
    npcs: [{ id: 'npc', name: 'Merchant', dialogueRefs: ['dialogue'] }],
    dialogues: [{ id: 'dialogue', name: 'Shop', npcRef: 'npc', namespaceRef: 'namespace', rootNodeRef: 'root',
      persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['memory'] } }],
    nodes: [
      { id: 'root', dialogueRef: 'dialogue', enabled: true, kind: 'text', textRef: 'root-text', duration: 0,
        choiceRefs: ['choice'], reactions: [], entry: {}, opaqueRef: null },
      { id: 'leaf', dialogueRef: 'dialogue', enabled: true, kind: 'text', textRef: 'leaf-text', duration: 150,
        choiceRefs: [], reactions: [], entry: {}, opaqueRef: null },
    ],
    choices: [{ id: 'choice', ownerNodeRef: 'root', nodeRef: 'leaf', textRef: 'choice-text', enabled: true }],
    variables: [{ id: 'price', name: 'Price', dialogueRef: 'dialogue', symbol: 'price', scope: 'module', initialValue: 7 }],
    texts: [
      { id: 'root-text', key: 'shop.greeting', values: { en: 'Welcome', fr: 'Bienvenue' }, placeholders: [] },
      { id: 'leaf-text', key: 'shop.exit', values: { en: 'Goodbye', fr: 'Au revoir' }, placeholders: [] },
      { id: 'choice-text', key: 'shop.choice', values: { en: 'Leave', fr: 'Partir' }, placeholders: [] },
    ],
    quests: [], modules: [], moduleInstances: [], catalogs: [], scenarios: [], resources: [], drafts: [],
  }, preservation: { originals: [], opaque: [], migrations: [] },
  presentation: { version: 1, workspaces: {}, bindings: { root: 'block-root', choice: 'block-choice' },
    layout: {}, navigation: {} } };
}

function addSecondDialogue(project: Mutable<NpcProject>) {
  project.semantics.npcs.push({ id: 'other-npc', name: 'Commander', dialogueRefs: ['other-dialogue'] });
  project.semantics.dialogues.push({ id: 'other-dialogue', name: 'Orders', npcRef: 'other-npc',
    namespaceRef: null, rootNodeRef: 'other-node', persistence: null });
  project.semantics.nodes.push({ id: 'other-node', dialogueRef: 'other-dialogue', enabled: true,
    kind: 'text', textRef: 'leaf-text', duration: 0, choiceRefs: [], reactions: [], entry: {}, opaqueRef: null });
  project.semantics.variables.push({ id: 'other-price', name: 'Price', dialogueRef: 'other-dialogue',
    symbol: 'other_price', scope: 'module', initialValue: 19 });
}

function expectDiagnostic(project: NpcProject, code: string, entityId?: string, property?: string) {
  const original = serializeNpcProject(project), loaded = loadNpcProject(original);
  assert.equal(loaded.readOnly, false, 'a structurally valid invalid draft remains recoverable');
  assert.ok(loaded.project);
  assert.equal(loaded.original, original);
  assert.ok(loaded.diagnostics.some(issue => issue.code === code
    && (entityId === undefined || issue.entityId === entityId)
    && (property === undefined || issue.property === property)), JSON.stringify(loaded.diagnostics));
  const projected = projectDialogueIR(loaded.project, 'dialogue');
  assert.equal(projected.ir, null, 'invalid references must never produce executable IR');
}

const errorCode = (code: string) => (error: unknown) => error instanceof ProjectError && error.code === code;

/** Deliberately varied AST syntax; constructor/source comments are not a serialization oracle. */
function luaGraph(rootText: string, leafText: string, choiceText: string) {
  return `-- A constructor-looking comment: local bogus = luajava.newInstance(TextEntry, 'wrong', 0)
function create(dialogObject, bindings)
  local dSys = luajava.newInstance('org.schema.game.common.data.player.dialog.DialogSystem', dialogObject)
  local factory = dSys:getFactory(bindings)
  local TextEntry = 'org.schema.game.common.data.player.dialog.TextEntry'
  local root = luajava.newInstance(TextEntry, ${rootText}, 0)
  local leaf = luajava.newInstance('org.schema.game.common.data.player.dialog.TextEntry', ${leafText}, 150)
  leaf:setEntryMarking('exit')
  root:add(leaf, ${choiceText})
  factory:setRootEntry(root)
  dSys:add(factory)
  return dSys
end
`;
}

function resourceDocument() {
  const project = document();
  project.semantics.resources.push({ id: 'resource', path: 'data/sample.txt', bytes: 3, sha256: abcHash, private: false });
  return project;
}
function bundle() {
  return copy(projectBackup(resourceDocument(), [{ path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' }]));
}

describe('Durable project adversarial qualification', () => {
  it('projects a hand-authored graph with ordered choices, translations and explicit SQL namespace', () => {
    const project = document();
    assert.deepEqual(validateNpcProject(project), []);
    const projected = projectDialogueIR(project, 'dialogue', 'fr');
    assert.deepEqual(projected.diagnostics, []);
    assert.deepEqual(projected.ir?.nodes, [
      { id: 'root', kind: 'text', text: 'Bienvenue', duration: 0, choices: [{ label: 'Partir', target: 'leaf' }] },
      { id: 'leaf', kind: 'text', text: 'Au revoir', duration: 150, choices: [] },
    ]);
    assert.deepEqual(projected.ir?.persistence?.scope, { projectId: 'existing_world', moduleId: 'existing_merchant' });
    const compiled = compileProjectDialogue(project, 'dialogue', 'fr');
    assert.deepEqual(compiled.diagnostics, []);
    assert.match(compiled.lua!, /Bienvenue/);
    assert.match(compiled.lua!, /NPCC_PERSISTENCE_SCOPE_V1 existing_world existing_merchant/);
    assert.ok(compiled.sourceMap.some(span => span.nodeId === 'root'));
  });

  const brokenReferences: { name: string; change: (project: Mutable<NpcProject>) => void; code: string; id: string; property?: string }[] = [
    { name: 'wrong reference collection', change: p => { p.semantics.nodes[0].textRef = 'npc'; }, code: 'PROJECT_INVALID_REFERENCE', id: 'root', property: 'textRef' },
    { name: 'missing target', change: p => { p.semantics.choices[0].nodeRef = 'missing'; }, code: 'PROJECT_INVALID_REFERENCE', id: 'choice', property: 'nodeRef' },
    { name: 'missing namespace', change: p => { p.semantics.dialogues[0].namespaceRef = null; }, code: 'PROJECT_NAMESPACE_REQUIRED', id: 'dialogue' },
    { name: 'duplicate IDs across entity types', change: p => { p.semantics.variables[0].id = 'root'; }, code: 'PROJECT_DUPLICATE_ID', id: 'root' },
    { name: 'duplicate NPC dialogue reference', change: p => { p.semantics.npcs[0].dialogueRefs.push('dialogue'); }, code: 'PROJECT_DUPLICATE_REFERENCE', id: 'npc' },
    { name: 'NPC ownership mismatch', change: p => { addSecondDialogue(p); p.semantics.npcs[0].dialogueRefs.push('other-dialogue'); }, code: 'PROJECT_DIALOGUE_OWNER', id: 'npc' },
    { name: 'root from another dialogue', change: p => { addSecondDialogue(p); p.semantics.dialogues[0].rootNodeRef = 'other-node'; }, code: 'PROJECT_NODE_OWNER', id: 'dialogue' },
    { name: 'choice owned by another node', change: p => { p.semantics.choices[0].ownerNodeRef = 'leaf'; }, code: 'PROJECT_CHOICE_OWNER', id: 'root' },
    { name: 'choice referenced twice', change: p => { p.semantics.nodes[0].choiceRefs.push('choice'); }, code: 'PROJECT_CHOICE_OWNER', id: 'choice' },
    { name: 'unowned choice', change: p => { p.semantics.nodes[0].choiceRefs = []; }, code: 'PROJECT_CHOICE_OWNER', id: 'choice' },
    { name: 'cross-dialogue choice', change: p => { addSecondDialogue(p); p.semantics.choices[0].nodeRef = 'other-node'; }, code: 'PROJECT_CROSS_DIALOGUE_EDGE', id: 'choice' },
    { name: 'cross-dialogue reaction', change: p => { addSecondDialogue(p); p.semantics.nodes[0].reactions = [{ code: 0, nodeRef: 'other-node' }]; }, code: 'PROJECT_CROSS_DIALOGUE_EDGE', id: 'root' },
    { name: 'nested variable from another dialogue', change: p => { addSecondDialogue(p); p.semantics.nodes[0].entry = { bindings: [{ property: 'count', variableRef: 'other-price' }] }; }, code: 'PROJECT_REFERENCE_OWNER', id: 'root' },
    { name: 'non-string nested reference', change: p => { p.semantics.nodes[0].entry = { bindings: [{ variableRef: 19 }] }; }, code: 'PROJECT_INVALID_REFERENCE', id: 'root' },
    { name: 'duplicate storage symbol', change: p => { p.semantics.variables.push({ ...p.semantics.variables[0], id: 'another-price' }); }, code: 'PROJECT_DUPLICATE_SYMBOL', id: 'another-price' },
    { name: 'duplicate text key', change: p => { p.semantics.texts[1].key = 'shop.greeting'; }, code: 'PROJECT_DUPLICATE_TEXT_KEY', id: 'leaf-text' },
    { name: 'duplicate placeholder', change: p => { p.semantics.texts[0].placeholders = [{ name: 'name', type: 'text' }, { name: 'name', type: 'text' }]; }, code: 'PROJECT_DUPLICATE_PLACEHOLDER', id: 'root-text' },
    { name: 'module pin mismatch', change: p => {
      p.semantics.modules.push({ id: 'module', name: 'Service', version: '1', profile: 'future-service/v1', definition: {} });
      p.semantics.moduleInstances.push({ id: 'instance', name: 'Merchant service', moduleRef: 'module', version: '2', npcRef: 'npc', namespaceRef: 'namespace', parameters: {} });
    }, code: 'PROJECT_MODULE_VERSION', id: 'instance' },
    { name: 'missing catalog resource', change: p => { p.semantics.catalogs.push({ id: 'catalog', name: 'Items', version: '1', target: 'fixture', resourceRef: 'missing', provenance: 'fixture' }); }, code: 'PROJECT_INVALID_REFERENCE', id: 'catalog' },
    { name: 'missing scenario dialogue', change: p => { p.semantics.scenarios.push({ id: 'scenario', name: 'Replay', version: 1, dialogueRef: 'missing', seed: 4, clock: 0, actors: {}, steps: [], ports: {}, customStubs: {}, expected: [] }); }, code: 'PROJECT_INVALID_REFERENCE', id: 'scenario' },
    { name: 'missing quest stage', change: p => { p.semantics.quests.push({ id: 'quest', name: 'Delivery',
      profile: 'legacy-quest-key/v1', storageKey: 'old_delivery', namespaceRef: 'namespace',
      stages: [{ id: 'delivery-stage', name: 'Delivery', legacyStep: 1 }], stageRefs: ['missing'], definition: {} }); },
      code: 'PROJECT_QUEST_STAGE_REFERENCE', id: 'quest' },
    { name: 'missing presentation dialogue', change: p => { p.presentation.workspaces.missing = {}; }, code: 'PROJECT_INVALID_REFERENCE', id: 'project' },
  ];
  for (const example of brokenReferences) it('blocks ' + example.name + ' without discarding the draft', () => {
    const project = document(); example.change(project);
    expectDiagnostic(project, example.code, example.id, example.property);
  });

  it('preserves all business IDs, variable symbols and SQL namespaces through rename, layout and declaration reorder', () => {
    const original = document(), changed = copy(original), ids = original.semantics.nodes.map(node => node.id).sort();
    changed.project.name = 'Renamed campaign'; changed.semantics.npcs[0].name = 'Renamed merchant';
    changed.semantics.dialogues[0].name = 'Renamed shop'; changed.semantics.variables[0].name = 'Cost to display';
    changed.semantics.nodes.reverse(); changed.semantics.texts.reverse();
    changed.presentation.layout = { root: { x: 800, y: 40, collapsed: true } };
    changed.presentation.navigation = { selectedNodeRef: 'leaf', scroll: 200 };
    const loaded = loadNpcProject(serializeNpcProject(changed)); assert.ok(loaded.project);
    assert.deepEqual(loaded.diagnostics, []);
    assert.deepEqual(loaded.project.semantics.nodes.map(node => node.id).sort(), ids);
    assert.equal(loaded.project.semantics.choices[0].id, 'choice');
    assert.equal(loaded.project.semantics.variables[0].id, 'price');
    assert.equal(loaded.project.semantics.variables[0].symbol, 'price');
    assert.deepEqual(loaded.project.semantics.namespaces, [{ id: 'namespace', projectId: 'existing_world', moduleId: 'existing_merchant' }]);
    assert.deepEqual(projectDialogueIR(loaded.project, 'dialogue').ir?.persistence?.scope,
      { projectId: 'existing_world', moduleId: 'existing_merchant' });
    const layoutOnly = copy(original); layoutOnly.presentation = changed.presentation;
    layoutOnly.semantics.nodes.reverse(); layoutOnly.semantics.texts.reverse();
    assert.equal(projectSemanticSnapshot(layoutOnly), projectSemanticSnapshot(original));
    const semanticChange = copy(original); semanticChange.semantics.texts[0].values.en = 'Changed meaning';
    assert.notEqual(projectSemanticSnapshot(semanticChange), projectSemanticSnapshot(original));
  });

  it('resolves variable IDs to immutable symbols without rewriting similarly named literal text', () => {
    const project = document();
    project.semantics.texts[1].values.en = 'price variableRef are literal words';
    project.semantics.nodes[1].entry = { condition: { kind: 'credits', operator: '>=', amount: {
      kind: 'variable', scope: 'module', variableRef: 'price' } } };
    project.semantics.nodes[1].reactions = [{ code: 0, nodeRef: 'root' }, { code: -1, nodeRef: 'root' }];
    const result = projectDialogueIR(project, 'dialogue');
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.ir?.nodes.find(node => node.id === 'leaf')?.condition,
      { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', name: 'price' } });
    assert.equal(result.ir?.nodes.find(node => node.id === 'leaf')?.text, 'price variableRef are literal words');
    project.semantics.variables[0].name = 'Display name changed';
    assert.deepEqual(projectDialogueIR(project, 'dialogue').ir?.nodes.find(node => node.id === 'leaf')?.condition,
      { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', name: 'price' } });
    project.semantics.nodes[0].entry = { inventedFeature: { variableRef: 'price' } };
    const unsupported = projectDialogueIR(project, 'dialogue');
    assert.equal(unsupported.ir, null);
    assert.ok(unsupported.diagnostics.some(issue => issue.code === 'PROJECT_ENTRY_PROPERTY'
      && issue.entityId === 'root' && issue.property === 'entry.inventedFeature'));
  });

  it('does not silently accept reserved graph fields inside a closed L07 entry', () => {
    const project = document(); project.semantics.nodes[0].entry = { text: 'Silently shadowed content' };
    const result = projectDialogueIR(project, 'dialogue');
    assert.equal(result.ir, null);
    assert.ok(result.diagnostics.some(issue => issue.entityId === 'root' && issue.code === 'PROJECT_ENTRY_PROPERTY'
      && issue.property === 'entry.text'));
  });

  it('keeps quest storage keys stable after rename and blocks unimplemented quest profiles', () => {
    const project = document();
    project.semantics.quests.push({ id: 'delivery-quest', name: 'Delivery', profile: 'legacy-quest-key/v1',
      namespaceRef: 'namespace', storageKey: 'original_delivery_key', stages: [], stageRefs: [], definition: {} });
    project.semantics.nodes[1].entry = { objectiveQuestRef: 'delivery-quest' };
    const before = projectDialogueIR(project, 'dialogue'); assert.deepEqual(before.diagnostics, []);
    assert.equal(before.ir?.nodes.find(node => node.id === 'leaf')?.objectiveQuestId, 'original_delivery_key');
    project.semantics.quests[0].name = 'New display name';
    const renamed = projectDialogueIR(project, 'dialogue'); assert.deepEqual(renamed.diagnostics, []);
    assert.equal(renamed.ir?.nodes.find(node => node.id === 'leaf')?.objectiveQuestId, 'original_delivery_key');
    project.semantics.quests[0].profile = 'unimplemented-quest-lifecycle/v1';
    const unsupported = projectDialogueIR(project, 'dialogue'); assert.equal(unsupported.ir, null);
    assert.ok(unsupported.diagnostics.some(issue => issue.code === 'PROJECT_UNSUPPORTED_QUEST_PROFILE' && issue.entityId === 'leaf'));
    assert.equal(loadNpcProject(serializeNpcProject(project)).project?.semantics.quests[0].profile, 'unimplemented-quest-lifecycle/v1');
  });

  it('preserves a future module instance as data but never compiles it as pretend success', () => {
    const project = document();
    project.semantics.modules.push({ id: 'module', name: 'Service', version: '1', profile: 'future-service/v1', definition: { effect: 'not implemented' } });
    project.semantics.moduleInstances.push({ id: 'instance', name: 'Merchant service', moduleRef: 'module', version: '1',
      npcRef: 'npc', namespaceRef: 'namespace', parameters: { credits: 100 } });
    const restored = loadNpcProject(serializeNpcProject(project)); assert.ok(restored.project);
    assert.deepEqual(restored.diagnostics, []);
    assert.deepEqual(restored.project.semantics.moduleInstances[0].parameters, { credits: 100 });
    const compiled = compileProjectDialogue(restored.project, 'dialogue'); assert.equal(compiled.lua, null);
    assert.ok(compiled.diagnostics.some(issue => issue.code === 'PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE'
      && issue.entityId === 'instance' && issue.property === 'moduleRef'));
  });

  it('blocks missing translations and enabled references to disabled nodes, but retains their data', () => {
    const project = document(); delete project.semantics.texts[1].values.fr;
    const translated = projectDialogueIR(project, 'dialogue', 'fr');
    assert.equal(translated.ir, null);
    assert.ok(translated.diagnostics.some(issue => issue.code === 'PROJECT_MISSING_TRANSLATION' && issue.entityId === 'leaf'));
    project.semantics.nodes[1].enabled = false;
    const disabled = projectDialogueIR(project, 'dialogue');
    assert.equal(disabled.ir, null);
    assert.ok(disabled.diagnostics.some(issue => issue.code === 'UNKNOWN_TARGET' && issue.entityId === 'root'));
    const restored = loadNpcProject(serializeNpcProject(project));
    assert.equal(restored.project?.semantics.nodes[1].enabled, false);
    assert.equal(restored.project?.semantics.texts[1].values.en, 'Goodbye');
  });

  it('migrates supported IR with a saved ID map and exact persistent scope, choices and variable values', () => {
    const ir: DialogueIR = { version: 1, name: 'Merchant', root: 'start',
      persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'old_project', moduleId: 'old_module' }, tables: [], features: ['memory'] },
      variables: [{ name: 'cost', scope: 'module', value: 12 }], nodes: [
        { id: 'start', kind: 'text', text: 'Hello', duration: 0, choices: [{ label: 'Exit', target: 'end' }] },
        { id: 'end', kind: 'text', text: 'Bye', duration: 20, choices: [] },
      ] };
    const migrated = projectFromDialogue(ir, targets, allocator()), ids = migrated.preservation.migrations[0].ids;
    assert.equal(migrated.semantics.dialogues[0].rootNodeRef, ids['node:start']);
    assert.equal(migrated.semantics.choices[0].id, ids['choice:start:0']);
    assert.equal(migrated.semantics.choices[0].nodeRef, ids['node:end']);
    assert.deepEqual(migrated.semantics.namespaces.map(({ projectId, moduleId }) => ({ projectId, moduleId })),
      [{ projectId: 'old_project', moduleId: 'old_module' }]);
    assert.equal(migrated.semantics.variables[0].initialValue, 12);
    assert.equal(migrated.preservation.originals[0].source, JSON.stringify(ir));
    const reopened = loadNpcProject(serializeNpcProject(migrated)); assert.ok(reopened.project);
    assert.deepEqual(reopened.project.preservation.migrations[0].ids, ids);
    const projected = projectDialogueIR(reopened.project, migrated.semantics.dialogues[0].id);
    assert.deepEqual(projected.diagnostics, []);
    assert.deepEqual(projected.ir?.nodes.map(node => ({ text: node.text, duration: node.duration,
      choices: node.choices.map(choice => ({ label: choice.label, target: choice.target })) })), [
      { text: 'Hello', duration: 0, choices: [{ label: 'Exit', target: ids['node:end'] }] },
      { text: 'Bye', duration: 20, choices: [] },
    ]);
  });

  it('imports actual Lua AST text, quote/comment variations, long strings, literal formats and marking', () => {
    const source = luaGraph(String.raw`'Welcome\010guest'`, '[=[\r\nSecond\r\nline]=]', 'dialogObject:format("%s %%", "Pick")');
    const result = importProjectLua(source, 'AST fixture', targets, allocator());
    assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
    assert.deepEqual(result.diagnostics, []);
    const dialogue = result.project.semantics.dialogues[0], projected = projectDialogueIR(result.project, dialogue.id);
    assert.deepEqual(projected.diagnostics, []);
    assert.equal(projected.ir?.nodes[0].text, 'Welcome\nguest');
    assert.equal(projected.ir?.nodes[1].text, 'Second\nline');
    assert.equal(projected.ir?.nodes[1].duration, 150);
    assert.equal(projected.ir?.nodes[1].marking, 'exit');
    assert.equal(projected.ir?.nodes[0].choices[0].label, 'Pick %');
    assert.equal(projected.ir?.nodes[0].choices[0].target, projected.ir?.nodes[1].id);
    assert.ok(result.project.preservation.originals.some(original => original.kind === 'lua' && original.source === source));
    assert.match(compileProjectDialogue(result.project, dialogue.id).lua!, /Second\\010line/);
  });

  const opaqueExamples = [
    { name: 'custom top-level hook', source: luaGraph('"Hello"', '"Bye"', '"Leave"') + '\nfunction dangerous() return os.execute("never run") end\n', code: 'LUA_UNSUPPORTED_TOP_LEVEL' },
    { name: 'syntax-invalid source', source: 'function create(dialogObject, bindings) local root = "unterminated\n', code: 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED' },
    { name: 'dynamic constructor text', source: luaGraph('os.execute("never run")', '"Bye"', '"Leave"'), code: 'LUA_DYNAMIC_TEXT' },
    { name: 'mutable source alias', source: luaGraph('"Hello"', '"Bye"', '"Leave"').replace('  root:add(', '  TextEntry = "unqualified.Class"\n  root:add('), code: 'LUA_UNSUPPORTED_STATEMENT' },
    // In Lua 5.2 this lexical name changes subsequent global lookup, including luajava.
    { name: 'lexical environment shadow', source: luaGraph('"Hello"', '"Bye"', '"Leave"').replace(/\broot\b/g, '_ENV'), code: 'LUA_SHADOWED_DECLARATION' },
  ];
  for (const example of opaqueExamples) it('preserves and blocks ' + example.name + ' without executing it', () => {
    const imported = importProjectLua(example.source, 'Opaque import', targets, allocator());
    assert.equal(imported.supported, false);
    assert.equal(imported.diagnostics[0].code, example.code);
    assert.deepEqual(imported.project.preservation.originals.map(original => original.source), [example.source]);
    const reopened = loadNpcProject(serializeNpcProject(imported.project)); assert.ok(reopened.project);
    assert.deepEqual(reopened.diagnostics, []);
    assert.equal(reopened.project.preservation.originals[0].source, example.source);
    assert.equal(reopened.project.preservation.opaque[0].end, example.source.length);
    const compiled = compileProjectDialogue(reopened.project, reopened.project.semantics.dialogues[0].id);
    assert.equal(compiled.lua, null);
    assert.ok(compiled.diagnostics.some(issue => issue.code === 'PROJECT_OPAQUE_SEMANTICS'));
  });

  it('preserves future and malformed project sources verbatim, with no editable/executable v1 coercion', () => {
    for (const source of [' {"format":"npc-project","schemaVersion":900,"newSemantics":{"keep":"all"}} \n', '{not-json']) {
      const loaded = loadNpcProject(source);
      assert.equal(loaded.project, null); assert.equal(loaded.readOnly, true); assert.equal(loaded.original, source);
      assert.equal(loaded.diagnostics[0].code, source.includes('900') ? 'PROJECT_FUTURE_VERSION' : 'PROJECT_INVALID_JSON');
      const preserved = projectFromOpaqueSource(source, 'project', 'Original backup', targets, allocator(), loaded.diagnostics[0].code);
      assert.equal(loadNpcProject(serializeNpcProject(preserved)).project?.preservation.originals[0].source, source);
      assert.equal(compileProjectDialogue(preserved, preserved.semantics.dialogues[0].id).lua, null);
    }
  });

  it('checks opaque ranges while keeping historical migration IDs after deletion without losing their originals', () => {
    const project = copy(projectFromOpaqueSource('private original', 'lua', 'Opaque', targets, allocator(), 'UNSUPPORTED'));
    project.preservation.opaque[0].end = 100;
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_ORIGINAL_RANGE'));
    project.preservation.opaque[0].end = 16;
    project.preservation.migrations[0].ids.node = 'missing';
    assert.deepEqual(validateNpcProject(project), [], 'historical migration receipts are not live reference maps');
    assert.equal(loadNpcProject(serializeNpcProject(project)).project?.preservation.originals[0].source, 'private original');
  });

  const unsafePaths = ['../escape', 'data/../escape', '/absolute', 'data//file', 'C:/drive', String.raw`data\file`,
    'data/%2e%2e/file', 'data/file?query', 'data/file#fragment', 'data/a\u0000b', 'data/a\nb',
    'data/./file', 'data/CON.txt', 'data/aux', 'data/COM1.log', 'data/trailing.', 'data/cafe\u0301.txt'];
  for (const path of unsafePaths) it('rejects unsafe resource path ' + JSON.stringify(path), () => {
    assert.throws(() => assertProjectResourcePath(path), errorCode('PROJECT_RESOURCE_PATH'));
    const project = resourceDocument(); project.semantics.resources[0].path = path;
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_RESOURCE_PATH' && issue.entityId === 'resource'));
  });

  it('rejects case-folded resource collisions and enforces declared per-resource and total budgets', () => {
    const project = resourceDocument();
    project.semantics.resources.push({ ...project.semantics.resources[0], id: 'collision', path: 'DATA/SAMPLE.TXT' });
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_DUPLICATE_RESOURCE_PATH'));
    project.semantics.resources.pop(); project.semantics.resources[0].bytes = PROJECT_LIMITS.resourceBytes + 1;
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_RESOURCE_LIMIT'));
    project.semantics.resources = Array.from({ length: 4 }, (_, i) => ({ id: 'large-' + i, path: 'data/' + i,
      bytes: PROJECT_LIMITS.resourceBytes, sha256: abcHash, private: false }));
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_RESOURCES_LIMIT'));
  });

  it('checks SHA-256 independently and admits canonical base64 with exact decoded bytes', async () => {
    assert.equal(await projectDigest(new TextEncoder().encode('abc')), abcHash);
    const restored = await validateProjectBundle(bundle(), false, hostDigest);
    assert.deepEqual([...restored.entries[0].bytes], [97, 98, 99]);
    assert.equal(restored.entries[0].path, 'data/sample.txt');
    assert.equal(restored.project.project.id, 'project');
  });

  const badBundles: { name: string; change: (value: ReturnType<typeof bundle>) => void; code: string }[] = [
    { name: 'undeclared resource', change: b => { b.entries[0].path = 'other.txt'; }, code: 'PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE' },
    { name: 'traversal entry', change: b => { b.entries[0].path = '../outside'; }, code: 'PROJECT_RESOURCE_PATH' },
    { name: 'missing resource', change: b => { b.entries = []; }, code: 'PROJECT_BUNDLE_RESOURCE_COUNT' },
    { name: 'invalid base64 character', change: b => { b.entries[0].content = '@@@@'; }, code: 'PROJECT_RESOURCE_ENCODING' },
    { name: 'invalid base64 padding', change: b => { b.entries[0].content = 'YWJj='; }, code: 'PROJECT_RESOURCE_ENCODING' },
    { name: 'wrong decoded size', change: b => { b.entries[0].content = 'YQ=='; }, code: 'PROJECT_RESOURCE_SIZE' },
    { name: 'wrong resource hash', change: b => { b.entries[0].content = 'YWJk'; }, code: 'PROJECT_RESOURCE_HASH' },
    { name: 'unknown bundle field', change: b => { Object.assign(b, { command: 'execute' }); }, code: 'PROJECT_INVALID_BUNDLE' },
    { name: 'unknown entry field', change: b => { Object.assign(b.entries[0], { symlink: '../outside' }); }, code: 'PROJECT_INVALID_BUNDLE_ENTRY' },
  ];
  for (const example of badBundles) it('rejects bundle ' + example.name, async () => {
    const value = bundle(); example.change(value);
    await assert.rejects(validateProjectBundle(value, false, hostDigest), errorCode(example.code));
  });

  it('rejects duplicate bundle entries even when the manifest declares the correct resource count', async () => {
    const project = resourceDocument(); project.semantics.resources.push({ ...project.semantics.resources[0], id: 'second-resource', path: 'data/second.txt' });
    const value = projectBackup(project, [{ path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' },
      { path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' }]);
    await assert.rejects(validateProjectBundle(value, false, hostDigest), errorCode('PROJECT_DUPLICATE_RESOURCE_PATH'));
  });

  it('rejects file/directory resource collisions before a validated backup can be extracted', async () => {
    const project = resourceDocument(); project.semantics.resources[0].path = 'data';
    project.semantics.resources.push({ ...project.semantics.resources[0], id: 'child-resource', path: 'data/sample.txt' });
    const value = projectBackup(project, [{ path: 'data', encoding: 'base64', content: 'YWJj' },
      { path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' }]);
    assert.ok(validateNpcProject(project).some(issue => issue.code === 'PROJECT_RESOURCE_PATH_COLLISION'));
    await assert.rejects(validateProjectBundle(value, false, hostDigest), errorCode('PROJECT_INVALID_BUNDLE_DOCUMENT'));
  });

  it('rejects noncanonical base64 padding bits, oversized encoded resources and implicit private inclusion', async () => {
    const project = resourceDocument(); project.semantics.resources[0].bytes = 1;
    project.semantics.resources[0].sha256 = createHash('sha256').update('a').digest('hex');
    await assert.rejects(validateProjectBundle(projectBackup(project, [{ path: 'data/sample.txt', encoding: 'base64', content: 'YR==' }]), false, hostDigest),
      errorCode('PROJECT_RESOURCE_SIZE'));
    const oversized = bundle(); oversized.entries[0].content = 'A'.repeat(Math.ceil(PROJECT_LIMITS.resourceBytes / 3) * 4 + 4);
    await assert.rejects(validateProjectBundle(oversized, false, hostDigest), errorCode('PROJECT_RESOURCE_ENCODING'));
    const privateProject = resourceDocument(); privateProject.semantics.resources[0].private = true;
    const privateBundle = projectBackup(privateProject, [{ path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' }]);
    await assert.rejects(validateProjectBundle(privateBundle, false, hostDigest), errorCode('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    const explicitlyIncluded = await validateProjectBundle(privateBundle, true, hostDigest);
    assert.deepEqual([...explicitlyIncluded.entries[0].bytes], [97, 98, 99]);
  });

  it('admits a canonical resource at the documented byte limit without parser stack overflow', async function () {
    this.timeout(5000);
    const bytes = Buffer.alloc(PROJECT_LIMITS.resourceBytes), project = resourceDocument();
    project.semantics.resources[0].bytes = bytes.length;
    project.semantics.resources[0].sha256 = createHash('sha256').update(bytes).digest('hex');
    const value = projectBackup(project, [{ path: 'data/sample.txt', encoding: 'base64', content: bytes.toString('base64') }]);
    const restored = await validateProjectBundle(value, false, hostDigest);
    assert.equal(restored.entries[0].bytes.length, PROJECT_LIMITS.resourceBytes);
    assert.equal(restored.entries[0].bytes[0], 0);
    assert.equal(restored.entries[0].bytes[PROJECT_LIMITS.resourceBytes - 1], 0);
    assert.equal(createHash('sha256').update(restored.entries[0].bytes).digest('hex'), project.semantics.resources[0].sha256);
  });

  it('rejects actual object cycles and JSON accessors without invoking hostile caller code', () => {
    const cycle: Record<string, unknown> = {}; cycle.self = cycle;
    assert.throws(() => assertProjectJson(cycle), errorCode('PROJECT_REPEATED_OBJECT'));
    const getter = Object.getOwnPropertyDescriptor(Map.prototype, 'size')!.get!;
    const project = document();
    Object.defineProperty(project.project, 'name', { enumerable: true, get: getter });
    assert.throws(() => Reflect.get(project.project, 'name'), TypeError);
    assert.throws(() => serializeNpcProject(project), errorCode('PROJECT_UNSAFE_PROPERTY'));
    const raw: Record<string, unknown> = {};
    Object.defineProperty(raw, 'toJSON', { enumerable: true, get: getter });
    assert.throws(() => Reflect.get(raw, 'toJSON'), TypeError);
    assert.throws(() => assertProjectJson(raw), errorCode('PROJECT_UNSAFE_PROPERTY'));
  });

  it('rejects non-JSON values, prototype injection, sparse arrays and excessive nesting', () => {
    for (const value of [undefined, Infinity, NaN, BigInt(1), Math.abs, new Date(), { value: undefined }, { value: Symbol('hidden') }]) {
      assert.throws(() => assertProjectJson(value), errorCode('PROJECT_NOT_JSON'));
    }
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      assert.throws(() => assertProjectJson(JSON.parse('{"' + key + '":{}}')), errorCode('PROJECT_UNSAFE_PROPERTY'));
    }
    assert.throws(() => assertProjectJson(new Array(2)), errorCode('PROJECT_SPARSE_ARRAY'));
    const symbolObject = { [Symbol('hidden')]: 1 };
    assert.throws(() => assertProjectJson(symbolObject), errorCode('PROJECT_NOT_JSON'));
    let deep: object = {};
    for (let i = 0; i < PROJECT_LIMITS.depth + 2; i++) deep = { next: deep };
    assert.throws(() => assertProjectJson(deep), errorCode('PROJECT_STRUCTURE_LIMIT'));
  });

  it('keeps unknown schema fields and UTF-8 byte overflows read-only rather than silently stripping them', () => {
    const value = document(); Object.assign(value.semantics, { inventedFeature: { enabled: true } });
    const raw = JSON.stringify(value), loaded = loadNpcProject(raw);
    assert.equal(loaded.project, null); assert.equal(loaded.readOnly, true); assert.equal(loaded.original, raw);
    assert.ok(loaded.diagnostics.some(issue => issue.code === 'PROJECT_UNKNOWN_PROPERTY' && issue.property === 'semantics.inventedFeature'));
    const oversized = 'é'.repeat(Math.floor(PROJECT_LIMITS.bytes / 2) + 1);
    assert.equal(loadNpcProject(oversized).diagnostics[0].code, 'PROJECT_BYTE_LIMIT');
  });

  it('uses project-keyed atomic revisions and preserves the newer tab plus the losing manual export', async () => {
    const store = createProjectStore(new IDBFactory()), initial = document();
    const first = createProjectSession(initial, store), stale = createProjectSession(initial, store);
    assert.equal(await first.start(), false); assert.equal(await stale.start(), false);
    const firstDraft = copy(initial); firstDraft.semantics.texts[0].values.en = 'First tab'; first.update(firstDraft);
    await first.save();
    const staleDraft = copy(initial); staleDraft.semantics.texts[0].values.en = 'Second tab'; stale.update(staleDraft);
    await assert.rejects(stale.save(), /PROJECT_STORAGE_CONFLICT/);
    assert.equal(stale.project().semantics.texts[0].values.en, 'Second tab');
    assert.match(stale.export(), /Second tab/); assert.equal(stale.hasUnsavedWork(), true);
    const stored = await store.read('project'); assert.equal(stored?.revision, 1);
    assert.equal(loadNpcProject(stored!.current).project?.semantics.texts[0].values.en, 'First tab');
    const other = document(); other.project.id = 'separate-project';
    const independent = createProjectSession(other, store); assert.equal(await independent.start(), false); await independent.save();
    assert.equal((await store.read('separate-project'))?.revision, 1);
    assert.equal((await store.read('project'))?.revision, 1);
  });

  it('cancels replacement without storage mutation and undoes the complete accepted project including preservation', async () => {
    const store = createProjectStore(new IDBFactory()), initial = document(), session = createProjectSession(initial, store);
    await session.start(); await session.save();
    const replacement = copy(initial); replacement.project.name = 'Replacement';
    replacement.preservation.originals.push({ id: 'original-source', kind: 'lua', source: 'unmodified private source' });
    replacement.presentation.layout = { root: { x: 300 } };
    const before = session.export();
    assert.equal(await session.replace(replacement, () => false), false);
    assert.equal(session.export(), before); assert.equal((await store.read('project'))?.revision, 1);
    assert.equal(await session.replace(replacement, () => true), true);
    assert.equal(session.project().preservation.originals[0].source, 'unmodified private source');
    assert.equal(session.undo(), true); assert.equal(session.export(), before);
    assert.equal(session.redo(), true); assert.equal(session.project().project.name, 'Replacement');
    assert.equal(session.project().preservation.originals[0].source, 'unmodified private source');
    const history = await session.savedHistory(); assert.equal(history?.history.length, 1);
    assert.equal(history?.history[0], before);
  });

  it('reports unavailable browser storage while leaving the exact manual project export usable', async () => {
    const session = createProjectSession(document(), createProjectStore(undefined));
    const exported = session.export();
    await assert.rejects(session.start(), /PROJECT_STORAGE_UNAVAILABLE/);
    assert.equal(session.export(), exported);
    assert.equal(session.hasUnsavedWork(), true);
    assert.ok(session.problem() instanceof Error);
    assert.ok(loadNpcProject(session.export()).project);
  });
});
