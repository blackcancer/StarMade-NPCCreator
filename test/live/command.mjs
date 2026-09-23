/** @fileoverview Explicit opt-in entry point for trusted local live recipes. */
import assert from 'node:assert/strict';
import { runRecipe, validateRecipe } from './recipe-runner.mjs';
import { createHost } from './host.mjs';

/**
 * @param {string[]} argv --allow-live-mutations, private recipe path, new report path.
 * @param {object} io readFile, writeFile and execute (async execFile).
 * @returns {Promise<number>} Nonzero on scenario or restoration failure.
 * @throws {Error} Invalid input, inaccessible journal, or unwritable report.
 */
export async function runFile(argv, io) {
  assert.equal(argv.length, 3, 'usage: --allow-live-mutations recipe.json new-report.json');
  assert.equal(argv[0], '--allow-live-mutations', 'live mutation opt-in required');
  const recipe = JSON.parse(await io.readFile(argv[1], 'utf8'));
  validateRecipe(recipe);
  const host = createHost(recipe.service, io.execute, recipe.timeoutMs);
  // Prove journal access BEFORE preparation can mutate the test world.
  await host.cursor();
  // Reserve evidence before effects: an existing/unwritable report must stop here.
  await io.writeFile(argv[2], '{"passed":false,"status":"RUNNING"}\n', { flag: 'wx', mode: 0o600 });
  const report = await runRecipe(recipe, host);
  await io.writeFile(argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'w', mode: 0o600 });
  return report.passed ? 0 : 1;
}
