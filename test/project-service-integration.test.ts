import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { createServiceModule } from '../src/project/ServiceModule.js';
import { resolveProjectServiceEntry } from '../src/project/ServiceProject.js';
import { compileProjectDialogue, projectDialogueIR, loadNpcProject, serializeNpcProject, validateNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { projectServiceDraftEntry } from '../src/project/ServiceDrafts.js';
import { projectCreationIdFactory } from '../src/project/ProjectCreation.js';
import { ProjectError } from '../src/project/ProjectSchema.js';
import { publishServiceModuleRevision, migrateServiceModuleInstances } from '../src/project/ServiceRevision.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { projectCampaignDependencies } from '../src/campaign/CampaignProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
// @ts-expect-error First-party browser adapter, exercised with real Blockly.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error First-party browser adapter, exercised with real Blockly.
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
// @ts-expect-error First-party browser adapter, exercised with real Blockly.
import { captureProjectWorkspace, verifiedProjectWorkspace } from '../ui/src/projectWorkspace.js';
// @ts-expect-error First-party browser examples, used only as unrepresentable-edit fixtures.
import { examples } from '../ui/src/examples/index.js';

registerAllBlocks(Blockly);
function fixture(service: 'recruitment' | 'merchant' | 'toll' | 'delivery' | 'reward-claim' = 'delivery') {
  const project = campaignProjectFixture(), npcRef = service === 'reward-claim' ? 'commander' : 'trader';
  const bindings = service === 'recruitment' ? {} : service === 'merchant'
    ? { shopId: 'shop', typeId: 5, count: 1, price: 25, cooldownId: '', cooldownMs: 0 }
    : service === 'toll' ? { price: 25, x: 0, y: 1, z: 2, active: true }
    : { questId: { parameter: 'quest' }, transitionId: { parameter: 'transition' } };
  const module = createServiceModule({ id: 'service-module', name: 'Fixture service', version: '1.0.0', service,
    keyScope: service === 'merchant' ? 'instance' : 'none', bindings });
  project.semantics.modules = [structuredClone(module)];
  project.semantics.moduleInstances = [{ id: 'service-instance', name: 'Attached service', moduleRef: module.id,
    version: module.version, npcRef, namespaceRef: 'ns-' + npcRef, parameters: service === 'delivery' || service === 'reward-claim'
      ? { quest: 'delivery-quest', transition: service === 'delivery' ? 'handover' : 'claim-reward' } : {} }];
  const node = project.semantics.nodes.find(node => node.id === 'root-' + npcRef)!;
  project.semantics.texts.push({ id: 'service-text', key: 'service.text', values: { en: 'Service' }, placeholders: [] });
  node.textRef = 'service-text';
  node.entry = { serviceInstanceRef: 'service-instance' };
  if (service === 'recruitment' || service === 'merchant' || service === 'toll') project.semantics.dialogues[1].persistence!.features = [];
  if (service === 'recruitment') project.semantics.dialogues[1].persistence = null;
  if (service === 'merchant') project.semantics.dialogues[1].persistence!.features.push('stock', 'stock-purchases');
  if (service === 'toll') project.semantics.dialogues[1].persistence!.features.push('paid-activation');
  if (service === 'recruitment') node.reactions = [0, -2, -3].map(code => ({ code, nodeRef: 'result-trader' }));
  if (service === 'toll') {
    node.reactions.push({ code: -1, nodeRef: 'refused-toll' }, { code: -2, nodeRef: 'poor-toll' }, { code: 2, nodeRef: 'confirm-toll' });
    project.semantics.nodes.push({ ...structuredClone(project.semantics.nodes[4]), id: 'confirm-toll', choiceRefs: ['confirm-choice'] });
    project.semantics.nodes.push(...['refused-toll', 'poor-toll'].map(id => ({ ...structuredClone(project.semantics.nodes[4]), id })));
    project.semantics.choices.push({ id: 'confirm-choice', ownerNodeRef: 'confirm-toll', nodeRef: node.id, textRef: 'text-trader', enabled: true });
  }
  return { project, node, dialogueId: node.dialogueRef };
}

describe('Central service references across project compilation and authoring', () => {
  it('compiles all five pinned service families through existing canonical operations without mutating the project', () => {
    const kinds = ['hire', 'stock-purchase', 'paid-block-activation', 'campaign-transition', 'campaign-transition'];
    for (const [i, service] of (['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'] as const).entries()) {
      const { project, node, dialogueId } = fixture(service), original = serializeNpcProject(project);
      assert.deepEqual(validateNpcProject(project), []);
      const resolved = resolveProjectServiceEntry(project, node), projected = projectDialogueIR(project, dialogueId);
      assert.equal((resolved.action as any).kind, kinds[i]);
      assert.deepEqual(projected.diagnostics, []); assert.equal(projected.ir!.nodes[0].action!.kind, kinds[i]);
      const compiled = compileProjectDialogue(project, dialogueId), packed = compileProjectPackage(project, dialogueId);
      assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
      assert.deepEqual(packed.diagnostics, []); assert.equal(packed.package!.scripts.length, 3);
      assert.equal(packed.dependencies!.modules[0].execution, 'native-action');
      assert.equal(serializeNpcProject(project), original);
    }
  });

  it('rejects absent, unknown, mismatched, overridden or invalid instances rather than flattening them into executable actions', () => {
    const cases: [string, (p: ReturnType<typeof fixture>) => void][] = [
      ['SERVICE_REFERENCE', f => { f.node.entry.serviceInstanceRef = 1; }],
      ['SERVICE_REFERENCE', f => { f.node.entry.serviceInstanceRef = 'missing'; }],
      ['SERVICE_ENTRY_OVERRIDE', f => { f.node.entry.action = { kind: 'hire' }; }],
      ['SERVICE_MODULE_REFERENCE', f => { f.project.semantics.moduleInstances[0].moduleRef = 'missing'; }],
      ['PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE', f => { f.project.semantics.modules[0].profile = 'future-service'; }],
      ['SERVICE_INSTANCE', f => { f.project.semantics.moduleInstances[0].version = '2.0.0'; }],
      ['SERVICE_OWNER', f => { f.project.semantics.moduleInstances[0].npcRef = 'commander'; }],
      ['SERVICE_NAMESPACE', f => { f.project.semantics.moduleInstances[0].namespaceRef = 'ns-commander'; }],
      ['SERVICE_DIALOGUE_REFERENCE', f => { f.node.dialogueRef = 'missing'; }],
      ['SERVICE_ACTION_INVALID', f => { f.project.semantics.moduleInstances[0].parameters.quest = ''; }],
      ['SERVICE_INPUTS', f => { f.project.semantics.moduleInstances[0].parameters.extra = 1; }],
    ];
    for (const [code, mutate] of cases) {
      const data = fixture(); mutate(data);
      assert.throws(() => resolveProjectServiceEntry(data.project, data.node), { code }, code);
      assert.equal(compileProjectDialogue(data.project, data.dialogueId).lua, null);
    }
    const ordinary = fixture(); ordinary.node.entry = { action: { kind: 'hire' } };
    assert.deepEqual(resolveProjectServiceEntry(ordinary.project, ordinary.node), ordinary.node.entry);
  });

  it('preserves all five central action families through their real visual inverse without rewriting modules or parameters', () => {
    for (const service of ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'] as const) {
      const { project, node, dialogueId } = fixture(service);
      // Legacy Blockly permits ordinary effect blocks below a greeting/choice;
      // campaign blocks additionally have a qualified root representation.
      if (service === 'recruitment' || service === 'merchant' || service === 'toll') {
        project.semantics.nodes.push({ ...structuredClone(project.semantics.nodes[4]), id: 'service-menu', choiceRefs: ['service-choice'] });
        project.semantics.choices.push({ id: 'service-choice', ownerNodeRef: 'service-menu', nodeRef: node.id, textRef: 'text-trader', enabled: true });
        project.semantics.dialogues[1].rootNodeRef = 'service-menu';
      }
      let serial = 0; const allocate = () => service + '-view-' + ++serial;
      const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
      assert.equal(view.editable, true, service + ': ' + JSON.stringify(view.diagnostics));
      const captured = captureProjectWorkspace(Blockly, JSON.stringify(view.state), 'Dialogue', project.semantics.targets,
        allocate, view.project, dialogueId);
      assert.equal(captured.supported, true, service + ': ' + JSON.stringify(captured.diagnostics));
      assert.deepEqual(captured.project.semantics.nodes.find((item: any) => item.id === node.id).entry, { serviceInstanceRef: 'service-instance' });
      assert.deepEqual(captured.project.semantics.modules, project.semantics.modules);
      assert.deepEqual(captured.project.semantics.moduleInstances, project.semantics.moduleInstances);
      assert.ok(compileProjectDialogue(captured.project, dialogueId).lua);
    }
  });

  it('requires a real delivery objective or completion reward, authorized actor and matching campaign project', () => {
    const cases: [string, (p: ReturnType<typeof fixture>) => void][] = [
      ['SERVICE_CAMPAIGN_REFERENCE', f => { f.project.semantics.moduleInstances[0].parameters.quest = 'missing'; }],
      ['SERVICE_CAMPAIGN_REFERENCE', f => { f.project.semantics.quests[0].profile = 'legacy-quest-key/v1'; }],
      ['SERVICE_CAMPAIGN_DEFINITION', f => { f.project.semantics.quests[0].definition.version = 2; }],
      ['SERVICE_CAMPAIGN_TRANSITION', f => { f.project.semantics.moduleInstances[0].parameters.transition = 'missing'; }],
      ['SERVICE_CAMPAIGN_ACTOR', f => { f.project.semantics.moduleInstances[0].parameters.transition = 'accept'; }],
      ['SERVICE_CAMPAIGN_SCOPE', f => { f.project.semantics.namespaces[2].projectId = 'other'; }],
      ['SERVICE_PURPOSE', f => { f.project.semantics.quests[0].definition.objectives[0].kind = 'hold-items'; }],
      ['SERVICE_PURPOSE', f => { f.project.semantics.moduleInstances[0].parameters.transition = 'fail'; }],
    ];
    for (const [code, mutate] of cases) {
      const data = fixture(); mutate(data);
      assert.throws(() => resolveProjectServiceEntry(data.project, data.node), { code });
      assert.equal(compileProjectPackage(data.project, data.dialogueId).package, null);
    }
    const reward = fixture('reward-claim'); reward.project.semantics.quests[0].definition.transitions[2].rewardRef = null;
    reward.project.semantics.quests[0].definition.rewards = [];
    assert.throws(() => resolveProjectServiceEntry(reward.project, reward.node), { code: 'SERVICE_PURPOSE' });
    const missingScope = fixture(); missingScope.project.semantics.dialogues[1].namespaceRef = null;
    assert.throws(() => resolveProjectServiceEntry(missingScope.project, missingScope.node), { code: 'SERVICE_NAMESPACE' });
  });

  it('keeps central references and pins through real Blockly projection, edits and stale-cache regeneration', () => {
    const { project, dialogueId } = fixture(), before = serializeNpcProject(project);
    let serial = 0; const allocate = () => 'service-view-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(view.editable, true, JSON.stringify(view.diagnostics));
    assert.equal(serializeNpcProject(project), before);
    assert.deepEqual(view.project.semantics.modules, project.semantics.modules);
    assert.deepEqual(view.project.semantics.nodes.find((n: any) => n.id === 'root-trader').entry, { serviceInstanceRef: 'service-instance' });
    assert.deepEqual(verifiedProjectWorkspace(Blockly, view.project, dialogueId), view.state);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      const block = workspace.getAllBlocks(false).find(block => block.type === 'npc_campaign_transition')!;
      block.setFieldValue('Edited delivery text', 'TEXT');
      const edited = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, view.project, dialogueId);
      assert.equal(edited.supported, true, JSON.stringify(edited.diagnostics));
      assert.deepEqual(edited.project.semantics.moduleInstances, project.semantics.moduleInstances);
      assert.deepEqual(edited.project.semantics.nodes.find((n: any) => n.id === 'root-trader').entry, { serviceInstanceRef: 'service-instance' });
      assert.ok(compileProjectDialogue(edited.project, dialogueId).lua);
      block.setEnabled(false);
      const disabled = JSON.stringify(Blockly.serialization.workspaces.save(workspace)), receipt = serializeNpcProject(edited.project);
      const dormant = captureProjectWorkspace(Blockly, disabled, 'Dialogue', project.semantics.targets, allocate,
        edited.project, dialogueId);
      assert.equal(dormant.supported, true);
      assert.equal(dormant.project.semantics.dialogues.find((row: any) => row.id === dialogueId).rootNodeRef, null);
      assert.equal(dormant.project.semantics.nodes.some((row: any) => row.dialogueRef === dialogueId), false);
      assert.deepEqual(projectServiceDraftEntry(dormant.project.semantics.drafts.find((row: any) => row.id === 'root-trader')), { serviceInstanceRef: 'service-instance' });
      assert.ok(compileProjectDialogue(dormant.project, dialogueId).diagnostics.some(row => row.code === 'PROJECT_ROOT_REQUIRED'));
      assert.equal(serializeNpcProject(edited.project), receipt);
      const reopened = loadNpcProject(serializeNpcProject(dormant.project)).project!;
      block.setEnabled(true);
      const restored = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, reopened, dialogueId);
      assert.equal(restored.supported, true);
      assert.deepEqual(restored.project.semantics.nodes.find((n: any) => n.id === 'root-trader').entry, { serviceInstanceRef: 'service-instance' });
      block.setFieldValue('fail', 'TRANSITION_REF');
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, edited.project, dialogueId), { code: 'SERVICE_AUTHORING_OVERRIDE' });
      assert.deepEqual(edited.project.semantics.moduleInstances, project.semantics.moduleInstances);
    } finally { workspace.dispose(); }
    const dependencies = projectCampaignDependencies(project, 'trader');
    assert.deepEqual(dependencies.npcRefs, ['commander', 'recruiter', 'trader']);
    assert.deepEqual(dependencies.modules, [{ moduleRef: 'service-module', version: '1.0.0', profile: 'npc-service/action/v1', execution: 'native-action' }]);
  });

  it('preserves service authority when root loss or unsupported legacy editing cannot be represented', () => {
    const { project, dialogueId } = fixture();
    let serial = 0; const allocate = () => 'service-refusal-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate), before = serializeNpcProject(view.project);
    const missing = structuredClone(view.state); missing.blocks.blocks = [];
    assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(missing), 'Dialogue', project.semantics.targets,
      allocate, view.project, dialogueId), { code: 'SERVICE_AUTHORING_UNREPRESENTED' });
    const raw = structuredClone(view.state);
    const replace = (value: any): void => {
      if (!value || typeof value !== 'object') return;
      if (value.type === 'npc_campaign_transition') { value.type = 'npc_lua_hook'; value.fields = { CODE: 'return rawService()' }; }
      Object.values(value).forEach(replace);
    };
    replace(raw);
    assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(raw), 'Dialogue', project.semantics.targets,
      allocate, view.project, dialogueId), { code: 'SERVICE_AUTHORING_UNREPRESENTED' });
    const opaque = structuredClone(examples.guild_faction_hub);
    Object.assign(opaque.blocks.blocks[0].fields, { PROJECT_ID: 'campaign', MODULE_ID: 'trader' });
    assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(opaque), 'Dialogue', project.semantics.targets,
      allocate, view.project, dialogueId), { code: 'SERVICE_AUTHORING_UNREPRESENTED' });
    assert.equal(serializeNpcProject(view.project), before);
  });

  it('retains all five service identities through disabled, detached, cacheless and reactivated authoring', () => {
    for (const family of ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'] as const) {
      const { project, node, dialogueId } = fixture(family);
      const terminal = project.semantics.nodes.find(row => row.id === 'result-' + project.semantics.dialogues.find(row => row.id === dialogueId)!.npcRef)!;
      project.semantics.nodes.push({ ...structuredClone(terminal), id: 'draft-menu', choiceRefs: ['draft-choice'] });
      project.semantics.choices.push({ id: 'draft-choice', ownerNodeRef: 'draft-menu', nodeRef: node.id, textRef: terminal.textRef, enabled: true });
      project.semantics.dialogues.find(row => row.id === dialogueId)!.rootNodeRef = 'draft-menu';
      let serial = 0; const allocate = () => family + '-draft-' + ++serial;
      const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
      assert.equal(view.editable, true, family + ': ' + JSON.stringify(view.diagnostics));
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(view.state, workspace);
        const block = workspace.getBlockById(view.project.presentation.bindings[node.id])!;
        block.setEnabled(false);
        const captured = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
          project.semantics.targets, allocate, view.project, dialogueId);
        assert.equal(captured.supported, true, family);
        const draft = captured.project.semantics.drafts.find((row: any) => row.id === node.id);
        assert.equal(draft.blockId, block.id); assert.deepEqual(projectServiceDraftEntry(draft), node.entry);
        assert.equal(captured.project.semantics.nodes.some((row: any) => row.id === node.id), false);
        assert.deepEqual(captured.project.semantics.modules, project.semantics.modules);
        assert.deepEqual(captured.project.semantics.moduleInstances, project.semantics.moduleInstances);
        assert.deepEqual(captured.project.semantics.nodes.filter((row: any) => row.dialogueRef !== dialogueId),
          project.semantics.nodes.filter(row => row.dialogueRef !== dialogueId));
        assert.ok(compileProjectDialogue(captured.project, dialogueId).lua, family + ' dormant menu remains executable');
        const saved = loadNpcProject(serializeNpcProject(captured.project)).project!;
        delete saved.presentation.workspaces[dialogueId];
        const before = serializeNpcProject(saved), recovered = projectBlocklyProjection(Blockly, saved, dialogueId, allocate);
        assert.equal(recovered.editable, true, family + ': ' + JSON.stringify(recovered.diagnostics));
        assert.equal(serializeNpcProject(saved), before);
        assert.equal(projectSemanticSnapshot(recovered.project), projectSemanticSnapshot(captured.project));
        Blockly.serialization.workspaces.load(recovered.state, workspace);
        const reloaded = workspace.getBlockById(block.id)!;
        reloaded.setEnabled(true);
        // Detachment also retains a central inert draft, never a free action.
        reloaded.previousConnection!.disconnect();
        const detached = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
          project.semantics.targets, allocate, recovered.project, dialogueId);
        assert.deepEqual(projectServiceDraftEntry(detached.project.semantics.drafts.find((row: any) => row.id === node.id)), node.entry);
        workspace.getBlockById(view.project.presentation.bindings['draft-choice'])!.getInput('ACTIONS')!.connection!.connect(reloaded.previousConnection!);
        const activated = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
          project.semantics.targets, allocate, detached.project, dialogueId);
        assert.deepEqual(activated.project.semantics.nodes.find((row: any) => row.id === node.id).entry, node.entry);
        assert.equal(activated.project.semantics.drafts.some((row: any) => row.id === node.id), false);
        assert.ok(compileProjectDialogue(activated.project, dialogueId).lua);
        assert.throws(projectCreationIdFactory(detached.project, () => node.id), { code: 'PROJECT_CREATION_ID' });
      } finally { workspace.dispose(); }
    }
  });

  it('refuses absent, ambiguous, replaced or unmapped service blocks without losing any central authority', () => {
    const { project, node, dialogueId } = fixture(); let serial = 0; const allocate = () => 'binding-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    const cases: [string, (candidate: any) => void][] = [
      ['SERVICE_AUTHORING_BINDING', p => { delete p.presentation.bindings[node.id]; }],
      ['SERVICE_AUTHORING_BINDING', p => { p.presentation.bindings[node.id] = ''; }],
      ['SERVICE_AUTHORING_UNREPRESENTED', p => { p.presentation.bindings[node.id] = 'absent'; }],
      ['SERVICE_AUTHORING_IDENTITY', p => { p.preservation.migrations = []; }],
      ['SERVICE_AUTHORING_IDENTITY', p => { p.preservation.migrations.at(-1).ids['node:block:' + p.presentation.bindings[node.id] + '/1'] = node.id; }],
      ['SERVICE_AUTHORING_BINDING', p => {
        p.semantics.nodes.push({ ...structuredClone(node), id: 'duplicate-service' });
        p.presentation.bindings['duplicate-service'] = p.presentation.bindings[node.id];
      }],
    ];
    for (const [code, mutate] of cases) {
      const candidate = structuredClone(view.project); mutate(candidate); const before = serializeNpcProject(candidate);
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(view.state), 'Dialogue', project.semantics.targets,
        allocate, candidate, dialogueId), { code });
      assert.equal(serializeNpcProject(candidate), before);
    }
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      const block = workspace.getBlockById(view.project.presentation.bindings[node.id])!; block.setEnabled(false);
      const dormant = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, view.project, dialogueId).project;
      const bad = structuredClone(dormant); bad.presentation.bindings[node.id] = 'other';
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, bad, dialogueId), { code: 'SERVICE_AUTHORING_BINDING' });
    } finally { workspace.dispose(); }
  });

  it('admits only closed inert references and keeps ordinary v1 drafts backward compatible', () => {
    const { project, node, dialogueId } = fixture(); let serial = 0; const allocate = () => 'shape-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate), workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      workspace.getBlockById(view.project.presentation.bindings[node.id])!.setEnabled(false);
      const dormant = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, view.project, dialogueId).project;
      for (const [marker, code] of [
        [null, 'SERVICE_DRAFT_REFERENCE'], ['invalid', 'SERVICE_DRAFT_REFERENCE'], [[], 'SERVICE_DRAFT_REFERENCE'], [{}, 'SERVICE_DRAFT_REFERENCE'],
        [{ other: 1 }, 'SERVICE_DRAFT_REFERENCE'],
        [{ entry: null }, 'SERVICE_DRAFT_REFERENCE'], [{ entry: [] }, 'SERVICE_DRAFT_REFERENCE'],
        [{ entry: 'invalid' }, 'SERVICE_DRAFT_REFERENCE'],
        [{ entry: {} }, 'SERVICE_DRAFT_REFERENCE'], [{ entry: { serviceInstanceRef: 'service-instance' }, extra: 1 }, 'SERVICE_DRAFT_REFERENCE'],
        [{ entry: { serviceInstanceRef: 'service-instance', serviceStockInstanceRef: 'service-instance', stockCount: 1 } }, 'SERVICE_ENTRY_OVERRIDE'],
        [{ entry: { serviceInstanceRef: 'missing' } }, 'SERVICE_REFERENCE'], [{ entry: { serviceInstanceRef: 1 } }, 'SERVICE_REFERENCE'],
      ] as const) {
        const candidate = structuredClone(dormant); candidate.semantics.drafts.find((row: any) => row.id === node.id)!.definition.serviceReference = marker;
        assert.ok(validateNpcProject(candidate).some(row => row.code === code), code);
        assert.equal(projectBlocklyProjection(Blockly, candidate, dialogueId, allocate).editable, false);
      }
      const ordinary = structuredClone(dormant); delete ordinary.semantics.drafts.find((row: any) => row.id === node.id)!.definition.serviceReference;
      assert.deepEqual(validateNpcProject(ordinary), []);
      assert.equal(projectServiceDraftEntry(ordinary.semantics.drafts.find((row: any) => row.id === node.id)!), null);
      const host = Object.hasOwn, failure = new Error('Draft host failure'), definition = dormant.semantics.drafts[0].definition;
      Object.hasOwn = function (value, key) { if (value === definition) throw failure; return host(value, key); };
      try { assert.throws(() => validateNpcProject(dormant), error => error === failure); }
      finally { Object.hasOwn = host; }
    } finally { workspace.dispose(); }
  });

  it('joins dormant authority only from the project and strips forged metadata before restoring Blockly', () => {
    const { project, node, dialogueId } = fixture(); let serial = 0; const allocate = () => 'forged-draft-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate), workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      workspace.getBlockById(view.project.presentation.bindings[node.id])!.setEnabled(false);
      const source = Blockly.serialization.workspaces.save(workspace) as any;
      source.blocks.blocks[0].serviceReference = { entry: { serviceInstanceRef: 'foreign-instance' } };
      source.blocks.blocks.push({ type: 'npc_hire', id: 'unowned-service', enabled: false,
        serviceReference: { entry: { serviceInstanceRef: 'service-instance' } } });
      const original = JSON.stringify(source), saved = captureProjectWorkspace(Blockly, original, 'Dialogue', project.semantics.targets,
        allocate, view.project, dialogueId).project;
      assert.deepEqual(projectServiceDraftEntry(saved.semantics.drafts.find((row: any) => row.id === node.id)), node.entry);
      assert.equal(projectServiceDraftEntry(saved.semantics.drafts.find((row: any) => row.blockId === 'unowned-service')), null);
      assert.ok(saved.preservation.originals.some((row: any) => row.source === original), 'exact untrusted bytes remain inert recovery data');
      delete saved.presentation.workspaces[dialogueId]; const before = serializeNpcProject(saved);
      const recovered = projectBlocklyProjection(Blockly, saved, dialogueId, allocate);
      assert.equal(recovered.editable, true, JSON.stringify(recovered.diagnostics));
      assert.doesNotMatch(JSON.stringify(recovered.state), /serviceReference|foreign-instance/);
      assert.equal(serializeNpcProject(saved), before);
      assert.deepEqual(projectServiceDraftEntry(recovered.project.semantics.drafts.find((row: any) => row.id === node.id)), node.entry);
    } finally { workspace.dispose(); }
  });

  it('recovers a dormant root after cache loss but refuses stale actions after an explicit module migration', () => {
    const { project, node, dialogueId } = fixture(); let serial = 0; const allocate = () => 'pin-draft-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate), workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      const blockId = view.project.presentation.bindings[node.id]; workspace.getBlockById(blockId)!.setEnabled(false);
      const dormant = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, view.project, dialogueId).project;
      delete dormant.presentation.workspaces[dialogueId]; const before = serializeNpcProject(dormant);
      const restored = projectBlocklyProjection(Blockly, dormant, dialogueId, allocate);
      assert.equal(restored.editable, true, JSON.stringify(restored.diagnostics));
      assert.equal(serializeNpcProject(dormant), before); assert.equal(compileProjectDialogue(restored.project, dialogueId).lua, null);
      const revision = createServiceModule({ id: 'service-revision', name: 'New delivery', version: '2.0.0', service: 'delivery', keyScope: 'none',
        bindings: { questId: { parameter: 'quest' }, transitionId: { parameter: 'nextTransition' } } });
      // Pin migration invalidates the cache, but the inert receipt stays editable.
      const published = publishServiceModuleRevision(dormant, 'service-module', revision), instance = dormant.semantics.moduleInstances[0];
      const migrated = migrateServiceModuleInstances(published.project, { fromModuleRef: 'service-module', toModuleRef: revision.id, expectedDiff: published.diff,
        instances: [{ instanceRef: instance.id, expected: { npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, parameters: instance.parameters },
          parameters: { quest: 'delivery-quest', nextTransition: 'handover' } }] });
      const recovered = projectBlocklyProjection(Blockly, migrated, dialogueId, allocate);
      assert.equal(recovered.editable, true, JSON.stringify(recovered.diagnostics));
      Blockly.serialization.workspaces.load(recovered.state, workspace); const block = workspace.getBlockById(blockId)!;
      block.setEnabled(true); block.setFieldValue('fail', 'TRANSITION_REF');
      const saved = serializeNpcProject(recovered.project);
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, recovered.project, dialogueId), { code: 'SERVICE_AUTHORING_OVERRIDE' });
      assert.equal(serializeNpcProject(recovered.project), saved);
      block.setFieldValue('handover', 'TRANSITION_REF');
      const active = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, recovered.project, dialogueId).project;
      assert.equal(active.semantics.moduleInstances[0].moduleRef, revision.id);
      assert.deepEqual(active.semantics.nodes.find((row: any) => row.id === node.id).entry, node.entry);
      assert.ok(compileProjectDialogue(active, dialogueId).lua);
      const missing = structuredClone(dormant); missing.preservation.originals = [];
      // Structural admission keeps the missing source diagnostic rather than inventing a replacement.
      assert.equal(projectBlocklyProjection(Blockly, missing, dialogueId, allocate).editable, false);
      const absent = structuredClone(dormant); absent.preservation.migrations = [];
      const noRecovery = projectBlocklyProjection(Blockly, absent, dialogueId, allocate);
      assert.equal(noRecovery.editable, false); assert.equal(noRecovery.diagnostics[0].code, 'SERVICE_DRAFT_RECOVERY_UNAVAILABLE');
      const corrupt = structuredClone(dormant); corrupt.preservation.originals.find((row: any) => row.id === corrupt.preservation.migrations.at(-1).originalRef)!.source = '{}';
      assert.equal(projectBlocklyProjection(Blockly, corrupt, dialogueId, allocate).editable, false);
    } finally { workspace.dispose(); }
  });

  it('propagates real host exceptions during service admission instead of fabricating a semantic refusal', () => {
    const first = fixture(), original = Object.hasOwn, failure = new Error('Service host failure');
    Object.hasOwn = function (value, key) {
      if (value === first.node.entry) throw failure;
      return original(value, key);
    };
    try { assert.throws(() => validateNpcProject(first.project), error => error === failure); }
    finally { Object.hasOwn = original; }
    const second = fixture('merchant'); second.node.entry = {};
    const descriptors = Object.getOwnPropertyDescriptors, module = second.project.semantics.modules[0];
    Object.getOwnPropertyDescriptors = function (value: any): any {
      if (value === module) throw failure;
      return descriptors(value);
    };
    try {
      assert.equal(Object.getOwnPropertyDescriptors({ unaffected: true }).unaffected.value, true, 'the fault belongs only to the selected module');
      assert.throws(() => projectDialogueIR(second.project, second.dialogueId), error => error === failure);
    }
    finally { Object.getOwnPropertyDescriptors = descriptors; }
    assert.equal(Object.hasOwn, original); assert.equal(Object.getOwnPropertyDescriptors, descriptors);
  });

  it('refuses replaced known actions, retained opaque hooks and invalid dormant identities without partial adoption', () => {
    const { project, node, dialogueId } = fixture();
    project.semantics.nodes.push({ ...structuredClone(project.semantics.nodes[4]), id: 'choice-leaf', duration: 200, textRef: 'service-text' });
    node.choiceRefs.push('owned-choice'); project.semantics.choices.push({ id: 'owned-choice', ownerNodeRef: node.id,
      nodeRef: 'choice-leaf', textRef: 'service-text', enabled: true });
    project.semantics.nodes[0].choiceRefs.push('other-choice'); project.semantics.choices.push({ id: 'other-choice', ownerNodeRef: 'root-recruiter',
      nodeRef: 'result-recruiter', textRef: 'text-recruiter', enabled: true });
    let serial = 0; const allocate = () => 'counter-draft-' + ++serial;
    const view = projectBlocklyProjection(Blockly, project, dialogueId, allocate), workspace = new Blockly.Workspace();
    assert.equal(view.editable, true, JSON.stringify(view.diagnostics));
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      const blockId = view.project.presentation.bindings[node.id], block = workspace.getBlockById(blockId)!;
      block.setEnabled(false);
      const disabled = JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before = serializeNpcProject(view.project);
      assert.throws(() => captureProjectWorkspace(Blockly, disabled, 'Dialogue', project.semantics.targets, () => 'recruiter',
        view.project, dialogueId), { code: 'SERVICE_DRAFT_INVALID' });
      assert.equal(serializeNpcProject(view.project), before);
      const dormant = captureProjectWorkspace(Blockly, disabled, 'Dialogue', project.semantics.targets, allocate, view.project, dialogueId).project;
      assert.equal(dormant.semantics.choices.some((row: any) => row.id === 'owned-choice'), false);
      assert.deepEqual(dormant.semantics.choices.find((row: any) => row.id === 'other-choice'), project.semantics.choices[1]);
      const replaced = structuredClone(view.state);
      replaced.blocks.blocks[0] = { type: 'npc_give_credits', id: blockId, fields: { AMOUNT: 1 } };
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(replaced), 'Dialogue', project.semantics.targets,
        allocate, view.project, dialogueId), { code: 'SERVICE_AUTHORING_OVERRIDE' });
      block.setEnabled(true);
      const custom = workspace.newBlock('npc_custom_hook'); custom.setFieldValue('return opaque_service()', 'BODY');
      const success = block.getInput('SUCCESS')!.connection!;
      success.disconnect(); success.connect(custom.previousConnection!);
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Dialogue',
        project.semantics.targets, allocate, view.project, dialogueId), (error: any) => error.code === 'SERVICE_AUTHORING_UNREPRESENTED'
          && error.diagnostics.some((row: any) => row.code === 'UNSUPPORTED_ADAPTER_FEATURE'));
      assert.equal(serializeNpcProject(view.project), before);
      // A hostile cache cannot prevent safe recovery from the separately proven receipt.
      dormant.presentation.workspaces[dialogueId] = replaced;
      const recovered = projectBlocklyProjection(Blockly, dormant, dialogueId, allocate);
      assert.equal(recovered.editable, true, JSON.stringify(recovered.diagnostics));
      assert.equal(recovered.state.blocks.blocks[0].type, 'npc_campaign_transition');
      const clone = globalThis.structuredClone, failure = new ProjectError('PROJECT_HOST_DENIED');
      globalThis.structuredClone = function (value: any, options: any): any { if (value === view.project) throw failure; return clone(value, options); };
      try { assert.throws(() => projectBlocklyProjection(Blockly, view.project, dialogueId, allocate), error => error === failure); }
      finally { globalThis.structuredClone = clone; }
    } finally { workspace.dispose(); }
  });
});
