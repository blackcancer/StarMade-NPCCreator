/**
 * World-scoped HSQLDB state example: visits and one mission flag per player.
 * This demonstrates storage and graph construction, not reward/payment safety.
 * Generated Lua uses installed StarMade JARs, never external Java source.
 */
import { DialogBuilder, DialogNode, Hooks, HsqlState, LuaEmitter } from '../src/index.js';

const db = new HsqlState({ projectId: 'quest_example', moduleId: 'guide' })
  .defineTable('guide_state', {
    player: 'VARCHAR(255) NOT NULL PRIMARY KEY',
    visits: 'INTEGER NOT NULL DEFAULT 0',
    accepted: 'BOOLEAN DEFAULT FALSE',
  });

const countVisit = Hooks.custom('countGuideVisit', [
  'local player = ' + db.playerKey(),
  ...db.linesIncrement('guide_state', 'visits', 'player'),
  'return 0',
]);
const acceptMission = Hooks.custom('acceptGuideMission', [
  ...db.linesSet('guide_state', 'accepted', 'true', db.playerKey()),
  'return 0',
]);
const checkMission = Hooks.custom('checkGuideMission', [
  `local accepted = ${db.exprGet('guide_state', 'accepted', db.playerKey(), 'false')}`,
  'if accepted then return 0 end',
  'return -1',
]);

const script = new DialogBuilder({ name: 'quest-guide', db, description: 'HSQLDB state demonstration' })
  .greeting('Welcome. I can record your visit and mission acceptance.')
  .addChoice('Record this visit.', node => node.customHook(countVisit, {
    0: new DialogNode('visitSaved', 'Your visit has been recorded.'),
  }))
  .addChoice('Accept the demonstration mission.', node => node.customHook(acceptMission, {
    0: new DialogNode('missionSaved', 'Acceptance recorded. This example grants no reward.'),
  }))
  .addChoice('Have I accepted?', node => node.customHook(checkMission, {
    0: new DialogNode('missionAccepted', 'You have accepted this mission.'),
    [-1]: new DialogNode('missionNotAccepted', 'You have not accepted this mission.'),
  }))
  .addChoice('Goodbye.')
  .build();

console.log(LuaEmitter.emit(script));
