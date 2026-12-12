/** Simulation chrome does not translate or modify authored dialogue text. */
import { getLocale } from './i18n.js';
import { simulationTranslations } from './simulationTranslations.js';

export const simulationEnglish = Object.freeze({
    lab: "Simulation lab",
    at: "Restart at selection",
    stop: "Toggle breakpoint at selection",
    resume: "Run to breakpoint",
    back: "Undo command",
    profile: "Session player profile",
    capture: "Capture player",
    applyProfile: "Apply to draft",
    capacity: "Cargo capacity (m³)",
    volumes: "Use selected catalogue volumes for fixture IDs",
    watch: "Watches and changes",
    paths: "Narrative branches visited",
    batch: "Run and export three cases",
    nominal: "Initial",
    boundary: "Zero credits",
    faultCase: "Player offline",
  notice: 'Isolated fake-port simulation. No Lua, Java, SQL or game server is executed; this is not native qualification.',
  scenario: 'Scenario fixture', newScenario: 'New isolated scenario', loadScenario: 'Load fixture', start: 'Enter dialogue',
  restart: 'Restart initial state', step: 'Step', play: 'Play until choice', actor: 'Player / conversation', advance: 'Advance clock',
  runScenario: 'Replay recorded scenario',
  pollWait: 'Poll one wait head', cancelWait: 'Request wait cancellation', notifyClose: 'Notify conversation close', detach: 'Detach conversation',
  worldObservations: 'World observations (fake ports)', observationNotice: 'These values describe observations, not native movement or activation receipts.',
  observedStructure: 'Observed structure ID', observePosition: 'Observe NPC position', observeDetachedNpc: 'Observe NPC without structure',
  observedActive: 'Observed active block', observeBlock: 'Observe block state',
  milliseconds: 'Milliseconds', faultPort: 'Failure port', faultMode: 'Failure mode', enableFault: 'Inject failure', disableFault: 'Clear failure',
  record: 'Record commands', saveScenario: 'Save fixture in project', exportScenario: 'Export fixture', exportReport: 'Export report',
  initialState: 'Initial state and authored expectations (JSON)', choices: 'Player choices', state: 'Observed fake state',
  trace: 'Source-mapped trace', assertions: 'Authored assertions', ready: 'Scenario loaded', noSession: 'Load or create a scenario first.',
  stale: 'Project or fixture changed. Reload the scenario before execution; the previous report is stale.',
  replaceFixture: 'The fixture draft has changed. Export it before replacing it? Cancel preserves the draft.',
  scenarioSaved: 'Scenario saved in project', failure: 'Simulation refused; existing work retained',
  noProject: 'Open a project and select a dialogue first.', none: 'No saved fixture', unasserted: 'Unasserted — not a PASS',
  passed: 'Simulation assertions passed — not native qualification', failed: 'Simulation failed', unsupported: 'Unsupported',
  dialogue: 'Dialogue', recorded: 'Recorded commands', player: 'Player entity', npc: 'NPC entity', inventory: 'Inventory',
  notification: 'Inventory notification', credits: 'Credits', persistence: 'HSQLDB boundary', activation: 'Activation request',
  save: 'Native save boundary', unavailable: 'Unavailable', refuse: 'Refused', afterWrite: 'Error after write',
});
export function simulationMessage(key, locale = getLocale()) {
  if (!Object.hasOwn(simulationEnglish, key)) throw new Error('SIMULATION_MESSAGE_UNKNOWN: ' + key);
  return simulationTranslations[locale]?.[key] ?? simulationEnglish[key];
}
