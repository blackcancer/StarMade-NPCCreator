/** @fileoverview Keyboard authoring through real Blockly fields/connections, never a second business editor. */

/** Describe editable fields using their actual validators/options, excluding progression-address edits. */
export function authoringBlockFields(Blockly, workspace, blockId) {
  const block = workspace.getBlockById(blockId);
  if (!block) return [];
  return block.inputList.flatMap(input => input.fieldRow.filter(field => field.name && field.EDITABLE).map(field => {
    const variable = field instanceof Blockly.FieldVariable;
    const dropdown = field instanceof Blockly.FieldDropdown;
    const type = dropdown ? 'select' : field instanceof Blockly.FieldCheckbox ? 'checkbox'
      : field instanceof Blockly.FieldNumber ? 'number' : 'text';
    const options = dropdown ? field.getOptions(true).filter(([, id]) => !variable || workspace.getVariableById(id))
      .map(([label, value]) => ({ label: typeof label === 'string' ? label : label.alt, value })) : [];
    return { name: field.name, value: field.getValue(), type, options,
      locked: ['PROJECT_ID', 'MODULE_ID'].includes(field.name),
      minimum: type === 'number' && Number.isFinite(field.getMin()) ? field.getMin() : null,
      maximum: type === 'number' && Number.isFinite(field.getMax()) ? field.getMax() : null,
      precision: type === 'number' ? field.getPrecision() : null };
  }));
}

/** A user edit emits the normal field event; the existing project listener performs capture exactly once. */
export function editAuthoringField(workspace, editable, blockId, name, value) {
  if (!editable) throw new Error('AUTHORING_READ_ONLY');
  const block = workspace.getBlockById(blockId), field = block?.getField(name);
  if (!field?.EDITABLE || ['PROJECT_ID', 'MODULE_ID'].includes(name)) throw new Error('AUTHORING_FIELD_UNAVAILABLE');
  const before = field.getValue();
  block.setFieldValue(value, name);
  const after = field.getValue();
  return { accepted: before !== after || String(before) === String(value), changed: before !== after, value: after };
}

/** Describe empty/occupied typed sockets. Occupied children are never displaced by a quick command. */
export function authoringBlockPorts(workspace, blockId) {
  const block = workspace.getBlockById(blockId);
  if (!block) return [];
  const ports = block.inputList.filter(input => input.connection).map(input => ({ name: input.name,
    targetId: input.connection.targetBlock()?.id ?? null, check: input.connection.getCheck() }));
  if (block.nextConnection) ports.push({ name: '$next', targetId: block.getNextBlock()?.id ?? null,
    check: block.nextConnection.getCheck() });
  return ports;
}

/**
 * Create/connect an actual block as one Blockly undo group. Failure rolls back
 * only the new block; existing children and the caller's event context survive.
 * @param {object} Blockly Installed Blockly namespace.
 * @param {object} workspace Current real workspace.
 * @param {boolean} editable Verified project projection permission.
 * @param {string} type Registered block type, not imported executable source.
 * @param {{blockId:string,port:string}|null} attachment Explicit socket, or detached draft.
 * @returns {object} Created Blockly block. Project capture is event-owned.
 */
export function addAuthoringBlock(Blockly, workspace, editable, type, attachment = null) {
  if (!editable) throw new Error('AUTHORING_READ_ONLY');
  if (!Object.hasOwn(Blockly.Blocks, type)) throw new Error('AUTHORING_UNKNOWN_BLOCK');
  let connection = null;
  if (attachment) {
    const owner = workspace.getBlockById(attachment.blockId);
    connection = attachment.port === '$next' ? owner?.nextConnection : owner?.getInput(attachment.port)?.connection;
    if (!connection) throw new Error('AUTHORING_PORT_UNAVAILABLE');
    if (connection.isConnected()) throw new Error('AUTHORING_PORT_OCCUPIED');
  }
  const previousGroup = Blockly.Events.getGroup();
  const createdId = Blockly.utils.idGenerator.genUid();
  Blockly.Events.setGroup(previousGroup || true);
  let block;
  try {
    block = workspace.newBlock(type, createdId);
    // A new central attachment has no admitted reference pair yet. Keep it as
    // an explicit disabled draft until the author chooses references and enables
    // it; connecting placeholders must not replace a valid view by opaque data.
    if (type === 'npc_campaign_transition') block.setEnabled(false);
    if (connection) {
      const candidate = block.outputConnection ?? block.previousConnection;
      if (!candidate || !workspace.connectionChecker.canConnect(connection, candidate, false)) throw new Error('AUTHORING_CONNECTION_INCOMPATIBLE');
      connection.connect(candidate);
    }
    // Headless contract tests have real connections/fields but no SVG renderer.
    if (block.initSvg) { block.initSvg(); block.render(); }
  } catch (error) {
    // A throwing init may register its block before newBlock returns it.
    block = workspace.getBlockById(createdId);
    if (block) block.dispose(false);
    throw error;
  } finally { Blockly.Events.setGroup(previousGroup); }
  return block;
}
