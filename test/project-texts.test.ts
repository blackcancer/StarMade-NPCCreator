/** Independent translation contracts, shared consumers and selected-language compiler/package behavior. */
import assert from 'node:assert/strict';
import { createNpcProject, projectFromDialogue, projectDialogueIR, compileProjectDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { projectTextReport, updateProjectText, projectTextTranslationDiagnostics } from '../src/project/ProjectTexts.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { nativeTextPlaceholders } from '../src/emitter/LuaText.js';
import { dialogueDisplayPlaceholders } from '../src/core/DialogueDisplays.js';
import { createLocalizedDisplaySample } from '../src/project/ProjectTextSamples.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
import { captureProjectWorkspace, verifiedProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { loadWorkspaceSilently } from '../ui/src/workspaceImport.js';
import { projectSemanticSnapshot } from '../src/project/NpcProject.js';
registerAllBlocks(Blockly);

const targets = { engine: 'fixture', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
function fixture() {
  let next = 0; const allocate = () => 'text-fixture-' + ++next;
  const created = appendProjectNpc(createNpcProject('Translations', targets, allocate), { name: 'Guide', dialogueName: 'Guide',
    text: 'Hello {name}; 100% {literal}.', scope: { projectId: 'texts', moduleId: 'main' } }, allocate);
  return { project: created.project as any, dialogueId: created.dialogueId, textId: created.project.semantics.nodes[0].textRef!, allocate };
}
function live(property: 'credits' | 'creative' | 'state' = 'credits') {
  let next = 0;
  const project = projectFromDialogue({ version: 1, name: 'live_text', root: 'wait', nodes: [
    { id: 'wait', kind: 'text', text: 'Reading value...', duration: 0, choices: [], reactions: [{ code: 0, target: 'show' }],
      display: { read: property === 'state' ? { kind: 'conversation-state' } : { kind: 'player-value', property }, transform: 'identity', target: 'show', text: 'Value: %s %%s {name}', duration: 0 } },
    { id: 'show', kind: 'text', text: 'Value: %s %%s {name}', duration: 0, choices: [{ label: 'Continue', target: 'done' }] },
    { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] }, targets, () => 'live-' + ++next) as any;
  return { project, dialogueId: project.semantics.dialogues[0].id, textId: project.semantics.nodes[1].textRef };
}
const codes = (report: ReturnType<typeof projectTextReport>) => report.diagnostics.map(issue => issue.code);

describe('Central text translations and typed native contracts', () => {
  it('keeps first-declaration and collection-order snapshot semantics for invalid editable drafts', () => {
    const f = live(), project = f.project, display = project.semantics.nodes[1];
    const first = project.semantics.choices[0], text = project.semantics.texts.find((row: any) => row.id === first.textRef);
    text.values.en = 'First';
    project.semantics.texts.unshift({ ...text, values: { en: 'First declaration' } });
    const second = { ...first, id: 'second-route', textRef: 'second-text' };
    project.semantics.choices.push(second);
    project.semantics.texts.push({ ...text, id: 'second-text', key: 'second-text', values: { en: 'Second' } });
    display.choiceRefs = [second.id, 'missing-route', first.id];
    const original = JSON.stringify(project);
    const reader = JSON.parse(projectSemanticSnapshot(project)).semantics.nodes.find((node: any) => node.id === project.semantics.nodes[0].id);
    assert.equal(reader.entry.display.labels.continue, 'First declaration', 'lookup retains first text; route selection retains collection order');
    assert.equal(JSON.stringify(project), original);
    first.enabled = false;
    const changed = JSON.parse(projectSemanticSnapshot(project)).semantics.nodes.find((node: any) => node.id === reader.id);
    assert.equal(changed.entry.display.labels.continue, 'Second', 'new invocation observes changed membership, never a stale cache');
  });
  it('uses the active localized continuation regardless of disabled choice order, while refusing multiple active routes', () => {
    for (const placement of ['before', 'after']) {
      let next = 0;
      const project = createLocalizedDisplaySample(targets, () => 'inactive-control-' + ++next, 'fr');
      const target = project.semantics.nodes[2], active = project.semantics.choices.find(choice => choice.id === target.choiceRefs[0])!;
      const inactive = { ...active, id: 'inactive', enabled: false };
      project.semantics.choices.unshift(inactive);
      target.choiceRefs = placement === 'before' ? [inactive.id, active.id] : [active.id, inactive.id];
      const dialogueId = project.semantics.dialogues[0].id, projected = projectDialogueIR(project, dialogueId);
      assert.deepEqual(projected.diagnostics, []);
      assert.equal(projected.ir!.nodes[1].display!.labels!.continue, 'Continuer');
      assert.deepEqual(projected.ir!.nodes[2].choices.map(choice => choice.label), ['Continuer']);
      assert.ok(compileProjectPackage(project, dialogueId).package);
      const before = projectSemanticSnapshot(project);
      (project.semantics.nodes[1].entry.display as any).labels = { reading: 'Old copy', continue: 'Old copy' };
      assert.equal(projectSemanticSnapshot(project), before, 'valid derived copies use the active central control text');
      inactive.enabled = true;
      assert.ok(projectDialogueIR(project, dialogueId).diagnostics.some(issue => issue.code === 'INVALID_DISPLAY_GRAPH'));
    }
  });
  it('uses the emitter token grammar and distinguishes literal percent escapes from live slots', () => {
    assert.deepEqual(nativeTextPlaceholders('100% {name} {self} {name} {custom} %s'), ['name', 'self', 'name']);
    assert.throws(() => nativeTextPlaceholders(1 as any), TypeError);
    assert.deepEqual(dialogueDisplayPlaceholders('%%s %s {name} {literal} %%%%s'), ['value', 'name']);
  });
  it('reports all authored locales deterministically, without fallback or mutation', () => {
    const f = fixture(); f.project.semantics.texts[0].values.fr = 'Bonjour {name}; 100% {literal}.';
    const raw = serializeNpcProject(f.project), report = projectTextReport(f.project);
    assert.equal(report.version, 1); assert.equal(report.dialogueLocale, 'en'); assert.deepEqual(report.locales, ['en', 'fr']);
    assert.deepEqual(report.texts[0].contract, [{ name: 'name', type: 'text' }]); assert.deepEqual(report.diagnostics, []);
    assert.deepEqual(report.texts[0].usages, [{ entityId: f.project.semantics.nodes[0].id, dialogueRef: f.dialogueId, active: true, rendering: 'native', valueType: null }]);
    assert.equal(serializeNpcProject(f.project), raw);
    assert.deepEqual(projectTextReport(f.project, ['fr', 'fr', 'en']).locales, ['en', 'fr']);
    assert.equal(projectTextReport(f.project, ['ja']).diagnostics[0].code, 'PROJECT_MISSING_TRANSLATION');
  });
  it('refuses unsafe shapes, accessors, invalid locale lists and malformed locale names', () => {
    const f = fixture();
    assert.throws(() => projectTextReport({} as any), { code: 'PROJECT_INVALID_SHAPE' });
    let reads = 0;
    const unsafe = { get format() { reads++; return 'npc-project'; } };
    assert.throws(() => projectTextReport(unsafe as any), { code: 'PROJECT_UNSAFE_PROPERTY' });
    assert.equal(reads, 0, 'admission never invokes an accessor');
    assert.equal(unsafe.format, 'npc-project'); assert.equal(reads, 1, 'the original accessor remains intact');
    for (const requested of [null, {}, [], Array(65).fill('en')]) assert.throws(() => projectTextReport(f.project, requested as any), { code: 'PROJECT_TEXT_LOCALES' });
    for (const locale of ['', ' fr', 'fr ', 'en,fr', 'bad\nname', 'x'.repeat(65), 1]) {
      assert.throws(() => projectTextReport(f.project, [locale] as any), { code: 'PROJECT_TEXT_LOCALE' });
      assert.equal(projectDialogueIR(f.project, f.dialogueId, locale as any).diagnostics.at(-1)?.code, 'PROJECT_TEXT_LOCALE');
    }
  });
  it('never reads inherited properties as translations, including in selected-language exports', () => {
    const f = fixture();
    for (const locale of ['toString', 'hasOwnProperty']) {
      assert.deepEqual(codes(projectTextReport(f.project, [locale])), ['PROJECT_MISSING_TRANSLATION']);
      const projected = projectDialogueIR(f.project, f.dialogueId, locale);
      assert.equal(projected.ir, null); assert.equal(projected.diagnostics.at(-1)?.code, 'PROJECT_MISSING_TRANSLATION');
      assert.equal(compileProjectPackage(f.project, f.dialogueId, locale).package, null);
    }
    f.project.semantics.texts[0].values.toString = 'Own {name}';
    assert.ok(projectDialogueIR(f.project, f.dialogueId, 'toString').ir);
    f.project.semantics.nodes[0].textRef = 'missing';
    assert.equal(projectDialogueIR(f.project, f.dialogueId).ir, null);
    f.project.semantics.texts[0].values.en = 1;
    assert.throws(() => projectDialogueIR(f.project, f.dialogueId), TypeError, 'unexpected typed-port errors are not disguised as a locale diagnosis');
  });
  it('reports missing/unbound/undeclared/type and arity defects with precise central text paths', () => {
    const f = fixture(), text = f.project.semantics.texts[0];
    text.values.fr = 'Bonjour';
    assert.equal(projectTextReport(f.project).diagnostics[0].property, 'values.fr.name');
    assert.equal(compileProjectDialogue(f.project, f.dialogueId, 'fr').lua, null);
    assert.ok(compileProjectDialogue(f.project, f.dialogueId, 'en').lua);
    text.placeholders = [{ name: 'amount', type: 'number' }, { name: 'name', type: 'boolean' }, { name: 'name', type: 'text' }];
    const issues = codes(projectTextReport(f.project));
    assert.ok(issues.includes('PROJECT_DUPLICATE_PLACEHOLDER')); assert.ok(issues.includes('PROJECT_TEXT_UNBOUND_PLACEHOLDER'));
    assert.ok(issues.includes('PROJECT_TEXT_PLACEHOLDER_TYPE')); assert.ok(issues.includes('PROJECT_TEXT_MISSING_PLACEHOLDER'));
    text.placeholders = [{ name: 'self', type: 'text' }];
    assert.ok(codes(projectTextReport(f.project)).includes('PROJECT_TEXT_UNDECLARED_PLACEHOLDER'));
    text.placeholders = []; text.values = { en: '{name} '.repeat(6) };
    assert.deepEqual(codes(projectTextReport(f.project)), ['PROJECT_TEXT_PLACEHOLDER_ARITY']);
    assert.equal(compileProjectDialogue(f.project, f.dialogueId).lua, null);
    assert.deepEqual(projectTextTranslationDiagnostics(f.project, 'absent', 'en'), []);
  });
  it('types the dynamic value from the actual read and localizes its target and hook together', () => {
    for (const [property, type] of [['credits', 'number'], ['creative', 'boolean'], ['state', 'text']] as const) {
      const f = live(property), text = f.project.semantics.texts.find(text => text.id === f.textId);
      text.values.fr = 'Valeur : %s %%s {name}';
      for (const other of f.project.semantics.texts.filter(text => text.id !== f.textId)) other.values.fr =
        other.values.en === 'Reading value...' ? 'Lecture de la valeur…' : other.values.en === 'Continue' ? 'Continuer' : other.values.en;
      const report = projectTextReport(f.project), row = report.texts.find(text => text.textRef === f.textId)!;
      assert.deepEqual(report.diagnostics, []); assert.deepEqual(row.contract, [{ name: 'name', type: 'text' }, { name: 'value', type }]);
      const projected = projectDialogueIR(f.project, f.dialogueId, 'fr');
      assert.deepEqual(projected.diagnostics, []); assert.equal(projected.ir!.nodes[0].display!.text, 'Valeur : %s %%s {name}');
      assert.equal(projected.ir!.nodes[1].text, projected.ir!.nodes[0].display!.text);
      assert.equal(projected.ir!.nodes[0].text, 'Lecture de la valeur…');
      assert.deepEqual(projected.ir!.nodes[0].display!.labels, { reading: 'Lecture de la valeur…', continue: 'Continuer' });
      assert.equal(projected.ir!.nodes[1].choices[0].label, 'Continuer');
      const packaged = compileProjectPackage(f.project, f.dialogueId, 'fr');
      assert.ok(packaged.package, JSON.stringify(packaged.diagnostics));
      text.placeholders = [{ name: 'value', type: type === 'number' ? 'boolean' : 'number' }, { name: 'name', type: 'text' }];
      assert.ok(codes(projectTextReport(f.project)).includes('PROJECT_TEXT_PLACEHOLDER_TYPE'));
    }
  });
  it('refuses mixed rendering and incompatible/unavailable observation contracts rather than guessing a shared type', () => {
    const f = live();
    f.project.semantics.nodes.push({ ...structuredClone(f.project.semantics.nodes[2]), id: 'plain', textRef: f.textId });
    assert.ok(codes(projectTextReport(f.project)).includes('PROJECT_TEXT_RENDERING_CONFLICT'));
    f.project.semantics.nodes.pop();
    const copy = structuredClone(f.project.semantics.nodes[0]); copy.id = 'second'; copy.entry.display.read = { kind: 'player-value', property: 'creative' };
    f.project.semantics.nodes.push(copy);
    assert.ok(codes(projectTextReport(f.project)).includes('PROJECT_TEXT_VALUE_TYPE_CONFLICT'));
    copy.entry.display.read = {}; assert.ok(codes(projectTextReport(f.project)).includes('PROJECT_TEXT_VALUE_TYPE_CONFLICT'));
    copy.enabled = false;
    assert.deepEqual(projectTextReport(f.project).texts.find(text => text.textRef === f.textId)!.contract.find(slot => slot.name === 'value'), { name: 'value', type: 'number' });
  });
  it('indexes unused, disabled, null-reference, malformed-display and missing-choice-owner contexts without inventing effects', () => {
    const f = fixture(), node = f.project.semantics.nodes[0];
    node.enabled = false; node.textRef = null; node.entry.display = [];
    f.project.semantics.choices.push({ id: 'orphan', ownerNodeRef: 'absent', nodeRef: node.id, textRef: f.textId, enabled: true });
    const report = projectTextReport(f.project);
    assert.equal(report.texts[0].usages[0].active, false); assert.equal(report.texts[0].usages[0].dialogueRef, '');
    node.entry.display = { nodeRef: 1, read: {} }; assert.equal(projectTextReport(f.project).texts[0].usages.length, 1);
    node.entry.display = { text: 'orphan' }; projectTextReport(f.project);
    f.project.semantics.choices[0].ownerNodeRef = node.id; node.enabled = true;
    assert.equal(projectTextReport(f.project).texts[0].usages[0].active, false);
    node.choiceRefs.push('orphan'); assert.equal(projectTextReport(f.project).texts[0].usages[0].active, true);
    f.project.semantics.choices[0].enabled = false; assert.equal(projectTextReport(f.project).texts[0].usages[0].active, false);
    f.project.semantics.choices = []; assert.deepEqual(projectTextReport(f.project).texts[0].usages, []);
    const d = live(); d.project.semantics.nodes[0].entry.display.read = {}; assert.ok(codes(projectTextReport(d.project)).includes('PROJECT_TEXT_VALUE_TYPE_CONFLICT'));
  });
  it('updates one central text atomically, invalidates all consumer caches and preserves stable graph/layout/originals', () => {
    const f = fixture(), second = appendProjectNpc(f.project, { name: 'Second', dialogueName: 'Second', text: 'Other', scope: { projectId: 'texts', moduleId: 'other' } }, f.allocate);
    const third = appendProjectNpc(second.project, { name: 'Third', dialogueName: 'Third', text: 'Independent', scope: { projectId: 'texts', moduleId: 'third' } }, f.allocate);
    const p = third.project as any; p.semantics.nodes[1].textRef = f.textId;
    p.semantics.texts[2].values.fr = 'Independent';
    p.semantics.choices.push({ id: 'choice', ownerNodeRef: p.semantics.nodes[0].id, nodeRef: p.semantics.nodes[0].id, textRef: f.textId, enabled: true });
    p.semantics.nodes[0].choiceRefs = ['choice'];
    p.presentation.workspaces = { [f.dialogueId]: {}, [second.dialogueId]: {}, [third.dialogueId]: {} };
    const raw = serializeNpcProject(p), next = updateProjectText(p, f.textId, { key: 'shared.greeting', values: { en: 'Hello {name}', fr: 'Bonjour {name}' }, placeholders: [{ name: 'name', type: 'text' }] });
    assert.equal(serializeNpcProject(p), raw); assert.deepEqual(next.semantics.nodes, p.semantics.nodes);
    assert.deepEqual(next.presentation.workspaces, { [third.dialogueId]: {} }); assert.deepEqual(next.preservation, p.preservation);
    for (const dialogue of next.semantics.dialogues) {
      const compiled = compileProjectDialogue(next, dialogue.id, 'fr');
      assert.ok(compiled.lua, JSON.stringify(compiled.diagnostics));
    }
    assert.deepEqual(projectTextReport(next).diagnostics.map(issue => issue.entityId), [p.semantics.texts[1].id]);
    const missing = updateProjectText(next, f.textId, { key: 'shared.greeting', values: { fr: 'Bonjour {name}' }, placeholders: [] });
    assert.equal(compileProjectDialogue(missing, f.dialogueId).lua, null, 'missing active language stays a recoverable draft, not fallback');
    const inactive = updateProjectText(p, p.semantics.texts[1].id, { key: 'unused', values: {}, placeholders: [] });
    assert.deepEqual(inactive.presentation.workspaces, p.presentation.workspaces);
  });
  it('rejects extra update fields, unknown identities, duplicate keys, invalid text data and unsafe objects without mutation', () => {
    const f = fixture(), replacement = { key: 'updated', values: { en: 'Hello' }, placeholders: [] };
    const raw = serializeNpcProject(f.project);
    for (const input of [null, [], {}, { ...replacement, id: 'changed' }]) assert.throws(() => updateProjectText(f.project, f.textId, input as any), { code: 'PROJECT_TEXT_UPDATE' });
    assert.throws(() => updateProjectText(f.project, 'absent', replacement), { code: 'PROJECT_TEXT_NOT_FOUND' });
    assert.throws(() => updateProjectText(f.project, f.textId, { ...replacement, values: { en: 1 } } as any), { code: 'PROJECT_INVALID_SHAPE' });
    f.project.semantics.texts.push({ id: 'extra', key: 'duplicate', values: {}, placeholders: [] });
    assert.throws(() => updateProjectText(f.project, f.textId, { ...replacement, key: 'duplicate' }), { code: 'PROJECT_DUPLICATE_TEXT_KEY' });
    f.project.semantics.texts.pop(); assert.equal(serializeNpcProject(f.project), raw);
  });
  it('keeps a changed dynamic body editable and recapturable in both selected locales, without hiding changes to reads or graph semantics', () => {
    const f = live(), wait = f.project.semantics.nodes[0];
    const menu = { ...structuredClone(f.project.semantics.nodes[2]), id: 'menu', textRef: 'menu-text', choiceRefs: ['balance-choice'] };
    f.project.semantics.nodes.unshift(menu); f.project.semantics.dialogues[0].rootNodeRef = 'menu';
    f.project.semantics.choices.push({ id: 'balance-choice', ownerNodeRef: 'menu', nodeRef: wait.id, textRef: 'balance-text', enabled: true });
    f.project.semantics.texts.push({ id: 'menu-text', key: 'menu', values: { en: 'Hi', fr: 'Salut' }, placeholders: [] },
      { id: 'balance-text', key: 'balance', values: { en: 'Balance', fr: 'Solde' }, placeholders: [] });
    for (const text of f.project.semantics.texts) if (!Object.hasOwn(text.values, 'fr')) text.values.fr =
      text.values.en === 'Reading value...' ? 'Lecture de la valeur…' : text.values.en === 'Continue' ? 'Continuer' : text.values.en;
    let id = 0; const allocate = () => 'projection-text-' + ++id;
    Blockly.Events.disable();
    try {
      for (const locale of ['en', 'fr']) {
        f.project.semantics.dialogueLocale = locale;
        const before = projectBlocklyProjection(Blockly, f.project, f.dialogueId, allocate);
        assert.equal(before.editable, true, JSON.stringify(before.diagnostics));
        const edited = updateProjectText(before.project, f.textId, { key: 'live.balance', values: { en: 'Credits: %s %%s {name}', fr: 'Crédits : %s %%s {name}' }, placeholders: [] });
        const view = projectBlocklyProjection(Blockly, edited, f.dialogueId, allocate);
        assert.equal(view.editable, true, JSON.stringify(view.diagnostics)); assert.deepEqual(view.diagnostics, []);
        assert.deepEqual(verifiedProjectWorkspace(Blockly, view.project, f.dialogueId), view.state);
        const workspace = new Blockly.Workspace();
        try {
          loadWorkspaceSilently(Blockly, view.state, workspace);
          const capture = () => captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)),
            view.project.semantics.dialogues[0].name, targets, allocate, view.project, f.dialogueId);
          const captured = capture(); assert.equal(projectSemanticSnapshot(captured.project), projectSemanticSnapshot(view.project));
          const block = workspace.getAllBlocks(false).find(block => block.type === 'npc_say_value')!;
          block.setFieldValue(JSON.stringify({ kind: 'player-value', property: 'creative' }), 'READ_CONTRACT');
          const changed = capture(); assert.notEqual(projectSemanticSnapshot(changed.project), projectSemanticSnapshot(view.project));
          const changedRead = projectDialogueIR(changed.project, f.dialogueId);
          assert.deepEqual(changedRead.diagnostics, []); assert.equal(changedRead.ir!.nodes.find(node => node.display)!.display!.read.kind, 'player-value');
          for (const property of ['transform', 'duration', 'nodeRef']) {
            const altered = structuredClone(view.project) as any, display = altered.semantics.nodes.find(node => node.entry.display).entry.display;
            display[property] = property === 'duration' ? 1 : property === 'transform' ? 'floor' : 'menu';
            assert.notEqual(projectSemanticSnapshot(altered), projectSemanticSnapshot(view.project), property);
          }
        } finally { workspace.dispose(); }
      }
    } finally { Blockly.Events.enable(); }
  });
  it('does not canonicalize invalid display references or missing target translations into an apparently equivalent snapshot', () => {
    const f = live(), owner = f.project.semantics.nodes[0], original = projectSemanticSnapshot(f.project);
    owner.entry.display.labels = null;
    assert.ok(projectDialogueIR(f.project, f.dialogueId).diagnostics.some(issue => issue.code === 'INVALID_DISPLAY_LABELS'));
    assert.notEqual(projectSemanticSnapshot(f.project), original);
    const malformed = projectSemanticSnapshot(f.project); owner.entry.display.text = 'Malformed-label body';
    assert.notEqual(projectSemanticSnapshot(f.project), malformed);
    delete owner.entry.display.labels; owner.entry.display.text = 'Value: %s %%s {name}';
    const choice = f.project.semantics.choices[0], textRef = choice.textRef;
    choice.textRef = null;
    const unbound = projectSemanticSnapshot(f.project); owner.entry.display.text = 'Unbound control body';
    assert.notEqual(projectSemanticSnapshot(f.project), unbound);
    choice.textRef = textRef; owner.entry.display.text = 'Value: %s %%s {name}';
    const readingRef = owner.textRef; owner.textRef = null;
    const unreadable = projectSemanticSnapshot(f.project); owner.entry.display.text = 'Missing reading body';
    assert.notEqual(projectSemanticSnapshot(f.project), unreadable);
    owner.textRef = readingRef; owner.entry.display.text = 'Value: %s %%s {name}';
    owner.entry.display.nodeRef = 'absent';
    assert.notEqual(projectSemanticSnapshot(f.project), original);
    owner.entry.display.nodeRef = f.project.semantics.nodes[1].id;
    f.project.semantics.nodes[1].kind = 'opaque'; assert.notEqual(projectSemanticSnapshot(f.project), original);
    f.project.semantics.nodes[1].kind = 'text'; f.project.semantics.dialogueLocale = 'fr';
    assert.notEqual(projectSemanticSnapshot(f.project), original);
    const raw = projectSemanticSnapshot(f.project); owner.entry.display.text = 'Different missing-locale body';
    assert.notEqual(projectSemanticSnapshot(f.project), raw);
  });
});
