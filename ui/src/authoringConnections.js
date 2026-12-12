/** Native undo groups, with a preflight for every occupied connection. */
import { addAuthoringBlock } from './authoringBlocks.js';

const incompatible = () => { throw new Error('AUTHORING_CONNECTION_INCOMPATIBLE'); };

export function rewriteBlock(Blockly, workspace, editable, id, type, replace) {
  const old = workspace.getBlockById(id);
  if (!old || !editable || !old.isEditable()) throw new Error('AUTHORING_READ_ONLY');
  if (replace && (!old.isDeletable() || old.getField('PROJECT_ID') || old.type.startsWith('npc_graph_')))
    throw new Error('AUTHORING_FIELD_UNAVAILABLE');
  const group = Blockly.Events.getGroup(), pairs = [], attached = [], originals = [];
  let fresh;
  Blockly.Events.setGroup(group || true);
  try {
    fresh = addAuthoringBlock(Blockly, workspace, true, type);
    const plan = (a, b) => {
      if (!a || !b || !workspace.connectionChecker.canConnect(a, b, false)) incompatible();
      pairs.push([a, b]);
    };
    const transfer = (source, destination) => {
      if (!source?.targetConnection) return;
      originals.push([source, source.targetConnection]);
      plan(destination, source.targetConnection);
    };
    if (replace) {
      transfer(old.outputConnection, fresh.outputConnection);
      transfer(old.previousConnection, fresh.previousConnection);
      transfer(old.nextConnection, fresh.nextConnection);
      for (const input of old.inputList) {
        transfer(input.connection, fresh.getInput(input.name)?.connection);
        for (const field of input.fieldRow) {
          if (!field.name || !field.EDITABLE) continue;
          const destination = fresh.getField(field.name);
          if (destination && destination.constructor === field.constructor) {
            destination.setValue(field.getValue());
            if (destination.getValue() !== field.getValue()) throw new Error('AUTHORING_FIELD_UNAVAILABLE');
          }
        }
      }
      if (!old.isEnabled()) fresh.setEnabled(false);
      const point = old.getRelativeToSurfaceXY(); fresh.moveBy(point.x, point.y);
    } else {
      if (!old.nextConnection?.targetConnection) throw new Error('AUTHORING_PORT_UNAVAILABLE');
      transfer(old.nextConnection, fresh.nextConnection);
      plan(old.nextConnection, fresh.previousConnection);
    }
    for (const [source] of originals) source.disconnect();
    for (const [left, right] of pairs) {
      left.connect(right);
      if (left.targetConnection !== right) incompatible();
      attached.push(left);
    }
    if (replace) old.dispose(false);
  } catch (error) {
    for (const connection of attached) connection.disconnect();
    for (const [source, target] of originals) if (!source.isConnected()) source.connect(target);
    fresh?.dispose(false);
    throw error;
  } finally { Blockly.Events.setGroup(group); }
  return fresh;
}
