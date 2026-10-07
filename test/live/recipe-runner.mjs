/**
 * @fileoverview Sequential, fail-closed live recipe runner.
 * Recipes are trusted local operator input, never imported NPC/project data.
 * The initial cursor is fresh; later steps start at the last atomic read cursor,
 * preserving records emitted between steps instead of silently skipping them.
 */
import assert from 'node:assert/strict';

const checkCheckpoint = snapshot => {
  assert.ok(snapshot !== null && typeof snapshot === 'object', 'journal checkpoint required');
  assert.equal(typeof snapshot.evidence, 'string', 'native evidence must be a string');
  assert.ok(typeof snapshot.cursor === 'string' && snapshot.cursor.length > 0, 'journal checkpoint cursor required');
  return snapshot;
};

/** Validate the entire recipe before any external action. */
export function validateRecipe(recipe) {
  const commands = (list) => {
    assert.ok(Array.isArray(list), 'commands must be an array');
    for (const command of list) {
      assert.ok(Array.isArray(command) && command.length > 0, 'command must be an argv array');
      for (const argument of command) assert.equal(typeof argument, 'string', 'argv must contain strings');
      assert.ok(command[0].length > 0, 'executable must not be empty');
    }
  };
  assert.ok(Number.isInteger(recipe.timeoutMs) && recipe.timeoutMs > 0, 'positive timeoutMs required');
  assert.ok(Number.isInteger(recipe.pollMs) && recipe.pollMs > 0, 'positive pollMs required');
  commands(recipe.prepare);
  commands(recipe.cleanup);
  assert.ok(Array.isArray(recipe.steps) && recipe.steps.length > 0, 'steps required');
  const ids = new Set();
  for (const step of recipe.steps) {
    assert.equal(typeof step.id, 'string', 'step id required');
    assert.ok(step.id.length > 0 && !ids.has(step.id), 'step ids must be unique and nonempty');
    ids.add(step.id);
    commands(step.commands);
    assert.ok(Array.isArray(step.allOf) && step.allOf.length > 0, 'native assertions required');
    assert.ok(Array.isArray(step.noneOf), 'forbidden evidence must be an array');
    for (const marker of [...step.allOf, ...step.noneOf]) {
      assert.ok(typeof marker === 'string' && marker.length > 0, 'nonempty evidence markers required');
    }
    if (step.observeMs !== undefined) {
      assert.ok(Number.isSafeInteger(step.observeMs) && step.observeMs > 0 && step.observeMs < recipe.timeoutMs,
        'observeMs must be a positive safe integer below timeoutMs');
    }
  }
}

/**
 * Execute a validated local recipe using explicit I/O ports.
 * @param {object} recipe Trusted commands and literal native evidence markers.
 * @param {object} ports command(argv, timeout), cursor(), read(cursor) returning
 *   {evidence, cursor}, now(), sleep(ms).
 * @returns {Promise<object>} Report; success requires every step AND cleanup.
 * @throws {Error} Invalid recipe, before any I/O.
 */
export async function runRecipe(recipe, ports) {
  validateRecipe(recipe);
  const report = { passed: false, steps: [], errors: [], cleanupErrors: [], activeStep: null, lastEvidence: '' };
  try {
    for (const command of recipe.prepare) await ports.command(command, recipe.timeoutMs);
    let nextCursor;
    for (const step of recipe.steps) {
      report.activeStep = step.id;
      report.lastEvidence = '';
      if (nextCursor === undefined) nextCursor = await ports.cursor();
      else {
        // Atomically drain the gap before issuing the next command. Preserve
        // these records under the previous step, but never use old positive
        // markers to establish that a future command ran.
        const gap = checkCheckpoint(await ports.read(nextCursor));
        const previous = report.steps.at(-1);
        if (gap.evidence.length > 0) previous.evidence += '\n' + gap.evidence;
        report.lastEvidence = previous.evidence;
        for (const marker of recipe.steps[report.steps.length - 1].noneOf) {
          assert.ok(!gap.evidence.includes(marker), `${previous.id}: late forbidden evidence: ${marker}`);
        }
        previous.nextCursor = gap.cursor;
        nextCursor = gap.cursor;
      }
      const cursor = nextCursor;
      const started = ports.now();
      for (const command of step.commands) await ports.command(command, recipe.timeoutMs);
      let confirmedAt = null;
      while (true) {
        const snapshot = checkCheckpoint(await ports.read(cursor));
        const evidence = snapshot.evidence;
        report.lastEvidence = evidence;
        const now = ports.now();
        assert.ok(now - started < recipe.timeoutMs, `${step.id}: native evidence timeout`);
        for (const marker of step.noneOf) assert.ok(!evidence.includes(marker), `${step.id}: forbidden evidence: ${marker}`);
        const matched = step.allOf.every(marker => evidence.includes(marker));
        if (confirmedAt !== null) assert.ok(matched, `${step.id}: native confirmation disappeared`);
        if (matched) {
          if (confirmedAt === null) confirmedAt = now;
          const requiredObservationMs = step.observeMs ?? 0;
          if (now - confirmedAt >= requiredObservationMs) {
            report.steps.push({ id: step.id, elapsedMs: now - started, evidence, cursor, nextCursor: snapshot.cursor,
              observedMs: now - confirmedAt, requiredObservationMs });
            nextCursor = snapshot.cursor;
            break;
          }
        }
        await ports.sleep(recipe.pollMs);
      }
    }
  } catch (error) {
    report.errors.push(String(error));
  } finally {
    for (const command of recipe.cleanup) {
      try { await ports.command(command, recipe.timeoutMs); }
      catch (error) { report.cleanupErrors.push(String(error)); }
    }
  }
  report.passed = report.errors.length === 0 && report.cleanupErrors.length === 0;
  return report;
}
