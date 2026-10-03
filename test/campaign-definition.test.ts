/** Independent structured-quest admission and graph expectations; no native execution is implied. */
import assert from 'node:assert/strict';
import { decodeCampaignDefinition, validateCampaignStructure, campaignSemanticDescriptor, CAMPAIGN_LIMITS } from '../src/campaign/CampaignDefinition.js';

import { campaignDefinitionFixture } from './campaign-fixtures.js';

describe('Structured campaign definition admission', () => {
  it('admits the complete lifecycle as caller-owned data with independent stage and NPC identities', () => {
    const input = campaignDefinitionFixture(), decoded = decodeCampaignDefinition(input);
    assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.definition, input);
    input.transitions[0].name = 'Renamed'; assert.equal(decoded.definition.transitions[0].name, 'Accept');
    assert.deepEqual(validateCampaignStructure(decoded.definition, ['delivery', 'claim']), []);
  });
  it('refuses executable, malformed, incomplete, future and unbounded definitions without partial admission', () => {
    for (const input of [null, [], {}, { ...campaignDefinitionFixture(), version: 2 },
      { ...campaignDefinitionFixture(), hidden: 'source' }, { ...campaignDefinitionFixture(), cooldownMs: -1 },
      { ...campaignDefinitionFixture(), initialStageRef: '' }, { ...campaignDefinitionFixture(), repeatability: 'always' },
      { ...campaignDefinitionFixture(), prerequisites: null }, { ...campaignDefinitionFixture(), objectives: [false] },
      { ...campaignDefinitionFixture(), objectives: [{ ...campaignDefinitionFixture().objectives[0], kind: 'custom-code' }] },
      { ...campaignDefinitionFixture(), prerequisites: [{ questRef: 'other', status: 'unknown' }] },
      { ...campaignDefinitionFixture(), transitions: [{ ...campaignDefinitionFixture().transitions[0], npcRefs: [] }] }]) {
      const decoded = decodeCampaignDefinition(input); assert.equal(decoded.definition, null); assert.ok(decoded.diagnostics.length > 0);
    }
    const getter = { ...campaignDefinitionFixture() }; let calls = 0;
    Object.defineProperty(getter, 'version', { enumerable: true, get() { calls++; return 1; } });
    assert.equal(getter.version, 1); assert.equal(calls, 1, 'the accessor trap must be armed'); calls = 0;
    assert.equal(decodeCampaignDefinition(getter).definition, null); assert.equal(calls, 0);
  });
  it('diagnoses broken stages, outcomes, ownership and references without treating a menu cycle as a quest transition', () => {
    const input = campaignDefinitionFixture(), valid = decodeCampaignDefinition(input).definition;
    assert.ok(validateCampaignStructure(valid, ['claim']).some(d => d.code === 'CAMPAIGN_STAGE_REFERENCE'));
    const broken = structuredClone(valid); broken.transitions[1].objectiveRefs = ['missing'];
    assert.ok(validateCampaignStructure(broken, ['delivery', 'claim']).some(d => d.code === 'CAMPAIGN_OBJECTIVE_REFERENCE'));
    broken.transitions[2].rewardRef = 'missing';
    assert.ok(validateCampaignStructure(broken, ['delivery', 'claim']).some(d => d.code === 'CAMPAIGN_REWARD_REFERENCE'));
    const unreachable = structuredClone(valid); unreachable.transitions.splice(1, 1);
    assert.ok(validateCampaignStructure(unreachable, ['delivery', 'claim']).some(d => d.code === 'CAMPAIGN_STAGE_UNREACHABLE'));
  });
  it('keeps semantic descriptors independent of mutable display labels and object key insertion order', () => {
    const first = decodeCampaignDefinition(campaignDefinitionFixture()).definition, renamed = structuredClone(first);
    renamed.objectives[0].name = 'Translated ore'; renamed.transitions[0].name = 'Translated start'; renamed.rewards[0].name = 'Translated reward';
    assert.equal(campaignSemanticDescriptor(first), campaignSemanticDescriptor(renamed));
    renamed.rewards[0].credits = 26; assert.notEqual(campaignSemanticDescriptor(first), campaignSemanticDescriptor(renamed));
  });

  it('rejects duplicate stable identities, inconsistent rewards, oversized labels and bounded collection overflow', () => {
    const cases = [
      ['CAMPAIGN_DUPLICATE_ID', p => { p.rewards[0].id = p.objectives[0].id; }],
      ['CAMPAIGN_DUPLICATE_ID', p => { p.prerequisites = [{ questRef: 'prior', status: 'complete' }, { questRef: 'prior', status: 'failed' }]; }],
      ['CAMPAIGN_DUPLICATE_ID', p => { p.transitions[0].npcRefs.push('recruiter'); }],
      ['CAMPAIGN_DUPLICATE_ID', p => { p.transitions[1].objectiveRefs.push('deliver-ore'); }],
      ['CAMPAIGN_ITEM_REWARD', p => { p.rewards[0].typeId = 5; }],
      ['CAMPAIGN_ITEM_REWARD', p => { p.rewards[0].count = 5; }],
      ['CAMPAIGN_REPUTATION_REWARD', p => { p.rewards[0].reputationDelta = 1; }],
      ['CAMPAIGN_REPUTATION_REWARD', p => { p.rewards[0].reputationNpcRef = 'commander'; }],
      ['CAMPAIGN_LABEL', p => { p.objectives[0].name = 5; }],
      ['CAMPAIGN_LABEL', p => { p.objectives[0].name = 'x'.repeat(1025); }],
      ['CAMPAIGN_COLLECTION_LIMIT', p => { p.transitions[0].npcRefs = Array.from({ length: CAMPAIGN_LIMITS.actors + 1 }, (_, i) => 'npc' + i); }],
      ['CAMPAIGN_NUMBER', p => { p.cooldownMs = 2147483647001; }],
      ['CAMPAIGN_NUMBER', p => { p.objectives[0].count = 0.5; }],
      ['CAMPAIGN_NUMBER', p => { p.objectives[0].typeId = '5'; }],
      ['CAMPAIGN_OBJECTIVE_KIND', p => { p.objectives[0].kind = 3; }],
    ];
    for (const [code, mutate] of cases) {
      const input = campaignDefinitionFixture(); mutate(input);
      const decoded = decodeCampaignDefinition(input); assert.equal(decoded.definition, null); assert.ok(decoded.diagnostics.some(d => d.code === code), code);
    }
    const proxy = new Proxy({}, { getPrototypeOf() { throw new Error('host inspection refused'); } });
    assert.deepEqual(decodeCampaignDefinition(proxy), { definition: null, diagnostics: [{ code: 'CAMPAIGN_INVALID_JSON', property: '' }] });
    const tooLarge = campaignDefinitionFixture(); tooLarge.hidden = 'x'.repeat(CAMPAIGN_LIMITS.bytes);
    assert.equal(decodeCampaignDefinition(tooLarge).diagnostics[0].code, 'PROJECT_BYTE_LIMIT');
    const valid = campaignDefinitionFixture(); valid.rewards[0].typeId = 5; valid.rewards[0].count = 1;
    valid.rewards[0].reputationNpcRef = 'commander'; valid.rewards[0].reputationDelta = -1;
    valid.objectives.push({ id: 'where', name: 'Where', kind: 'at-block', stageRef: 'delivery', x: -2147483648, y: 0, z: 2147483647 },
      { id: 'funds', name: 'Funds', kind: 'credits', stageRef: 'delivery', amount: Number.MAX_SAFE_INTEGER },
      { id: 'hold', name: 'Hold', kind: 'hold-items', stageRef: 'delivery', typeId: 32767, count: 2147483647 },
      { id: 'quest', name: 'Other quest', kind: 'quest-status', stageRef: 'delivery', questRef: 'prior', status: 'complete' },
      { id: 'event', name: 'Event', kind: 'extension-event', stageRef: 'delivery', event: 'background', target: '' });
    assert.deepEqual(decodeCampaignDefinition(valid).diagnostics, []);
  });

  it('diagnoses every lifecycle shape and central objective/reward ownership error', () => {
    const cases = [
      ['CAMPAIGN_START_RULE', p => { p.transitions[0].fromStageRef = 'delivery'; }],
      ['CAMPAIGN_START_RULE', p => { p.transitions[0].toStageRef = 'claim'; }],
      ['CAMPAIGN_START_RULE', p => { p.transitions[0].objectiveRefs = ['deliver-ore']; }],
      ['CAMPAIGN_START_RULE', p => { p.transitions[0].rewardRef = 'delivery-bonus'; }],
      ['CAMPAIGN_SOURCE_STAGE', p => { p.transitions[1].fromStageRef = null; }],
      ['CAMPAIGN_TARGET_STAGE', p => { p.transitions[1].toStageRef = null; }],
      ['CAMPAIGN_TARGET_STAGE', p => { p.transitions[2].toStageRef = 'claim'; }],
      ['CAMPAIGN_TERMINAL_EFFECT', p => { p.transitions[3].objectiveRefs = ['deliver-ore']; }],
      ['CAMPAIGN_TERMINAL_EFFECT', p => { p.transitions[4].rewardRef = 'delivery-bonus'; }],
      ['CAMPAIGN_OBJECTIVE_STAGE', p => { p.objectives[0].stageRef = 'claim'; }],
      ['CAMPAIGN_REWARD_OWNER', p => { p.transitions[1].rewardRef = 'delivery-bonus'; }],
      ['CAMPAIGN_START_REQUIRED', p => { p.transitions.shift(); }],
      ['CAMPAIGN_OUTCOME_REQUIRED', p => { p.transitions.splice(2, 1); }],
      ['CAMPAIGN_DELIVERY_OVERFLOW', p => { p.objectives[0].count = 2147483647; p.objectives.push({ ...p.objectives[0], id: 'extra' }); p.transitions[1].objectiveRefs.push('extra'); }],
    ];
    for (const [code, mutate] of cases) {
      const input = campaignDefinitionFixture(); mutate(input);
      assert.ok(validateCampaignStructure(decodeCampaignDefinition(input).definition, ['delivery', 'claim']).some(d => d.code === code), code);
    }
  });

  it('permits effect-free branching cycles with exits but blocks receipt reuse and terminal-free subgraphs', () => {
    const input = campaignDefinitionFixture(); input.objectives[0].kind = 'hold-items';
    input.transitions.push({ id: 'back', name: 'Back', kind: 'advance', npcRefs: ['trader'], fromStageRef: 'claim', toStageRef: 'delivery', objectiveRefs: [], rewardRef: null },
      { id: 'shortcut', name: 'Shortcut', kind: 'advance', npcRefs: ['trader'], fromStageRef: 'delivery', toStageRef: 'claim', objectiveRefs: [], rewardRef: null });
    assert.deepEqual(validateCampaignStructure(decodeCampaignDefinition(input).definition, ['delivery', 'claim']), []);
    input.objectives[0].kind = 'deliver-items';
    assert.ok(validateCampaignStructure(decodeCampaignDefinition(input).definition, ['delivery', 'claim']).some(d => d.code === 'CAMPAIGN_EFFECT_CYCLE'));
    input.objectives[0].kind = 'hold-items'; input.transitions = input.transitions.filter(t => !['complete', 'fail', 'abandon'].includes(t.kind)); input.rewards = [];
    assert.ok(validateCampaignStructure(decodeCampaignDefinition(input).definition, ['delivery', 'claim']).some(d => d.code === 'CAMPAIGN_TERMINAL_UNREACHABLE'));
  });
});
