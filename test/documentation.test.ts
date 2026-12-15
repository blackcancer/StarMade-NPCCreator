/** Execute the published Markdown examples against the actual public API. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import * as api from '../src/index.js';

describe('Automated qualification commands', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

  it('provides a quick covered feedback loop without replacing release qualification', () => {
    assert.equal(scripts['test:quick'], 'npm run test:live:unit && npm run test:coverage:runtime');
    assert.equal(scripts.prepublishOnly, 'npm run test:qualification');
  });

  it('keeps every release gate sequential and stops on the first failure', () => {
    assert.equal(scripts['test:qualification'], [
      'test:live:unit', 'test:security', 'build', 'test:coverage:offline-build', 'test:coverage:runtime', 'test:coverage:lua-preview',
      'test:coverage:projects', 'test:coverage:authoring', 'test:coverage:simulation',
      'test:coverage:campaigns', 'test:coverage:campaign-runtime', 'test:coverage:performance',
      'test:performance:core', 'test:performance:native', 'test:distribution', 'test:profile:geometry', 'test:example', 'test:browser', 'test:performance:chromium', 'test:examples:native', 'test:simulation:native',
      'test:runtime:native', 'test:catalog:native', 'test:texts:native', 'test:trade:native', 'test:services:native', 'test:sequences:native', 'test:contracts:all',
    ].map(name => `npm run ${name}`).join(' && '));
  });

  it('measures all fresh-process workloads and covers both sides of the process boundary', () => {
    const gate = scripts['test:performance:core'];
    assert.ok(gate.startsWith('NODE_OPTIONS=--max-semi-space-size=4 c8 '));
    assert.ok(gate.includes("--include='test/runtime/{core-sample,core-performance.qualification}.mjs'"));
    assert.ok(gate.includes("--exclude=''"));
    assert.ok(gate.includes('--per-file --100'));
    assert.ok(gate.endsWith('node --test test/runtime/core-performance.qualification.mjs'));
  });

  it('requires a clean offline distribution and sequential browser fixtures', () => {
    const gate = scripts['test:distribution'];
    assert.ok(scripts['test:profile:geometry'].includes('--per-file --100'));
    assert.ok(scripts['test:profile:geometry'].endsWith('node --test test/runtime/profile-geometry.qualification.mjs'));
    assert.ok(gate.includes("--include='test/runtime/distribution.qualification.mjs'"));
    assert.ok(gate.includes("--exclude=''"));
    assert.ok(gate.includes('--per-file --100'));
    assert.ok(gate.endsWith('--test test/runtime/distribution.qualification.mjs'));
    assert.ok(scripts['test:browser'].endsWith('node --test --test-concurrency=1 test/browser/*.qualification.mjs'));
  });

  it('requires complete offline build coverage including its wrapper and test without exclusions', () => {
    assert.match(scripts['test:coverage:offline-build'], /--include='ui\/\{build,offlineBuild\}\.mjs'/);
    assert.match(scripts['test:coverage:offline-build'], /--include='test\/offline-build\.test\.mjs'/);
    assert.match(scripts['test:coverage:offline-build'], /--per-file --100/);
    assert.match(scripts['test:coverage:offline-build'], /--exclude=''/);
    assert.match(scripts['test:coverage:offline-build'], /node node_modules\/\.bin\/mocha test\/offline-build\.test\.mjs$/);
  });

  it('blocks release on complete Lua presentation, its unchanged colorizer and assertions without exclusions', () => {
    assert.match(scripts['test:coverage:lua-preview'], /--include='ui\/src\/\{luaPreview,highlight\}\.js'/);
    assert.match(scripts['test:coverage:lua-preview'], /--include='test\/lua-preview\.test\.mjs'/);
    assert.match(scripts['test:coverage:lua-preview'], /--per-file --100/);
    assert.match(scripts['test:coverage:lua-preview'], /--exclude=''/);
    assert.match(scripts['test:coverage:lua-preview'], /node node_modules\/\.bin\/mocha test\/lua-preview\.test\.mjs$/);
  });

  it('makes late UI rejections fatal and covers the shared lifetime in both runtime and project scopes', () => {
    for (const name of ['runtime', 'projects', 'authoring', 'simulation']) {
      assert.match(scripts['test:coverage:' + name], /node --unhandled-rejections=strict --import tsx\/esm/);
      assert.match(scripts['test:coverage:' + name], /--per-file --100/);
      assert.match(scripts['test:coverage:' + name], /--exclude=''/);
    }
    assert.match(scripts['test:coverage:runtime'], /editorScheduling,projectUiLifetime,projectTasks,toolbox/);
    assert.match(scripts['test:coverage:projects'], /--include='ui\/src\/project\*\.js'/);
  });

  it('blocks project qualification on every new executable project and browser adapter file', () => {
    assert.match(scripts['test:coverage:projects'], /--include='src\/project\/\*\.ts'/);
    assert.match(scripts['test:coverage:projects'], /--include='ui\/src\/project\*\.js'/);
    assert.match(scripts['test:coverage:projects'], /--include='test\/project-\*\.test\.ts'/);
    assert.match(scripts['test:coverage:projects'], /--per-file --100/);
    assert.match(scripts['test:coverage:projects'], /--exclude=''/);
  });

  it('requires composed offers to run on the installed native economy without weakening coverage', () => {
    assert.match(scripts['test:trade:native'], /--include='test\/runtime\/trade-native\.qualification\.mjs'/);
    assert.match(scripts['test:trade:native'], /--per-file --100/);
    assert.match(scripts['test:trade:native'], /--exclude=''/);
    assert.match(scripts['test:trade:native'], /--test test\/runtime\/trade-native\.qualification\.mjs$/);
  });

  it('requires native service reuse with an independent, fully covered driver in the sequential release chain', () => {
    assert.match(scripts['test:services:native'], /--include='test\/runtime\/services-native\.qualification\.mjs'/);
    assert.match(scripts['test:services:native'], /--per-file --100/);
    assert.match(scripts['test:services:native'], /--exclude=''/);
    assert.match(scripts['test:services:native'], /--test test\/runtime\/services-native\.qualification\.mjs$/);
    assert.ok(scripts['test:qualification'].includes('npm run test:services:native &&'));
  });

  it('accounts for every owned native Java fixture across mandatory blocking coverage gates', () => {
    const shared = ['GeneratedHookGraphFixture.java', 'GeneratedLuaTextFixture.java', 'HookResultGuardFixture.java',
      'WorldResultRoutingFixture.java', 'NativeEconomyFixture.java', 'NativePlayerSaveFixture.java', 'NativeCargoSaveFixture.java'];
    assert.deepEqual(readdirSync(new URL('./runtime/java/', import.meta.url)).sort(),
      [...shared, 'NativeScaleFixture.java', 'NativeTollFixture.java', 'NativeBoundedWaitFixture.java', 'NativeMovementSequenceFixture.java'].sort());
    const scale = readFileSync(new URL('./runtime/scale-native.qualification.mjs', import.meta.url), 'utf8');
    assert.ok(scale.includes("new URL('java/NativeScaleFixture.java', import.meta.url)"));
    assert.ok(scale.includes("for (const type of ['LINE', 'BRANCH'])"));
    assert.ok(scale.includes("assert.equal(Number(counter[1]), 0"));
    assert.ok(scripts['test:performance:native'].includes("--include='test/runtime/scale-native.qualification.mjs'"));
    assert.ok(scripts['test:performance:native'].includes('--per-file --100'));
    assert.ok(scripts['test:performance:native'].endsWith('--test test/runtime/scale-native.qualification.mjs'));
    const hooks = readFileSync(new URL('./runtime/hooks-native.qualification.ts', import.meta.url), 'utf8');
    for (const name of shared) assert.ok(hooks.includes("'" + name + "'"), 'shared Java source missing from its gate');
    const services = readFileSync(new URL('./runtime/services-native.qualification.mjs', import.meta.url), 'utf8');
    assert.ok(services.includes("new URL('java/NativeTollFixture.java',import.meta.url)"));
    assert.ok(services.includes("for(const type of ['LINE','BRANCH'])"));
    assert.ok(services.includes("assert.equal(Number(counter[1]),0,type+' coverage must be 100%')"));
    assert.ok(scripts['test:qualification'].includes('npm run test:runtime:native &&'));
    assert.ok(scripts['test:qualification'].includes('npm run test:services:native &&'));
    const sequences = readFileSync(new URL('./runtime/sequences-native.qualification.mjs', import.meta.url), 'utf8');
    assert.ok(sequences.includes("new URL('java/NativeBoundedWaitFixture.java', import.meta.url)"));
    assert.ok(sequences.includes("for (const type of ['LINE', 'BRANCH'])"));
    assert.ok(sequences.includes("assert.equal(Number(counter[1]), 0, type + ' coverage must be 100%')"));
    assert.ok(sequences.includes("new URL('java/NativeMovementSequenceFixture.java', import.meta.url)"));
    assert.ok(sequences.includes('sourcefile name="NativeMovementSequenceFixture.java"'));
    assert.ok(sequences.includes("assert.equal(Number(counter[1]), 0, type + ' movement coverage must be 100%')"));
    assert.ok(scripts['test:qualification'].includes('npm run test:sequences:native &&'));
    assert.match(scripts['test:sequences:native'], /--include='test\/runtime\/sequences-native\.qualification\.mjs'/);
    assert.match(scripts['test:sequences:native'], /--per-file --100/);
    assert.match(scripts['test:sequences:native'], /--exclude=''/);
    assert.match(scripts['test:sequences:native'], /--test test\/runtime\/sequences-native\.qualification\.mjs$/);
  });

  it('pins native sequence execution to the selected server JVM and original Java 21 fixtures', () => {
    const sequences = readFileSync(new URL('./runtime/sequences-native.qualification.mjs', import.meta.url), 'utf8');
    assert.ok(sequences.includes("const runtimeHome = '/opt/starmade-java/jre21'"));
    assert.ok(sequences.includes("const fixtureTarget = ['--source', '21', '--target', '21', '--system', runtimeHome]"));
    assert.equal([...sequences.matchAll(/'jdk.compiler\/com.sun.tools.javac.Main', \.\.\.fixtureTarget/g)].length, 4);
    assert.equal([...sequences.matchAll(/spawnSync\(executable, args/g)].length, 2);
    assert.equal([...sequences.matchAll(/\.readUInt16BE\(6\), 65/g)].length, 2);
    assert.ok(sequences.includes('native qualification requires the selected server JVM 21'));
    assert.ok(sequences.includes('jvm-profile.json'));
    assert.ok(sequences.includes("'-Djava.security.manager=allow'"));
    assert.ok(sequences.includes('GENERATION_REAL_JVM_FIELD_PERMISSION_DENIAL_CONFIRMED'));
    assert.ok(sequences.includes('GENERATION_RESTORED_FIELD_PERMISSION_ADMITS_WITHOUT_REPLAYED_EFFECT_CONFIRMED'));
  });

  it('blocks authoring qualification on the complete interface and assertion scope without exclusions', () => {
    assert.match(scripts['test:coverage:authoring'], /--include='ui\/src\/authoring\*\.js'/);
    assert.match(scripts['test:coverage:authoring'], /--include='test\/authoring-\*\.test\.ts'/);
    assert.match(scripts['test:coverage:authoring'], /--per-file --100/);
    assert.match(scripts['test:coverage:authoring'], /--exclude=''/);
  });

  it('blocks simulation independently on every interpreter/UI/assertion file and the installed-runtime differential', () => {
    for (const scope of ['src/simulation/*.ts', 'src/cli/SimulationCommand.ts', 'ui/src/simulation*.js', 'test/simulation-*.ts'])
      assert.ok(scripts['test:coverage:simulation'].includes("--include='" + scope + "'"));
    for (const gate of ['test:coverage:simulation', 'test:simulation:native']) {
      assert.match(scripts[gate], /--per-file --100/); assert.match(scripts[gate], /--exclude=''/);
    }
    assert.match(scripts['test:simulation:native'], /--include='test\/runtime\/simulation-native\.qualification\.mjs'/);
  });

  it('blocks campaigns on every owned rule/project/planner and assertion file without excluding helpers', () => {
    for (const scope of ['src/campaign/*.ts', 'test/campaign-*.ts'])
      assert.ok(scripts['test:coverage:campaigns'].includes("--include='" + scope + "'"));
    assert.match(scripts['test:coverage:campaigns'], /--per-file --100/);
    assert.match(scripts['test:coverage:campaigns'], /--exclude=''/);
    for (const scope of ['src/core/DialogueCampaigns.ts', 'src/db/CampaignRuntime.ts', 'src/simulation/SimulationCampaigns.ts', 'test/campaign-*.ts'])
      assert.ok(scripts['test:coverage:campaign-runtime'].includes("--include='" + scope + "'"));
    assert.match(scripts['test:coverage:campaign-runtime'], /--per-file --100/);
    assert.match(scripts['test:coverage:campaign-runtime'], /--exclude=''/);
  });

  it('requires read-only catalog qualification with complete driver coverage in the release chain', () => {
    assert.match(scripts['test:catalog:native'], /--include='test\/runtime\/catalog-native\.qualification\.mjs'/);
    assert.match(scripts['test:catalog:native'], /--per-file --100/);
    assert.match(scripts['test:catalog:native'], /--exclude=''/);
    assert.ok(scripts['test:qualification'].includes('npm run test:catalog:native &&'));
  });
});

describe('Published TypeScript documentation examples', () => {
  const markdown = readFileSync(new URL('../docs/EXAMPLES.md', import.meta.url), 'utf8');
  const snippets = [...markdown.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map(match => match[1]);

  it('retains all ten documented examples', () => {
    assert.equal(snippets.length, 10);
  });

  for (const [index, source] of snippets.entries()) {
    const execute = () => {
      const writes: string[] = [];
      const modules = {
        'starmade-npccreator': api,
        fs: { writeFileSync: (_path: string, data: string) => writes.push(data) },
      };
      const context = {
        exports: {},
        require: (name: keyof typeof modules) => modules[name],
        console: { log: (_message: string) => {} },
        process: { stdout: { write: (data: string) => writes.push(data) } },
        generatedLua: '',
      };
      const compiled = ts.transpileModule(source + '\nglobalThis.generatedLua = lua;', {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      });
      runInNewContext(compiled.outputText, context, { timeout: 5000 });
      assert.match(context.generatedLua, /function create\(dialogObject, bindings\)/);
      assert.match(context.generatedLua, /factory:setRootEntry\(/);
      for (const data of writes) assert.equal(data, context.generatedLua);
      return context.generatedLua;
    };

    it(`executes example ${index + 1} and emits a complete dialogue`, () => {
      execute();
    });

    it(`compiles example ${index + 1} with installed LuaJ`, () => {
      const scratch = mkdtempSync(join(tmpdir(), 'npcc-doc-luaj-'));
      try {
        const native = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar',
          'luac', '-p', '-c', 'UTF-8', '-'], {
          input: execute(), encoding: 'utf8', timeout: 30000, cwd: scratch,
        });
        assert.equal(native.error, undefined);
        assert.equal(native.status, 0);
        // The installed compiler reports syntax failures on stderr with exit 0.
        assert.equal(native.stderr, '');
        assert.equal(native.stdout, '');
      } finally { rmSync(scratch, { recursive: true, force: true }); }
    });
  }
});
