import assert from 'node:assert/strict';
import { indexProjectCampaigns, projectCampaignDependencies } from '../src/campaign/CampaignProject.js';
import { loadNpcProject, serializeNpcProject, validateNpcProject, projectDialogueIR } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

describe('Project-wide campaign ownership and dependency closure', () => {
  it('resolves three NPC definitions with different modules to one shared campaign address', () => {
    const project = campaignProjectFixture(), original = serializeNpcProject(project), admitted = loadNpcProject(original);
    assert.deepEqual(admitted.diagnostics, []); assert.deepEqual(validateNpcProject(project), []);
    const index = indexProjectCampaigns(project);
    assert.deepEqual(index.campaigns.get('delivery-quest').scope, { projectId: 'campaign', moduleId: 'shared', key: 'delivery' });
    assert.deepEqual(projectCampaignDependencies(project, 'recruiter'), {
      version: 1, rootNpcRef: 'recruiter', npcRefs: ['commander', 'recruiter', 'trader'],
      dialogueRefs: ['dialogue-commander', 'dialogue-recruiter', 'dialogue-trader'],
      campaigns: [{ questRef: 'delivery-quest', descriptor: index.campaigns.get('delivery-quest').descriptor }],
      modules: [], resourceRefs: [], extensionEvents: [], requiresOtherNpcs: true, diagnostics: [],
    });
    const projected = projectDialogueIR(project, 'dialogue-recruiter');
    assert.deepEqual(projected.diagnostics, []);
    assert.deepEqual(projected.ir.nodes[0].action, { kind: 'campaign-transition', questId: 'delivery-quest', transitionId: 'accept' });
    assert.deepEqual(projected.ir.campaigns.campaigns[0].scope, index.campaigns.get('delivery-quest').scope);
    project.semantics.quests[0].name = 'Translated'; project.semantics.quests[0].stages[0].name = 'Renamed';
    project.semantics.quests[0].stageRefs.reverse(); project.semantics.npcs[0].name = 'Renamed NPC';
    project.semantics.quests[0].definition.transitions.reverse();
    assert.equal(indexProjectCampaigns(project).campaigns.get('delivery-quest').descriptor, index.campaigns.get('delivery-quest').descriptor);
    project.semantics.quests[0].storageKey = 'other';
    assert.notEqual(indexProjectCampaigns(project).campaigns.get('delivery-quest').descriptor, index.campaigns.get('delivery-quest').descriptor);
  });

  it('retains invalid definitions while diagnosing storage, graph, references and actor ownership', () => {
    const cases = [
      ['CAMPAIGN_ENUM', p => { p.semantics.quests[0].definition.version = 2; }],
      ['CAMPAIGN_STAGE_REFERENCE', p => { p.semantics.quests[0].definition.initialStageRef = 'missing'; }],
      ['CAMPAIGN_LEGACY_STAGE', p => { p.semantics.quests[0].stages[0].legacyStep = 1; }],
      ['PROJECT_DUPLICATE_ID', p => { p.semantics.quests[0].definition.objectives[0].id = 'project'; }],
      ['CAMPAIGN_NAMESPACE_REQUIRED', p => { p.semantics.quests[0].namespaceRef = null; }],
      ['CAMPAIGN_STORAGE_KEY', p => { p.semantics.quests[0].storageKey = ''; }],
      ['CAMPAIGN_STORAGE_KEY', p => { p.semantics.quests[0].storageKey = 'é'.repeat(128); }],
      ['CAMPAIGN_QUEST_REFERENCE', p => { p.semantics.quests[0].definition.prerequisites = [{ questRef: 'missing', status: 'complete' }]; }],
      ['CAMPAIGN_SELF_PREREQUISITE', p => { p.semantics.quests[0].definition.prerequisites = [{ questRef: 'delivery-quest', status: 'none' }]; }],
      ['CAMPAIGN_NPC_REFERENCE', p => { p.semantics.quests[0].definition.transitions[0].npcRefs = ['missing']; }],
      ['CAMPAIGN_NPC_REFERENCE', p => { p.semantics.quests[0].definition.rewards[0].reputationNpcRef = 'missing'; p.semantics.quests[0].definition.rewards[0].reputationDelta = 1; }],
      ['CAMPAIGN_ACTOR_SCOPE', p => { p.semantics.npcs[0].dialogueRefs = ['missing']; }],
      ['CAMPAIGN_ACTOR_SCOPE', p => { p.semantics.dialogues[0].namespaceRef = null; }],
      ['CAMPAIGN_TRANSITION_REFERENCE', p => { p.semantics.nodes[0].entry.action.transitionRef = 'missing'; }],
      ['CAMPAIGN_TRANSITION_ACTOR', p => { p.semantics.nodes[0].entry.action.transitionRef = 'handover'; }],
      ['CAMPAIGN_CROSS_PROJECT', p => { p.semantics.namespaces[1].projectId = 'another'; }],
      ['CAMPAIGN_ACTION_PROPERTY', p => { p.semantics.nodes[0].entry.action.credits = 999; }],
      ['CAMPAIGN_QUEST_REFERENCE', p => { p.semantics.nodes[0].entry.action.questRef = 3; }],
      ['CAMPAIGN_QUEST_REFERENCE', p => { p.semantics.nodes[0].entry.action.questRef = 'missing'; }],
    ];
    for (const [code, mutate] of cases) {
      const project = campaignProjectFixture(); mutate(project);
      const original = serializeNpcProject(project), loaded = loadNpcProject(original);
      assert.equal(loaded.original, original); assert.ok(loaded.project);
      assert.ok(loaded.diagnostics.some(d => d.code === code), code + ': ' + JSON.stringify(loaded.diagnostics));
      assert.equal(indexProjectCampaigns(project).campaigns.size, 0, 'invalid drafts never expose executable resolved definitions');
    }
    const malformedScope = campaignProjectFixture(); malformedScope.semantics.namespaces[0].projectId = 'Uppercase';
    assert.ok(indexProjectCampaigns(malformedScope).diagnostics.some(d => d.code === 'CAMPAIGN_NAMESPACE_INVALID'));
    assert.throws(() => serializeNpcProject(malformedScope), { code: 'PROJECT_INVALID_SHAPE' });
  });

  it('keeps legacy profiles separate and refuses duplicate structured storage addresses', () => {
    const project = campaignProjectFixture(), quest = structuredClone(project.semantics.quests[0]);
    quest.id = 'second-quest'; quest.stages = quest.stages.map(stage => ({ ...stage, id: 'second-' + stage.id }));
    quest.stageRefs = quest.stages.map(stage => stage.id); quest.definition.initialStageRef = 'second-delivery';
    for (const objective of quest.definition.objectives) { objective.id = 'second-' + objective.id; objective.stageRef = 'second-' + objective.stageRef; }
    for (const reward of quest.definition.rewards) reward.id = 'second-' + reward.id;
    for (const transition of quest.definition.transitions) {
      transition.id = 'second-' + transition.id;
      if (transition.fromStageRef !== null) transition.fromStageRef = 'second-' + transition.fromStageRef;
      if (transition.toStageRef !== null) transition.toStageRef = 'second-' + transition.toStageRef;
      transition.objectiveRefs = transition.objectiveRefs.map(id => 'second-' + id);
      if (transition.rewardRef !== null) transition.rewardRef = 'second-' + transition.rewardRef;
    }
    project.semantics.quests.push(quest);
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_STORAGE_COLLISION'));
    quest.storageKey = 'second';
    assert.deepEqual(indexProjectCampaigns(project).diagnostics, []);
    project.semantics.quests[0].definition.prerequisites = [{ questRef: quest.id, status: 'complete' }];
    quest.definition.prerequisites = [{ questRef: 'delivery-quest', status: 'active' }];
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_PREREQUISITE_CYCLE'));
    quest.definition.prerequisites = [{ questRef: 'delivery-quest', status: 'none' }];
    assert.deepEqual(indexProjectCampaigns(project).diagnostics, []);
    assert.equal(projectCampaignDependencies(project, 'recruiter').campaigns.length, 2);
    project.semantics.quests[0].definition.prerequisites.push({ questRef: 'missing', status: 'complete' });
    quest.definition.prerequisites = [{ questRef: 'missing', status: 'active' }];
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_QUEST_REFERENCE'));
    project.semantics.quests[0].definition.prerequisites.pop();
    quest.definition.prerequisites = [{ questRef: 'delivery-quest', status: 'none' }];
    quest.profile = 'legacy-quest-key/v1';
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_QUEST_REFERENCE'));
    quest.profile = 'structured-quest/v1'; quest.namespaceRef = 'ns-other';
    project.semantics.namespaces.push({ id: 'ns-other', projectId: 'other', moduleId: 'main' });
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_CROSS_PROJECT'));
    project.semantics.quests[0].namespaceRef = null;
    assert.ok(indexProjectCampaigns(project).diagnostics.some(d => d.code === 'CAMPAIGN_CROSS_PROJECT'));
  });

  it('follows central prerequisites, quest objectives, NPC reputation and nested resource references with bounded cycles', () => {
    const project = campaignProjectFixture(), definition = project.semantics.quests[0].definition;
    definition.objectives.push({ id: 'event', name: 'Event', kind: 'extension-event', stageRef: 'claim', event: 'ship-destroyed', target: 'target' },
      { id: 'check', name: 'Check', kind: 'quest-status', stageRef: 'claim', questRef: 'delivery-quest', status: 'active' });
    definition.transitions[2].objectiveRefs = ['event', 'check'];
    definition.rewards[0].reputationNpcRef = 'commander'; definition.rewards[0].reputationDelta = 1;
    project.semantics.nodes[0].entry.custom = [{ resourceRef: 'asset' }, { resourceRef: 2 }, { questRef: false }, null, 'label'];
    project.semantics.resources = [{ id: 'asset', path: 'assets/test.txt', bytes: 0, sha256: '0'.repeat(64), private: false }];
    project.semantics.nodes[1].entry.objectiveQuestRef = 'legacy';
    project.semantics.nodes.push({ ...project.semantics.nodes[0], id: 'disabled', enabled: false, entry: { resourceRef: 'unused' } });
    const manifest = projectCampaignDependencies(project, 'recruiter');
    assert.deepEqual(manifest.resourceRefs, ['asset']);
    assert.deepEqual(manifest.extensionEvents, [{ questRef: 'delivery-quest', objectiveRef: 'event', event: 'ship-destroyed', target: 'target' }]);
    assert.equal(manifest.requiresOtherNpcs, true); assert.deepEqual(manifest.diagnostics, []);
    assert.ok(projectCampaignDependencies(project, 'missing').diagnostics.some(d => d.code === 'CAMPAIGN_NPC_REFERENCE'));
    project.semantics.nodes.forEach(node => { node.entry = {}; }); project.semantics.quests = [];
    assert.deepEqual(projectCampaignDependencies(project, 'trader').npcRefs, ['trader']);
    assert.equal(projectCampaignDependencies(project, 'trader').requiresOtherNpcs, false);
    project.semantics.nodes[0].entry.action = 'legacy'; project.semantics.nodes[1].entry.action = [];
    project.semantics.nodes[2].entry.action = { kind: 'hire' };
    assert.deepEqual(indexProjectCampaigns(project).diagnostics, []);
  });

  it('flags version-pinned modules and follows their transitive resources without claiming L12 execution', () => {
    const project = campaignProjectFixture();
    project.semantics.resources = ['art', 'audio', 'instance-resource'].map(id => ({ id, path: 'assets/' + id, bytes: 0, sha256: '0'.repeat(64), private: false }));
    project.semantics.modules = [
      { id: 'service', name: 'Service', version: '1.2', profile: 'future-service/v1', definition: { resourceRef: 'art', moduleRef: 'content', questRef: 'delivery-quest' } },
      { id: 'content', name: 'Content', version: '2', profile: 'future-content/v1', definition: { resourceRef: 'audio', moduleRef: 'service' } },
    ];
    project.semantics.moduleInstances = [{ id: 'service-at-recruiter', name: 'Service', moduleRef: 'service', version: '1.2', npcRef: 'recruiter', namespaceRef: 'ns-recruiter', parameters: { resourceRef: 'instance-resource' } }];
    project.semantics.nodes[1].entry.module = { moduleRef: 'service' };
    project.semantics.nodes[2].entry.unknown = { moduleRef: 1 };
    const manifest = projectCampaignDependencies(project, 'recruiter');
    assert.deepEqual(manifest.diagnostics, []);
    assert.deepEqual(manifest.resourceRefs, ['art', 'audio', 'instance-resource']);
    assert.deepEqual(manifest.modules, [
      { moduleRef: 'content', version: '2', profile: 'future-content/v1', execution: 'unavailable' },
      { moduleRef: 'service', version: '1.2', profile: 'future-service/v1', execution: 'unavailable' },
    ]);
    project.semantics.moduleInstances[0].version = '0';
    assert.ok(projectCampaignDependencies(project, 'recruiter').diagnostics.some(d => d.code === 'PROJECT_MODULE_VERSION'));
    project.semantics.modules[1].definition = { resourceRef: 'missing', moduleRef: 'missing-module' };
    const missing = projectCampaignDependencies(project, 'recruiter');
    assert.ok(missing.diagnostics.some(d => d.property === 'resourceRef'));
    assert.ok(missing.diagnostics.some(d => d.property === 'moduleRef'));
    project.semantics.npcs[0].dialogueRefs = ['missing-dialogue'];
    assert.ok(projectCampaignDependencies(project, 'recruiter').diagnostics.some(d => d.property === 'dialogueRefs'));
    project.semantics.moduleInstances[0].moduleRef = 'missing-module';
    assert.ok(projectCampaignDependencies(project, 'recruiter').diagnostics.some(d => d.property === 'moduleRef'));
  });
});
