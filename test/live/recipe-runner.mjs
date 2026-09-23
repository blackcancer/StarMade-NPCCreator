/**
 * @fileoverview Sequential, fail-closed live recipe runner.
 * Recipes are trusted local operator input, never imported NPC/project data.
 * Native evidence must be newer than the cursor captured before each step.
 */
import assert from 'node:assert/strict';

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
  }
}

/**
 * Execute a validated local recipe using explicit I/O ports.
 * @param {object} recipe Trusted commands and literal native evidence markers.
 * @param {object} ports command(argv, timeout), cursor(), read(cursor), now(), sleep(ms).
 * @returns {Promise<object>} Report; success requires every step AND cleanup.
 * @throws {Error} Invalid recipe, before any I/O.
 */
export async function runRecipe(recipe, ports) {
  validateRecipe(recipe);
  const report = { passed: false, steps: [], errors: [], cleanupErrors: [], activeStep: null, lastEvidence: '' };
  try {
    for (const command of recipe.prepare) await ports.command(command, recipe.timeoutMs);
    for (const step of recipe.steps) {
      report.activeStep = step.id;
      report.lastEvidence = '';
      const cursor = await ports.cursor();
      const started = ports.now();
      for (const command of step.commands) await ports.command(command, recipe.timeoutMs);
      while (true) {
        const evidence = await ports.read(cursor);
        report.lastEvidence = evidence;
        assert.ok(ports.now() - started < recipe.timeoutMs, `${step.id}: native evidence timeout`);
        for (const marker of step.noneOf) assert.ok(!evidence.includes(marker), `${step.id}: forbidden evidence: ${marker}`);
        if (step.allOf.every(marker => evidence.includes(marker))) {
          report.steps.push({ id: step.id, elapsedMs: ports.now() - started, evidence });
          break;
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
