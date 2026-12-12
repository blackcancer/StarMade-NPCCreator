/** Blockly 10 only serializes attached bubbles. Preserve standalone workspace
 * comments with their own serializer, also in the headless capture worker. */
export function addComment(Blockly, workspace, row) {
  const Comment = workspace.rendered ? Blockly.WorkspaceCommentSvg : Blockly.WorkspaceComment;
  const note = new Comment(workspace, row.text, row.height, row.width, row.id);
  if (workspace.rendered) {
    note.initSvg(true);
    note.render();
  }
  note.moveBy(row.x, row.y);
  return note;
}

export function registerComments(Blockly) {
  const key = 'npcnotes';
  if (Blockly.registry.hasItem(Blockly.registry.Type.SERIALIZER, key)) return;
  Blockly.serialization.registry.register(key, {
    priority: 40,
    clear(workspace) {
      for (const note of workspace.getTopComments()) note.dispose();
    },
    save(workspace) {
      const rows = workspace.getTopComments().map(note => {
        const {x,y} = note.getRelativeToSurfaceXY();
        return {id:note.id, text:note.getContent(), width:note.getWidth(), height:note.getHeight(), x, y};
      });
      return rows.length ? rows : null;
    },
    load(rows, workspace) {
      if (!Array.isArray(rows) || rows.length > 512) throw new Error('INVALID_WORKSPACE_NOTES');
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 128 ||
            typeof row.text !== 'string' || row.text.length > 65536 ||
            ![row.x,row.y,row.width,row.height].every(n => Number.isFinite(n) && Math.abs(n) <= 10000000) ||
            row.width <= 0 || row.height <= 0 || workspace.getCommentById(row.id)) throw new Error('INVALID_WORKSPACE_NOTE');
        addComment(Blockly, workspace, row);
      }
    }
  });
}
