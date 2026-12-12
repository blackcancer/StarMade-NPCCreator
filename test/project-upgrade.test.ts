/** Verify the committed migration corpus independently of current example builders. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { compileProjectPackage, createProjectSimulator } from '../src/index.js';
import { loadNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
// @ts-expect-error Browser module
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error Browser module
import { createProjectEditor } from '../ui/src/projectEditor.js';
// @ts-expect-error Browser module
import { createProjectStore } from '../ui/src/projectStore.js';

registerAllBlocks(Blockly);
function sample(path: string) {
  const json = readFileSync(new URL('../examples/projects/' + path, import.meta.url), 'utf8');
  const loaded = loadNpcProject(json);
  assert.deepEqual(loaded.diagnostics, []);
  assert.ok(loaded.project);
  assert.equal(serializeNpcProject(loaded.project), json);
  return loaded.project;
}

describe('Upgrade from v2.0.0', () => {
  // SHA-256 of JSON.stringify(workspace) at tag 90786daa, before migration.
  const cases = [
    ['welcome_kiosk', true, 'ad66f7f38c47d9b8f567d07f82548c5cb15050a9e444bdbe04ca13e8eb4b97f7'],
    ['toll_booth', true, '1f1cff10dacb74448b73e38f32bf709cdbd5b1e42a1f0f985ff6c33c557c98e4'],
    ['crew_recruiter', true, 'e16c654de51c29678ab7bce7ba955d83aa4d93b2d3f054f721aa4b42ce6a0c2f'],
    ['delivery_quest', false, 'f6fc16dd20277b5569f1e917a7829c5b063f1875e5705594c43a812b472601b3'],
    ['reputation_shop', false, '34247abe78fb362d1a90275e88fc8dc714beb57816dceaa4203630ab98e0445f'],
    ['guild_faction_hub', false, '801290c258cebc0c97aaab95b63d1307f14f4b22439e8bbd2da363a08d350132'],
  ] as const;
  for (const [name, typed, hash] of cases) {
    it('preserves the source, scope and export mode of ' + name, async () => {
      const project = sample('v2/' + name + '.project.json');
      const original = project.preservation.originals[0].source;
      assert.equal(createHash('sha256').update(original).digest('hex'), hash);
      const dialogue = project.semantics.dialogues[0];
      const scope = project.semantics.namespaces.find(ns => ns.id === dialogue.namespaceRef)!;
      assert.deepEqual([scope.projectId, scope.moduleId], [name, 'main']);
      const packed = compileProjectPackage(project, dialogue.id);
      if (typed) {
        assert.deepEqual(packed.diagnostics, []);
        assert.equal(packed.package!.scripts.length, 1);
        assert.ok(packed.package!.scripts[0].sourceMap.length);
      } else {
        assert.equal(packed.package, null);
        assert.ok(packed.diagnostics.some(d => d.code === 'PROJECT_OPAQUE_SEMANTICS'));
        const workspace = new Blockly.Workspace();
        let id = 0;
        try {
          const editor = createProjectEditor({ Blockly, workspace, store: createProjectStore(new IDBFactory()),
            targets: project.semantics.targets, allocate: () => 'new-' + ++id });
          assert.equal((await editor.open(serializeNpcProject(project), dialogue.id)).opened, true);
          assert.equal(editor.compile().lua, null);
          const exported = editor.compileLegacy();
          assert.equal(exported.legacy, true);
          assert.match(exported.lua, /function create/);
        } finally {
          workspace.dispose();
        }
      }
    });
  }
});

describe('Three-NPC delivery example', () => {
  it('rewards only the player with three blocks and detects an incorrect second reward', () => {
    const project = sample('delivery.json');
    const packed = compileProjectPackage(project, 'dialogue-recruiter');
    assert.deepEqual(packed.diagnostics, []);
    assert.equal(packed.package!.scripts.length, 3);
    const objective = project.semantics.quests[0].definition!.objectives[0];
    assert.deepEqual([objective.name, objective.typeId, objective.count], ['Armor delivery', 5, 3]);
    const result = createProjectSimulator(project, 'two-players').run();
    assert.equal(result.verdict, 'passed');
    assert.equal(result.assertions.length, 10);
    assert.equal(result.stubbed, false);
    const scenario = project.semantics.scenarios[0];
    const expected = scenario.expected.map(row => row.actor === 'Bob-commander' && row.kind === 'credits'
      ? { ...row, value: 125 } : row);
    const incorrect = createProjectSimulator(project, { ...scenario, expected }).run();
    assert.equal(incorrect.verdict, 'failed');
  });
});
