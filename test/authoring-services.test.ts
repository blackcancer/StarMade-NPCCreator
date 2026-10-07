import assert from 'node:assert/strict';
import { createServiceModule } from '../src/project/ServiceModule.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { authoringIndex, authoringReferences } from '../ui/src/authoringModel.js';

function fixture(service: 'delivery' | 'recruitment' = 'delivery') {
  const project = campaignProjectFixture();
  const module = createServiceModule({ id: 'service', name: 'Service fixture', version: '1.0.0', service, keyScope: 'none',
    bindings: service === 'delivery' ? { questId: 'delivery-quest', transitionId: 'handover' } : {} });
  project.semantics.modules = [structuredClone(module)];
  project.semantics.moduleInstances = [{ id: 'instance', name: 'Instance', moduleRef: 'service', version: '1.0.0',
    npcRef: 'trader', namespaceRef: 'ns-trader', parameters: {} }];
  project.semantics.nodes[1].entry = { serviceInstanceRef: 'instance' };
  return project;
}

describe('Central service authoring references', () => {
  it('indexes inert service drafts and derived stock references without trusting arbitrary draft JSON', () => {
    const project = fixture(), node = project.semantics.nodes[1];
    project.semantics.nodes.splice(1, 1); project.semantics.dialogues[1].rootNodeRef = null;
    project.semantics.drafts.push({ id: node.id, dialogueRef: node.dialogueRef, profile: 'blockly-draft/v1', blockId: 'dormant-service',
      definition: { type: 'npc_campaign_transition', enabled: false, serviceReference: { entry: node.entry } } });
    const before = JSON.stringify(project), index = authoringIndex(project, node.dialogueRef);
    assert.deepEqual(authoringReferences(index, node.id).outgoing.filter((row: any) => row.property.startsWith('definition.')).map((row: any) =>
      [row.targetKind, row.resolved]), [['moduleInstance', true], ['quest', true], ['transition', true]]);
    assert.equal(JSON.stringify(project), before);
    const definition = project.semantics.drafts[0].definition;
    for (const marker of [null, { entry: { arbitrary: 'instance' } }, { entry: { serviceInstanceRef: 1 } }]) {
      definition.serviceReference = marker;
      assert.deepEqual(authoringReferences(authoringIndex(project, node.dialogueRef), node.id).outgoing
        .filter((row: any) => row.property.startsWith('definition.')), []);
    }
    const merchant = createServiceModule({ id: 'stock', name: 'Stock', version: '1.0.0', service: 'merchant', keyScope: 'instance',
      bindings: { shopId: 'shop', typeId: 5, count: 1, price: 25, cooldownId: '', cooldownMs: 0 } });
    project.semantics.modules = [merchant]; project.semantics.moduleInstances[0].moduleRef = merchant.id;
    definition.serviceReference = { entry: { serviceStockInstanceRef: 'instance', stockCount: 1 } };
    assert.deepEqual(authoringReferences(authoringIndex(project, node.dialogueRef), node.id).outgoing.filter((row: any) => row.property.startsWith('definition.'))
      .map((row: any) => [row.property, row.targetKind, row.resolved]), [['definition.serviceReference.entry.serviceStockInstanceRef', 'moduleInstance', true]]);
    delete definition.serviceReference;
    definition.arbitrary = { serviceInstanceRef: 'instance' };
    assert.deepEqual(authoringReferences(authoringIndex(project, node.dialogueRef), node.id).outgoing.filter((row: any) => row.property.startsWith('definition.')), []);
    const original = Object.hasOwn, failure = new Error('Draft inspector host failure');
    Object.hasOwn = function (value, key) { if (value === definition) throw failure; return original(value, key); };
    try { assert.throws(() => authoringIndex(project, node.dialogueRef), error => error === failure); }
    finally { Object.hasOwn = original; }
  });
  it('navigates the instance, module, quest and transition without inspecting arbitrary input strings', () => {
    const project = fixture(), before = JSON.stringify(project), index = authoringIndex(project, 'dialogue-trader');
    assert.deepEqual(authoringReferences(index, 'root-trader').outgoing.filter((r: any) => r.property.startsWith('entry.')).map((r: any) =>
      [r.targetKind, r.resolved]), [['moduleInstance', true], ['quest', true], ['transition', true]]);
    assert.equal(authoringReferences(index, 'instance').outgoing.find((r: any) => r.property === 'moduleRef').targetId, 'service');
    assert.equal(JSON.stringify(project), before);
    const hire = authoringIndex(fixture('recruitment'), 'dialogue-trader');
    assert.deepEqual(authoringReferences(hire, 'root-trader').outgoing.filter((r: any) => r.property.startsWith('entry.')).map((r: any) => r.targetKind), ['moduleInstance']);
    project.semantics.nodes[1].entry.serviceInstanceRef = 'missing';
    const invalid = authoringIndex(project, 'dialogue-trader');
    assert.equal(authoringReferences(invalid, 'root-trader').outgoing.find((r: any) => r.property === 'entry.serviceInstanceRef').resolved, false);
    assert.ok(invalid.diagnostics.some((d: any) => d.code === 'SERVICE_REFERENCE'));
  });

  it('does not misclassify a service resolver host failure as an unresolved semantic reference', () => {
    const project = fixture(), original = Object.getOwnPropertyDescriptors, failure = new Error('Service inspector host failure');
    Object.getOwnPropertyDescriptors = function (value: any): any {
      if (value === project.semantics.modules[0]) throw failure;
      return original(value);
    };
    try { assert.throws(() => authoringIndex(project, 'dialogue-trader'), error => error === failure); }
    finally { Object.getOwnPropertyDescriptors = original; }
    assert.equal(Object.getOwnPropertyDescriptors, original);
  });
});
