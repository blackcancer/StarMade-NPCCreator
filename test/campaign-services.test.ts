import assert from 'node:assert/strict';
import { createServiceModule } from '../src/project/ServiceModule.js';
import { indexProjectCampaigns, projectCampaignDependencies } from '../src/campaign/CampaignProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

function fixture() {
  const project = campaignProjectFixture();
  const module = createServiceModule({ id: 'delivery-service', name: 'Delivery fixture', version: '1.0.0', service: 'delivery', keyScope: 'none',
    bindings: { questId: 'delivery-quest', transitionId: 'handover' } });
  project.semantics.modules = [structuredClone(module)];
  project.semantics.moduleInstances = [{ id: 'delivery-instance', name: 'Delivery instance', moduleRef: module.id, version: module.version,
    npcRef: 'trader', namespaceRef: 'ns-trader', parameters: {} }];
  project.semantics.nodes[1].entry = { serviceInstanceRef: 'delivery-instance' };
  return project;
}

describe('Campaign closure of version-pinned service attachments', () => {
  it('includes centrally referenced campaigns and native-action modules, refusing missing or unknown service references', () => {
    const project = fixture(), before = JSON.stringify(project), dependency = projectCampaignDependencies(project, 'trader');
    assert.deepEqual(indexProjectCampaigns(project).diagnostics, []);
    assert.deepEqual(dependency.npcRefs, ['commander', 'recruiter', 'trader']);
    assert.deepEqual(dependency.modules, [{ moduleRef: 'delivery-service', version: '1.0.0', profile: 'npc-service/action/v1', execution: 'native-action' }]);
    assert.equal(JSON.stringify(project), before);
    project.semantics.nodes[1].entry.serviceInstanceRef = 'missing';
    assert.ok(indexProjectCampaigns(project).diagnostics.some(issue => issue.code === 'SERVICE_REFERENCE'));
    assert.equal(indexProjectCampaigns(project).campaigns.size, 0);
    assert.ok(projectCampaignDependencies(project, 'trader').diagnostics.some(issue => issue.code === 'SERVICE_REFERENCE'));
    project.semantics.nodes[1].entry.serviceInstanceRef = 'delivery-instance';
    project.semantics.modules[0].profile = 'future-service';
    const refused = projectCampaignDependencies(project, 'trader');
    assert.equal(refused.modules[0].execution, 'unavailable');
    assert.ok(refused.diagnostics.some(issue => issue.code === 'PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE'));
  });

  it('propagates host failures in both indexing and transitive inspection', () => {
    const project = fixture(), original = Object.hasOwn, failure = new Error('Campaign service host failure');
    Object.hasOwn = function (value, property) {
      if (value === project.semantics.nodes[1].entry) throw failure;
      return original(value, property);
    };
    try { assert.throws(() => indexProjectCampaigns(project), error => error === failure); }
    finally { Object.hasOwn = original; }
    let visits = 0;
    Object.hasOwn = function (value, property) {
      // The first resolver checks this field for recognition and closed shape.
      // Fail the next resolver, inside dependency traversal rather than indexing.
      if (value === project.semantics.nodes[1].entry && property === 'serviceInstanceRef' && ++visits === 3) throw failure;
      return original(value, property);
    };
    try { assert.throws(() => projectCampaignDependencies(project, 'trader'), error => error === failure); }
    finally { Object.hasOwn = original; }
    assert.equal(visits, 3); assert.equal(Object.hasOwn, original);
  });

  it('resolves derived stock preparation in campaign dependencies without treating it as a quest action', () => {
    const project = fixture();
    const merchant = createServiceModule({ id: 'merchant', name: 'Synthetic fixture merchant', version: '1.0.0', service: 'merchant', keyScope: 'namespace',
      bindings: { shopId: 'fixture', typeId: 5, count: 1, price: 25, cooldownId: '', cooldownMs: 0 } });
    project.semantics.modules.push(structuredClone(merchant));
    project.semantics.moduleInstances.push({ id: 'merchant-instance', name: 'Merchant', moduleRef: merchant.id, version: merchant.version,
      npcRef: 'trader', namespaceRef: 'ns-trader', parameters: {} });
    project.semantics.nodes.push({ ...project.semantics.nodes[1], id: 'stock-preparation', entry: { serviceStockInstanceRef: 'merchant-instance', stockCount: 3 } });
    const before = JSON.stringify(project), index = indexProjectCampaigns(project), dependencies = projectCampaignDependencies(project, 'trader');
    assert.deepEqual(index.diagnostics, []); assert.equal(index.campaigns.size, 1);
    assert.deepEqual(dependencies.diagnostics, []);
    assert.deepEqual(dependencies.modules.map(row => [row.moduleRef, row.execution]), [['delivery-service', 'native-action'], ['merchant', 'native-action']]);
    assert.deepEqual(dependencies.npcRefs, ['commander', 'recruiter', 'trader']);
    assert.equal(JSON.stringify(project), before);
    project.semantics.nodes.at(-1)!.entry.serviceStockInstanceRef = 'missing';
    assert.ok(projectCampaignDependencies(project, 'trader').diagnostics.some(issue => issue.code === 'SERVICE_REFERENCE' && issue.property === 'entry.serviceStockInstanceRef'));
  });
});
