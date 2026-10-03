/** Owned business-only fixtures; block ID 5 is an explicit test choice, not a redistributed game catalog. */
import { createNpcProject } from '../src/project/NpcProject.js';
import type { NpcProject } from '../src/project/ProjectTypes.js';
type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;

export function campaignDefinitionFixture() {
  return {
    version: 1, initialStageRef: 'delivery', repeatability: 'after-terminal', cooldownMs: 1000,
    prerequisites: [],
    objectives: [{ id: 'deliver-ore', name: 'Ore delivery', kind: 'deliver-items', stageRef: 'delivery', typeId: 5, count: 3 }],
    rewards: [{ id: 'delivery-bonus', name: 'Delivery reward', credits: 25, typeId: 0, count: 0, reputationNpcRef: null, reputationDelta: 0 }],
    transitions: [
      { id: 'accept', name: 'Accept', kind: 'start', npcRefs: ['recruiter'], fromStageRef: null, toStageRef: 'delivery', objectiveRefs: [], rewardRef: null },
      { id: 'handover', name: 'Deliver', kind: 'advance', npcRefs: ['trader'], fromStageRef: 'delivery', toStageRef: 'claim', objectiveRefs: ['deliver-ore'], rewardRef: null },
      { id: 'claim-reward', name: 'Claim', kind: 'complete', npcRefs: ['commander'], fromStageRef: 'claim', toStageRef: null, objectiveRefs: [], rewardRef: 'delivery-bonus' },
      { id: 'abandon', name: 'Abandon', kind: 'abandon', npcRefs: ['recruiter'], fromStageRef: 'delivery', toStageRef: null, objectiveRefs: [], rewardRef: null },
      { id: 'fail', name: 'Fail', kind: 'fail', npcRefs: ['trader'], fromStageRef: 'delivery', toStageRef: null, objectiveRefs: [], rewardRef: null },
    ],
  };
}

export function campaignProjectFixture(): Mutable<NpcProject> {
  const project = createNpcProject('Delivery campaign', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project') as Mutable<NpcProject>;
  project.semantics.namespaces = ['shared', 'recruiter', 'trader', 'commander'].map(moduleId => ({ id: 'ns-' + moduleId, projectId: 'campaign', moduleId }));
  project.semantics.npcs = ['recruiter', 'trader', 'commander'].map(id => ({ id, name: 'NPC', dialogueRefs: ['dialogue-' + id] }));
  project.semantics.dialogues = project.semantics.npcs.map(npc => ({ id: 'dialogue-' + npc.id, name: 'Dialogue', npcRef: npc.id,
    namespaceRef: 'ns-' + npc.id, rootNodeRef: 'root-' + npc.id, persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['campaigns'] } }));
  const transitions = ['accept', 'handover', 'claim-reward'];
  project.semantics.nodes = project.semantics.npcs.map((npc, i) => ({ id: 'root-' + npc.id, dialogueRef: 'dialogue-' + npc.id,
    enabled: true, kind: 'text', textRef: 'text-' + npc.id, duration: 0, choiceRefs: [],
    reactions: [0, 1].map(code => ({ code, nodeRef: 'result-' + npc.id })), opaqueRef: null,
    entry: { action: { kind: 'campaign-transition', questRef: 'delivery-quest', transitionRef: transitions[i] } } }));
  project.semantics.texts = project.semantics.npcs.map(npc => ({ id: 'text-' + npc.id, key: 'text-' + npc.id, values: { en: 'Hello' }, placeholders: [] }));
  project.semantics.nodes.push(...project.semantics.npcs.map(npc => ({ id: 'result-' + npc.id, dialogueRef: 'dialogue-' + npc.id,
    enabled: true, kind: 'text' as const, textRef: 'text-' + npc.id, duration: 0, choiceRefs: [], reactions: [], opaqueRef: null, entry: {} })));
  project.semantics.quests = [{ id: 'delivery-quest', name: 'Deliver ore', profile: 'structured-quest/v1', namespaceRef: 'ns-shared', storageKey: 'delivery',
    stages: [{ id: 'delivery', name: 'Deliver', legacyStep: null }, { id: 'claim', name: 'Claim', legacyStep: null }],
    stageRefs: ['delivery', 'claim'], definition: campaignDefinitionFixture() }];
  return project;
}
