/** Every shipped localized sample compiles and runs a fixture with authored independent assertions. */
import assert from 'node:assert/strict';
import { createLocalizedDialogueSample, LOCALIZED_DIALOGUE_SAMPLE, createLocalizedDisplaySample, LOCALIZED_DISPLAY_SAMPLE } from '../src/project/ProjectTextSamples.js';
import { projectTextReport } from '../src/project/ProjectTexts.js';
import { compileProjectPackage, projectDialogueIR, createProjectSimulator } from '../src/index.js';
import { simulationFixture } from './simulation-fixtures.js';

describe('Versioned localized dialogue sample', () => {
  it('runs translated live balances for two players independently and stops at the explicit localized continuation', () => {
    for (const locale of LOCALIZED_DISPLAY_SAMPLE.locales) {
      let next = 0;
      const project = createLocalizedDisplaySample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'balance-' + ++next, locale);
      assert.deepEqual(projectTextReport(project).diagnostics, []);
      assert.deepEqual(project.presentation.navigation.sample, { id: 'localized-balance', version: '1.0.0' });
      const dialogue = project.semantics.dialogues[0], projected = projectDialogueIR(project, dialogue.id), packed = compileProjectPackage(project, dialogue.id);
      assert.deepEqual(projected.diagnostics, []); assert.deepEqual(packed.diagnostics, []);
      assert.equal(packed.package!.locale, locale);
      assert.equal(projected.ir!.nodes[1].display!.labels!.reading, project.semantics.texts[2].values[locale]);
      assert.equal(projected.ir!.nodes[1].display!.labels!.continue, project.semantics.texts[4].values[locale]);
      const scenario = simulationFixture(); scenario.dialogueRef = dialogue.id;
      scenario.actors.alice.npcDefinitionId = dialogue.npcRef; scenario.actors.bob.npcDefinitionId = dialogue.npcRef;
      scenario.ports.npcs[0].definitionId = dialogue.npcRef;
      scenario.steps = [{ kind: 'enter', actor: 'alice', dialogueRef: dialogue.id, invocationId: 'balance-1' }, { kind: 'play', actor: 'alice' },
        { kind: 'choose', actor: 'alice', index: 0 }, { kind: 'play', actor: 'alice' },
        { kind: 'enter', actor: 'bob', dialogueRef: dialogue.id, invocationId: 'balance-2' }, { kind: 'play', actor: 'bob' },
        { kind: 'choose', actor: 'bob', index: 0 }, { kind: 'play', actor: 'bob' }];
      scenario.expected = [{ kind: 'credits', actor: 'alice', value: 100 }, { kind: 'credits', actor: 'bob', value: 100 },
        { kind: 'status', actor: 'alice', value: 'choice' }, { kind: 'status', actor: 'bob', value: 'choice' }];
      const result = createProjectSimulator(project, scenario).run();
      assert.equal(result.verdict, 'passed', JSON.stringify(result));
      const choices = result.inspection.trace.filter(row => row.kind === 'choice' && Object.hasOwn(row.result as object, 'choices'));
      assert.equal(choices.length, 4);
      for (const row of [choices[1], choices[3]]) assert.equal((row.result as any).choices[0].label, project.semantics.texts[4].values[locale]);
      scenario.steps.push({ kind: 'choose', actor: 'alice', index: 0 }, { kind: 'play', actor: 'alice' });
      scenario.expected[2] = { kind: 'status', actor: 'alice', value: 'ended' };
      assert.equal(createProjectSimulator(project, scenario).run().verdict, 'passed');
    }
  });
  it('runs the complete ordinary dialogue path in all six chosen languages, preserving the authored labels and all translations', () => {
    for (const locale of LOCALIZED_DIALOGUE_SAMPLE.locales) {
      let next = 0;
      const project = createLocalizedDialogueSample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'sample-' + ++next, locale);
      assert.deepEqual(projectTextReport(project).diagnostics, []);
      assert.deepEqual(project.presentation.navigation.sample, { id: 'localized-welcome', version: '1.0.0' });
      assert.equal(Object.keys(project.semantics.texts[0].values).length, 6);
      const dialogue = project.semantics.dialogues[0], projected = projectDialogueIR(project, dialogue.id), packed = compileProjectPackage(project, dialogue.id);
      assert.deepEqual(projected.diagnostics, []); assert.deepEqual(packed.diagnostics, []);
      assert.equal(packed.package!.locale, locale); assert.equal(packed.package!.scripts.length, 1);
      assert.equal(projected.ir!.nodes[0].text, project.semantics.texts[0].values[locale]);
      const scenario = simulationFixture();
      scenario.dialogueRef = dialogue.id;
      scenario.actors.alice.npcDefinitionId = dialogue.npcRef; scenario.actors.bob.npcDefinitionId = dialogue.npcRef;
      scenario.ports.npcs[0].definitionId = dialogue.npcRef;
      scenario.steps = [{ kind: 'enter', actor: 'alice', dialogueRef: dialogue.id, invocationId: 'sample-1' }, { kind: 'play', actor: 'alice' },
        { kind: 'choose', actor: 'alice', index: 0 }, { kind: 'play', actor: 'alice' }];
      scenario.expected = [{ kind: 'credits', actor: 'alice', value: 100 }, { kind: 'credits', actor: 'bob', value: 100 },
        { kind: 'status', actor: 'alice', value: 'ended' }];
      const result = createProjectSimulator(project, scenario).run();
      assert.equal(result.verdict, 'passed', JSON.stringify(result)); assert.equal(result.nativeQualified, false);
      const choices = result.inspection.trace.find(row => row.kind === 'choice')!.result as any;
      assert.equal(choices.choices[0].label, project.semantics.texts[1].values[locale]);
    }
  });
  it('does not interpret unknown/inherited locale names or invoke allocators after rejecting the locale', () => {
    let calls = 0; const allocate = () => 'sample-' + ++calls;
    createLocalizedDialogueSample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, allocate, 'en');
    const before = calls;
    for (const locale of ['xx', 'toString']) assert.throws(() => createLocalizedDialogueSample({} as any, allocate, locale), { code: 'PROJECT_SAMPLE_LOCALE' });
    createLocalizedDisplaySample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, allocate, 'en');
    const displayBefore = calls;
    for (const locale of ['xx', 'toString']) assert.throws(() => createLocalizedDisplaySample({} as any, allocate, locale), { code: 'PROJECT_SAMPLE_LOCALE' });
    assert.equal(calls, displayBefore);
    assert.ok(displayBefore > before);
  });
});
