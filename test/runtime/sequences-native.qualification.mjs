/** Installed FIFO/FSM and physical sequence evidence; not live-server acceptance. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { emitBoundedWaitRuntime } from '../../src/emitter/BoundedWait.ts';
import { emitNativeWaitEntryRuntime } from '../../src/emitter/NativeWaitEntry.ts';
import { compileDialogue } from '../../src/core/DialogueIR.ts';
import { luaStringLiteral } from '../../src/emitter/LuaText.ts';

const compilerJava = '/usr/bin/java';
const runtimeHome = '/opt/starmade-java/jre21';
const runtimeJava = join(runtimeHome, 'bin/java');
// This host's trimmed JDK has no ct.sym. --system binds the compiler to the
// selected runtime's real Java 21 APIs rather than Java 24's bootstrap classes.
const fixtureTarget = ['--source', '21', '--target', '21', '--system', runtimeHome];

// Compile only owned fixtures with the host JDK, but execute every native case
// and negative control with the same Java major version as the selected server.
const recordJvmProfile = (call, reports, scratch) => {
  const compiler = call(['-version'], 0, scratch, compilerJava);
  const runtime = call(['-version']);
  assert.match(runtime.stderr, /version "21\./, 'native qualification requires the selected server JVM 21');
  const binaries = Object.fromEntries([compilerJava, runtimeJava].map(path => [path, {
    resolvedPath: realpathSync(path),
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    releaseSha256: createHash('sha256').update(readFileSync(join(dirname(dirname(realpathSync(path))), 'release'))).digest('hex'),
  }]));
  writeFileSync(join(reports, 'jvm-profile.json'), JSON.stringify({
    compiler: { executable: compilerJava, version: compiler.stdout + compiler.stderr },
    runtime: { executable: runtimeJava, version: runtime.stdout + runtime.stderr },
    fixtureRelease: 21, fixtureCompilerArguments: fixtureTarget,
    systemModulesSha256: createHash('sha256').update(readFileSync(join(runtimeHome, 'lib/modules'))).digest('hex'), binaries,
  }, null, 2));
};

test('bounded callbacks use real FSM generations, interval boundaries and retained terminal receipts', { timeout: 120000 }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-sequences-native-'));
  const reports = fileURLToPath(new URL('../../coverage/sequences-native-java/', import.meta.url));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const classes = join(scratch, 'classes'), dependencies = join(scratch, 'dependencies');
  let invocation = 0;
  const call = (args, status = 0, cwd = scratch, executable = runtimeJava) => {
    const result = spawnSync(executable, args, { cwd, encoding: 'utf8', timeout: 30000 });
    writeFileSync(join(reports, 'java-call-' + ++invocation + '.log'), result.stdout + result.stderr);
    assert.equal(result.error, undefined, result.stdout + result.stderr);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result;
  };
  try {
    for (const directory of [reports, classes, dependencies]) mkdirSync(directory, { recursive: true });
    recordJvmProfile(call, reports, scratch);
    const hashes = Object.fromEntries(['/srv/StarMade/StarMade.jar', '/srv/StarMade/lib/luaj-jse-3.0.jar',
      '/srv/StarMade/data/language/defaultPack.xml'].map(path => [path,
      createHash('sha256').update(readFileSync(path)).digest('hex')]));
    hashes['/srv/StarMade/lib/byte-buddy-1.9.10.jar'] = createHash('sha256')
      .update(readFileSync('/srv/StarMade/lib/byte-buddy-1.9.10.jar')).digest('hex');
    writeFileSync(join(reports, 'runtime-hashes.json'), JSON.stringify(hashes, null, 2));
    for (const [name, artifact, hash] of [
      ['jacocoagent.jar', 'org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar', '47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b'],
      ['jacococli.jar', 'org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar', '8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3'],
    ]) {
      const path = join(scratch, name);
      const download = spawnSync('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60',
        'https://repo1.maven.org/maven2/org/jacoco/' + artifact, '--output', path], { encoding: 'utf8', timeout: 65000 });
      assert.equal(download.error, undefined); assert.equal(download.status, 0, download.stderr);
      assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash);
    }
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', ...fixtureTarget, '-cp', installed, '-d', dependencies,
      fileURLToPath(new URL('java/NativePlayerSaveFixture.java', import.meta.url))], 0, scratch, compilerJava);
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', ...fixtureTarget, '-cp', dependencies + ':' + installed, '-d', classes,
      fileURLToPath(new URL('java/NativeBoundedWaitFixture.java', import.meta.url))], 0, scratch, compilerJava);
    assert.equal(readFileSync(join(classes, 'NativeBoundedWaitFixture.class')).readUInt16BE(6), 65,
      'owned fixture bytecode must target Java 21');
    const source = emitBoundedWaitRuntime() + emitNativeWaitEntryRuntime() + `
probeNow=0;probeValue=false;probeMode='normal';probeEvaluations=0;probeDamage=501
function probeClock() return probeNow end
function probeOwnerCount() return __npc_waitOwners:size() end
function probeObserve(d)
  probeEvaluations=probeEvaluations+1
  if probeMode=='throw' then error('PROBE_UNAVAILABLE',0) end
  if probeMode=='wrong-type' then return 0 end
  return probeValue
end
function probeStart(d,interval,timeout)
  probeLastGeneration=luajava.bindClass('java.util.UUID'):randomUUID():toString()
  if probeUseNativeClock then return _npcWaitStart(d,probeLastGeneration,probeObserve,interval,timeout) end
  return _npcWaitStart(d,probeLastGeneration,probeObserve,interval,timeout,probeClock)
end
function probeNeutralStart(d)
  if probeEntryMode=='throw' then error('PROBE_ENTRY_ERROR',0) end
  if probeEntryMode=='wrong-type' then return true end
  if probeEntryMode=='fraction' then return 0.5 end
  if probeEntryMode=='unknown-code' then return 4 end
  if probeEntryMode=='negative-code' then return -2 end
  return probeStart(d,100,500)
end
`;
    const input = join(scratch, 'input.lua'); writeFileSync(input, source);
    // This is the public compiler output, not a hand-written equivalent protocol.
    const compiled = compileDialogue({ version: 1, name: 'native_bounded_wait', root: 'wait', nodes: [
      { id: 'wait', kind: 'text', text: 'Compiled wait', duration: 0, choices: [], marking: 'authored-wait',
        wait: { condition: { kind: 'credits', operator: '>=', amount: 100 }, intervalMs: 100, timeoutMs: 500,
          profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' },
        reactions: [0, 1, 2, 3].map(code => ({ code, target: 'outcome-' + code })) },
      ...[0, 1, 2, 3].map(code => ({ id: 'outcome-' + code, kind: 'text', text: 'Compiled outcome ' + code,
        duration: 0, choices: [], marking: 'authored-outcome-' + code })),
    ] });
    assert.deepEqual(compiled.diagnostics, []); assert.equal(typeof compiled.lua, 'string');
    const compiledInput = join(scratch, 'compiled.lua'); writeFileSync(compiledInput, compiled.lua);
    const invocationArgs = ['-ea', '-Djava.io.tmpdir=' + scratch,
      '-javaagent:' + join(scratch, 'jacocoagent.jar') + '=destfile=' + join(scratch, 'sequences.exec') + ',append=true',
      '-cp', classes + ':' + dependencies + ':' + installed, 'NativeBoundedWaitFixture'];
    const executed = call([...invocationArgs, input, compiledInput]);
    for (const marker of ['REAL_FSM_INTERVAL_AND_TWO_ACTORS', 'NEXT_WAIT_NOT_STRANDED', 'SAME_STATE_REENTRY_NOT_ADOPTED',
      'OWNER_EXCEPTION_DRAINS_FIFO_HEAD', 'BOOLEAN_TIMEOUT_AND_CANCELLATION', 'LOGOUT_MARK_DEATH_AND_BODY_REMOVAL_GUARDS',
      'TERMINAL_RECEIPT_SURVIVES_MISSING_NATIVE_ROUTE', 'REGISTRATION_AND_TERMINAL_REPLAY_ARE_INERT',
      'PENDING_AND_RECEIPT_RETENTION_ARE_BOUNDED', 'NOTIFICATION_IS_NOT_DETACHMENT_OR_CANCELLATION',
      'NATIVE_MONOTONIC_CLOCK_CALLBACK', 'SAME_NPC_DIFFERENT_CONVERSATION_IS_NOT_ADOPTED',
      'ENTRY_STATE_PRESERVATION_IS_UNQUALIFIED', 'UNQUALIFIED_OWNER_SUBCLASS_IS_REJECTED',
      'NEUTRAL_ENTRY_AND_COMPLETION_PRESERVE_CURRENT_STATE', 'NEUTRAL_ENTRY_FAILURES_ARE_EXPLICIT',
      'REAL_FACTORY_ENTRY_AND_RESULT_ROUTES', 'PUBLIC_COMPILER_SCRIPT_ENGINE_ENTRY_AND_COMPLETION',
      'ATTACHMENT_AND_SECTOR_LIFECYCLE_MATRIX',
      'RETIRED_NATIVE_CALLBACK_IS_INERT_AND_DRAINS_ONLY_ITSELF', 'ABANDONED_OWNER_STATE_AND_CALLBACK_ARE_COLLECTIBLE',
      'ABANDONED_COMPILED_SCRIPT_AND_HANDLER_ARE_COLLECTIBLE_WITH_ONE_ENGINE_CLASS'])
      assert.ok(executed.stdout.includes('GENERATION_' + marker + '_CONFIRMED'), marker);
    assert.match(executed.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    for (const mutation of ['PLAYER_REMOVED', 'PLAYER_REPLACED', 'BODY_REPLACED', 'BODY_VOLATILE', 'BODY_PERMANENT',
      'AFFINITY_CLEARED', 'AFFINITY_CHANGED', 'AFFINITY_REMOVED', 'AFFINITY_REPLACED', 'AFFINITY_VOLATILE',
      'AFFINITY_PERMANENT', 'SECTOR_UNLOADED'])
      assert.ok(executed.stdout.includes('GENERATION_OWNER_LOSS_' + mutation + '_CONFIRMED'), mutation);
    const nativeLifecycle = call([...invocationArgs, input, compiledInput, 'lifecycle']);
    assert.match(nativeLifecycle.stdout, /GENERATION_NATIVE_DAMAGE_DESTROY_AND_SECTOR_REMOVAL_CONFIRMED/);
    assert.match(nativeLifecycle.stdout, /GENERATION_NATIVE_GOODBYE_SELECTION_AND_MANAGER_POLLING_CONFIRMED/);
    assert.match(nativeLifecycle.stdout, /GENERATION_NATIVE_LIFECYCLE_PROBE_COMPLETE/);
    assert.doesNotMatch(nativeLifecycle.stderr, /Exception:|Exception String|Exception Args|Error:/,
      'native lifecycle must not pass with engine-absorbed exceptions');
    const absentDamageSource = source.replace('probeDamage=501', 'probeDamage=0');
    assert.notEqual(absentDamageSource, source, 'death control must change only the damage input');
    const absentDamageInput = join(scratch, 'without-lethal-damage.lua'); writeFileSync(absentDamageInput, absentDamageSource);
    const absentDeath = call([...invocationArgs, absentDamageInput, compiledInput, 'lifecycle'], 1);
    assert.match(absentDeath.stderr, /native damage must actually kill the NPC/);
    assert.doesNotMatch(absentDeath.stdout, /GENERATION_NATIVE_DAMAGE_DESTROY_AND_SECTOR_REMOVAL_CONFIRMED|GENERATION_NATIVE_LIFECYCLE_PROBE_COMPLETE/);
    for (const [name, admittedType] of [
      ['owner-field-type', 'org.schema.game.common.data.player.dialog.PlayerConversation'],
      ['ai-field-type', 'org.schema.game.common.data.player.dialog.AICreatureDialogAI'],
      ['queue-field-type', 'it.unimi.dsi.fastutil.objects.ObjectArrayList'],
    ]) {
      // Alter only the expected private-field type in the original adapter.
      // Actual Field.getType/setAccessible and installed queue remain unchanged.
      const refusedSource = source.replace('~= "' + admittedType + '"', '~= "npcc.invalid.NativeFieldType"');
      assert.notEqual(refusedSource, source, 'ABI control must change exactly the expected field type');
      const refusedInput = join(scratch, name + '.lua'); writeFileSync(refusedInput, refusedSource);
      const refused = call([...invocationArgs, refusedInput, compiledInput, 'admission']);
      assert.match(refused.stdout, /GENERATION_ABI_ADMISSION_REFUSES_WITHOUT_QUEUE_OR_EFFECT_CONFIRMED/);
      assert.doesNotMatch(refused.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    }
    // Java 21 still supports the explicitly enabled test-only SecurityManager.
    // It rejects actual Field.setAccessible permission checks, not an altered
    // Lua predicate or expected ABI type, after the synthetic bootstrap is ready.
    const permissionDenied = call(['-Djava.security.manager=allow', ...invocationArgs, input, compiledInput, 'permission']);
    assert.match(permissionDenied.stdout, /GENERATION_REAL_JVM_FIELD_PERMISSION_DENIAL_CONFIRMED/);
    assert.match(permissionDenied.stdout, /GENERATION_ABI_ADMISSION_REFUSES_WITHOUT_QUEUE_OR_EFFECT_CONFIRMED/);
    assert.match(permissionDenied.stdout, /GENERATION_RESTORED_FIELD_PERMISSION_ADMITS_WITHOUT_REPLAYED_EFFECT_CONFIRMED/);
    assert.doesNotMatch(permissionDenied.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const withoutReflectionRequest = source.replace('ownerField:setAccessible(true); aiField:setAccessible(true)',
      '-- independent control: no owner-field access request');
    assert.notEqual(withoutReflectionRequest, source, 'control must suppress only the real private-field access requests');
    const withoutReflectionInput = join(scratch, 'without-reflection-request.lua'); writeFileSync(withoutReflectionInput, withoutReflectionRequest);
    const absentPermissionCheck = call(['-Djava.security.manager=allow', ...invocationArgs, withoutReflectionInput, compiledInput, 'permission'], 1);
    assert.match(absentPermissionCheck.stderr, /the unchanged invocation must register when permission is restored/);
    assert.doesNotMatch(absentPermissionCheck.stdout, /GENERATION_RESTORED_FIELD_PERMISSION_ADMITS_WITHOUT_REPLAYED_EFFECT_CONFIRMED|GENERATION_WAIT_PROBE_COMPLETE/);
    const fabricatedPermissionFailure = source.replace(
      'local ok, code = pcall(__npc_waitStart, d, generation, observe, interval, timeout, clock or __npc_waitClock)\n  return ok and code or 2',
      'return 2');
    assert.notEqual(fabricatedPermissionFailure, source, 'control must replace only the registration boundary with fabricated failure');
    const fabricatedPermissionInput = join(scratch, 'fabricated-permission-failure.lua'); writeFileSync(fabricatedPermissionInput, fabricatedPermissionFailure);
    const fabricatedDenial = call(['-Djava.security.manager=allow', ...invocationArgs, fabricatedPermissionInput, compiledInput, 'permission'], 1);
    assert.match(fabricatedDenial.stderr, /the JVM must actually deny a Field access request/);
    assert.doesNotMatch(fabricatedDenial.stdout, /GENERATION_REAL_JVM_FIELD_PERMISSION_DENIAL_CONFIRMED|GENERATION_WAIT_PROBE_COMPLETE/);
    for (const [name, originalGuard, absentGuard, oracle] of [
      ['unregistered-affinity', 'or not __npc_waitRegistered(affinity)', 'or false', 'affinity-removed'],
      ['unloaded-sector', 'and not affinity:getState():getUniverse():existsSector(affinity:getSectorId())', 'and false', 'sector-unloaded'],
    ]) {
      const unsafeOwnerSource = source.replace(originalGuard, absentGuard);
      assert.notEqual(unsafeOwnerSource, source, 'lifecycle control must remove only one native ownership guard');
      const unsafeOwnerInput = join(scratch, name + '.lua'); writeFileSync(unsafeOwnerInput, unsafeOwnerSource);
      const unsafeOwner = call([...invocationArgs, unsafeOwnerInput, compiledInput], 1);
      assert.ok(unsafeOwner.stderr.includes('owner lifecycle must drain its callback: ' + oracle), unsafeOwner.stderr);
      assert.doesNotMatch(unsafeOwner.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    }
    const withoutOwnedCleanup = source.replace('if result then', 'if result and j.routable then');
    assert.notEqual(withoutOwnedCleanup, source, 'the mutation must disable exactly the stale cleanup guard');
    const mutated = join(scratch, 'without-owned-cleanup.lua'); writeFileSync(mutated, withoutOwnedCleanup);
    const rejected = call([...invocationArgs, mutated, compiledInput], 1);
    assert.match(rejected.stderr, /stale native follow-up must not reset replacement progression/);
    assert.doesNotMatch(rejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const withoutEntryDispatch = source.replace(':intercept(implementation)', ':intercept(luajava.bindClass("net.bytebuddy.implementation.SuperMethodCall").INSTANCE)');
    assert.notEqual(withoutEntryDispatch, source, 'the mutation must disable only the owned entry dispatch');
    const unsafeEntry = join(scratch, 'without-neutral-entry.lua'); writeFileSync(unsafeEntry, withoutEntryDispatch);
    const entryRejected = call([...invocationArgs, unsafeEntry, compiledInput], 1);
    assert.match(entryRejected.stderr, /neutral entry must preserve current progression/);
    assert.doesNotMatch(entryRejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const withoutCompilerBinding = compiled.lua.replace(/  _npcWaitBindEntry\([^\n]+\)\n/, '');
    assert.notEqual(withoutCompilerBinding, compiled.lua, 'the mutation must remove only compiler-owned entry installation');
    const unsafeCompilation = join(scratch, 'without-compiler-binding.lua'); writeFileSync(unsafeCompilation, withoutCompilerBinding);
    const compilerRejected = call([...invocationArgs, input, unsafeCompilation], 1);
    assert.match(compilerRejected.stderr, /expected:<\[compiled-entry-progress\]> but was:<\[NONE\]>/);
    assert.doesNotMatch(compilerRejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const unsafeReplaySource = source.replace('if queued ~= nil then pcall(__npc_waitDrainOwnedHead, d, { queued = queued }) end', 'if queued ~= nil then return true end');
    assert.notEqual(unsafeReplaySource, source, 'the mutation must disable only retired callback cleanup');
    const unsafeReplay = join(scratch, 'without-retired-callback-cleanup.lua'); writeFileSync(unsafeReplay, unsafeReplaySource);
    const replayRejected = call([...invocationArgs, unsafeReplay, compiledInput], 1);
    assert.match(replayRejected.stderr, /retired native callback must preserve replacement progression/);
    assert.doesNotMatch(replayRejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const retainedOwnersSource = source.replace('java.util.WeakHashMap', 'java.util.HashMap');
    assert.notEqual(retainedOwnersSource, source, 'the mutation must disable only weak owner keys');
    const retainedOwners = join(scratch, 'strong-owner-registry.lua'); writeFileSync(retainedOwners, retainedOwnersSource);
    const retentionRejected = call([...invocationArgs, retainedOwners, compiledInput], 1);
    assert.match(retentionRejected.stderr, /abandoned waits must not be retained by registry or handler/);
    assert.doesNotMatch(retentionRejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    const unboundedClassesSource = source.replace('local entryName = "org.schema.game.common.data.player.dialog.NPCCreatorBoundedWaitEntryV1"',
      'local entryName = "org.schema.game.common.data.player.dialog.NPCCreatorBoundedWaitEntryV1" .. luajava.bindClass("java.util.UUID"):randomUUID():toString():gsub("-", "")');
    assert.notEqual(unboundedClassesSource, source, 'the mutation must disable only bounded engine-class reuse');
    const unboundedClasses = join(scratch, 'unbounded-entry-classes.lua'); writeFileSync(unboundedClasses, unboundedClassesSource);
    const classRejected = call([...invocationArgs, unboundedClasses, compiledInput], 1);
    assert.match(classRejected.stderr, /fresh environments must reuse the single engine adapter class/);
    assert.doesNotMatch(classRejected.stdout, /GENERATION_WAIT_PROBE_COMPLETE/);
    // The game JAR's manifest adds ByteBuddy back to the classpath: omitting
    // its explicit entry is not a denial. This loader forbids it in the VM.
    // A custom system loader cannot bootstrap the JaCoCo agent. Its complete
    // original implementation is also exercised in the instrumented normal VM.
    const missingByteBuddy = call(['-Djava.system.class.loader=NativeBoundedWaitFixture$AdmissionClassLoader',
      ...invocationArgs.filter(arg => !arg.startsWith('-javaagent:')), input, compiledInput], 1);
    assert.match(missingByteBuddy.stderr, /java.lang.ClassNotFoundException: net.bytebuddy.implementation.MethodCall/);
    assert.doesNotMatch(missingByteBuddy.stdout, /GENERATION_NEUTRAL_ENTRY_AND_COMPLETION_PRESERVE_CURRENT_STATE_CONFIRMED|GENERATION_WAIT_PROBE_COMPLETE/);
    const wrongSharedAbiSource = source.replace(':value("npcc-neutral-wait-entry/v1")', ':value("npcc-neutral-wait-entry/invalid")');
    assert.notEqual(wrongSharedAbiSource, source, 'the ABI control must alter only the installed adapter marker');
    const wrongSharedAbi = join(scratch, 'wrong-shared-entry-abi.lua'); writeFileSync(wrongSharedAbi, wrongSharedAbiSource);
    const abiRejected = call([...invocationArgs, wrongSharedAbi, compiledInput], 1);
    assert.match(abiRejected.stderr, /WAIT_ENTRY_SHARED_CLASS_ABI_MISMATCH/);
    assert.doesNotMatch(abiRejected.stdout, /GENERATION_NEUTRAL_ENTRY_AND_COMPLETION_PRESERVE_CURRENT_STATE_CONFIRMED|GENERATION_WAIT_PROBE_COMPLETE/);
    assert.match(call(invocationArgs, 1).stderr, /ArrayIndexOutOfBoundsException/);
    const xml = join(reports, 'jacoco.xml');
    call(['-jar', join(scratch, 'jacococli.jar'), 'report', join(scratch, 'sequences.exec'), '--classfiles', classes,
      '--sourcefiles', fileURLToPath(new URL('java/', import.meta.url)), '--xml', xml]);
    const report = readFileSync(xml, 'utf8');
    assert.equal([...report.matchAll(/<sourcefile name=/g)].length, 1);
    const fixture = /<sourcefile name="NativeBoundedWaitFixture.java">([\s\S]*?)<\/sourcefile>/.exec(report); assert.ok(fixture);
    for (const type of ['LINE', 'BRANCH']) {
      const counter = new RegExp('<counter type="' + type + '" missed="(\\d+)" covered="(\\d+)"/>').exec(fixture[1]);
      assert.ok(counter); assert.equal(Number(counter[1]), 0, type + ' coverage must be 100%'); assert.ok(Number(counter[2]) > 0);
      console.log('NativeBoundedWaitFixture.java_' + type + '_100_PERCENT ' + counter[2] + '/' + counter[2]);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});

test('public compiled movement waits for native Bullet arrival and consumed door state', { timeout: 120000 }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-movement-sequence-'));
  const reports = fileURLToPath(new URL('../../coverage/sequences-movement-java/', import.meta.url));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const dependencies = join(scratch, 'dependencies'), classes = join(scratch, 'classes');
  let invocation = 0;
  const call = (args, expected = 0, cwd = scratch, executable = runtimeJava) => {
    const result = spawnSync(executable, args, { cwd, encoding: 'utf8', timeout: 30000 });
    writeFileSync(join(reports, 'java-call-' + ++invocation + '.log'), result.stdout + result.stderr);
    assert.equal(result.error, undefined, result.stdout + result.stderr);
    assert.equal(result.status, expected, result.stdout + result.stderr); return result;
  };
  const base = { intervalMs: 1, timeoutMs: 5000, profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' };
  const node = (id, semantic = {}) => ({ id, marking: 'sequence-' + id, kind: 'text', text: id, duration: 0, choices: [], ...semantic });
  const routes = success => [0, 1, 2, 3].map(code => ({ code, target: [success, 'timeout', 'failure', 'cancelled'][code] }));
  const ir = { version: 1, name: 'native_movement_door', root: 'move', nodes: [
    node('move', { action: { kind: 'move-to', x: 19, y: 16, z: 16 }, reactions: [{ code: -1, target: 'arrival' }] }),
    node('arrival', { wait: { ...base, condition: { kind: 'at-block', x: 19, y: 16, z: 16 } }, reactions: routes('door') }),
    node('door', { action: { kind: 'activate-block', x: 1, y: 2, z: 3, active: true },
      reactions: [{ code: 0, target: 'opened' }, { code: 1, target: 'opened' }, { code: -1, target: 'failure' }] }),
    node('opened', { wait: { ...base, condition: { kind: 'observed', read: { kind: 'block-active', x: 1, y: 2, z: 3 },
      operator: '==', value: true } }, reactions: routes('done') }),
    ...['done', 'timeout', 'failure', 'cancelled'].map(id => node(id)),
  ] };
  try {
    for (const directory of [reports, classes, dependencies]) mkdirSync(directory, { recursive: true });
    recordJvmProfile(call, reports, scratch);
    writeFileSync(join(reports, 'runtime-hashes.json'), JSON.stringify(Object.fromEntries(
      ['/srv/StarMade/StarMade.jar', '/srv/StarMade/lib/luaj-jse-3.0.jar', '/srv/StarMade/data/config/BlockConfig.xml']
        .map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])), null, 2));
    for (const [name, artifact, hash] of [
      ['jacocoagent.jar', 'org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar', '47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b'],
      ['jacococli.jar', 'org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar', '8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3'],
    ]) {
      const path = join(scratch, name);
      const download = spawnSync('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60',
        'https://repo1.maven.org/maven2/org/jacoco/' + artifact, '--output', path], { encoding: 'utf8', timeout: 65000 });
      assert.equal(download.error, undefined); assert.equal(download.status, 0, download.stderr);
      assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash);
    }
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', ...fixtureTarget, '-cp', installed, '-d', dependencies,
      ...['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeCargoSaveFixture.java',
        'java/GeneratedLuaTextFixture.java', 'java/NativeTollFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)))],
      0, scratch, compilerJava);
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', ...fixtureTarget, '-cp', dependencies + ':' + installed, '-d', classes,
      fileURLToPath(new URL('java/NativeMovementSequenceFixture.java', import.meta.url))], 0, scratch, compilerJava);
    assert.equal(readFileSync(join(classes, 'NativeMovementSequenceFixture.class')).readUInt16BE(6), 65,
      'owned movement fixture bytecode must target Java 21');
    const run = (name, model, physics, worker, status, tamperObservationCount = false) => {
      const compiled = compileDialogue(model); assert.deepEqual(compiled.diagnostics, []); assert.equal(typeof compiled.lua, 'string');
      if (tamperObservationCount) {
        const altered = compiled.lua.replace('observations = receipt.observations', 'observations = 1');
        assert.notEqual(altered, compiled.lua, 'control must change only the reported observation count');
        compiled.lua = altered;
      }
      const directory = mkdtempSync(join(scratch, name + '-')), input = join(directory, 'input.lua');
      const source = 'luajava.bindClass("NativeMovementSequenceFixture"):verify(' + luaStringLiteral(compiled.lua)
        + ',' + physics + ',' + worker + ')\nreturn "CARGO_ASSERTIONS_COMPLETE"';
      writeFileSync(input, source);
      const result = call(['-ea', '-Djava.io.tmpdir=' + directory,
        '-javaagent:' + join(scratch, 'jacocoagent.jar') + '=destfile=' + join(scratch, 'movement.exec') + ',append=true',
        '-cp', classes + ':' + dependencies + ':' + installed, 'NativeTollFixture', input, join(directory, 'entities')], status, directory);
      writeFileSync(join(reports, name + '.log'), result.stdout + result.stderr); return result;
    };
    const positive = run('movement-arrival-door', ir, true, true, 0);
    assert.match(positive.stdout, /SEQUENCE_NATIVE_PATH_SUBMISSION_CONFIRMED/);
    assert.match(positive.stdout, /SEQUENCE_PHYSICAL_ARRIVAL_AND_CONSUMED_DOOR_CONFIRMED/);
    assert.match(positive.stdout, /SEQUENCE_NATIVE_WAIT_RECEIPT 2 observations=\d+ code=0 navigation=confirmed/);
    assert.match(run('without-path-worker', ir, true, false, 1).stderr, /native path callback must be independently received/);
    assert.match(run('without-physics', ir, false, true, 1).stderr, /native Bullet arrival cannot be replaced by a movement return/);
    const withoutMovement = structuredClone(ir); withoutMovement.nodes[0].action = { kind: 'adjust-credits', amount: 0 };
    withoutMovement.nodes[0].reactions = [{ code: 0, target: 'arrival' }, { code: -1, target: 'failure' }];
    assert.match(run('without-movement', withoutMovement, true, true, 1).stderr, /movement return -1 is not a submission receipt/);
    const prematureArrival = structuredClone(ir); prematureArrival.nodes[1].wait.condition = { kind: 'credits', operator: '>=', amount: 0 };
    assert.match(run('fabricated-arrival', prematureArrival, true, true, 1).stderr, /door must not be requested before physical arrival/);
    const prematureDoor = structuredClone(ir); prematureDoor.nodes[3].wait.condition = { kind: 'credits', operator: '>=', amount: 0 };
    assert.match(run('fabricated-door-state', prematureDoor, true, true, 1).stderr, /block wait must not infer completion from activation submission/);
    const withoutActivation = structuredClone(ir); withoutActivation.nodes[2].action = { kind: 'adjust-credits', amount: 0 };
    withoutActivation.nodes[2].reactions = [{ code: 0, target: 'opened' }, { code: -1, target: 'failure' }];
    assert.match(run('without-activation', withoutActivation, true, true, 1).stderr, /door action must submit exactly one native activation/);
    assert.match(run('fabricated-observation-count', ir, true, true, 1, true).stderr,
      /native condition must be observed while pending and after its effect/);
    const xml = join(reports, 'jacoco.xml');
    call(['-jar', join(scratch, 'jacococli.jar'), 'report', join(scratch, 'movement.exec'), '--classfiles', classes,
      '--sourcefiles', fileURLToPath(new URL('java/', import.meta.url)), '--xml', xml]);
    const report = readFileSync(xml, 'utf8'); assert.equal([...report.matchAll(/<sourcefile name=/g)].length, 1);
    const fixture = /<sourcefile name="NativeMovementSequenceFixture.java">([\s\S]*?)<\/sourcefile>/.exec(report); assert.ok(fixture);
    for (const type of ['LINE', 'BRANCH']) {
      const counter = new RegExp('<counter type="' + type + '" missed="(\\d+)" covered="(\\d+)"/>').exec(fixture[1]);
      assert.ok(counter); assert.equal(Number(counter[1]), 0, type + ' movement coverage must be 100%'); assert.ok(Number(counter[2]) > 0);
      console.log('NativeMovementSequenceFixture.java_' + type + '_100_PERCENT ' + counter[2] + '/' + counter[2]);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
