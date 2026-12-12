import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { loadWorkspaceSilently } from '../ui/src/workspaceImport.js';
import {addComment, registerComments} from '../ui/src/projectComments.js';

describe('Workspace notes', () => {
  it('keeps content, coordinates and dimensions across saves and rejects invalid imports', () => {
    registerComments(Blockly);
    registerComments(Blockly);
    const workspace = new Blockly.Workspace();
    const row = {id:'note-1',x:-14,y:55,width:250,height:125,text:'Why?\n<script>'};
    const save = () => Blockly.serialization.workspaces.save(workspace).npcnotes;
    const load = npcnotes => loadWorkspaceSilently(Blockly, {npcnotes}, workspace);
    assert.equal(save(),undefined);
    load([row]);
    assert.deepEqual(save(),[row]);
    load(save());
    assert.deepEqual(save(),[row]);
    const group = Blockly.Events.getGroup(), undo = Blockly.Events.getRecordUndo();
    for (const bad of [{},Array(513),[null],[{}],[row,row],...[{id:''},{id:'x'.repeat(129)},{text:null},
      {text:'x'.repeat(65537)},{x:Infinity},{y:10000001},{height:0},{width:-1}].map(change=>[{...row,...change}])]) {
      assert.throws(()=>load(bad),/INVALID_WORKSPACE_NOTE/);
      assert.equal(Blockly.Events.getGroup(), group);
      assert.equal(Blockly.Events.getRecordUndo(), undo);
    }
    workspace.clear();
    const events = [];
    class Rendered extends Blockly.WorkspaceComment {
      initSvg() { events.push('init'); }
      render() { events.push('render'); }
    }
    workspace.rendered = true;
    addComment({WorkspaceCommentSvg:Rendered},workspace,row);
    workspace.rendered = false;
    assert.deepEqual(events,['init','render']);
    workspace.dispose();
  });
});
