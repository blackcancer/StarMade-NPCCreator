import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { gameLog, progression, readProfile, review, reviewedFiles, scene, targets } from './projectBridge.js';

export function projectCells(cells, yaw, tilt) {
  const a = yaw * Math.PI / 180, b = tilt * Math.PI / 180;
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  const points = cells.map(([x,y,z], index) => {
    const u = x*Math.cos(a) - z*Math.sin(a), d = x*Math.sin(a) + z*Math.cos(a);
    const v = y*Math.cos(b) - d*Math.sin(b);
    left = Math.min(left,u); right = Math.max(right,u); bottom = Math.min(bottom,v); top = Math.max(top,v);
    return { index, u, v, depth: y*Math.sin(b) + d*Math.cos(b) };
  });
  const scale = Math.min(510 / Math.max(1,right-left), 290 / Math.max(1,top-bottom));
  return points.sort((p,q) => p.depth - q.depth).map(({ index,u,v }) => ({
    index, x: 270 + scale*(u-(left+right)/2), y: 160 - scale*(v-(bottom+top)/2) }));
}
export function installBridge(browser, ui, authoring, simulation, Blockly, workspace) {
  const document = browser.document, el = id => document.getElementById('bridge' + id);
  const output = el('Result'), canvas = el('Canvas'), dialog = el('Dialog');
  let profiles = [], cells = [], points = [], reviewed, generation = 0;
  const profile = () => profiles[el('Server').selectedIndex];
  const structure = () => profile()?.structures[el('Structure').selectedIndex];
  const show = data => { output.textContent = JSON.stringify(data, null, 2); };
  const bind = (key, action, event = 'onclick') => el(key)[event] = async e => {
    try { await action(e); } catch (error) { output.textContent = error.message; }
  };
  const options = (key, rows) => el(key).replaceChildren(...rows.map((name, i) => new browser.Option(name, String(i))));
  const inspect = () => {
    const draft = ui.businessView();
    if (draft.dirty || ui.simulationInputState().legacy) throw new Error('PROJECT_UNAPPLIED_DRAFT');
    return { ...draft, id: ui.controller.dialogueId() };
  };
  const compile = ({ project, id }) => {
    const result = compileProjectPackage(project, id, undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    if (!result.package) throw new Error(JSON.stringify(result.diagnostics.slice(0, 5)));
    return result.package;
  };
  const script = () => {
    const view = inspect();
    return compile(view).scripts.find(row => row.dialogueRef === view.id);
  };
  const download = (name, text) => {
    const link = document.createElement('a');
    link.download = name;
    link.href = browser.URL.createObjectURL(new browser.Blob([text], { type: 'application/json' }));
    try { link.click(); } finally { browser.URL.revokeObjectURL(link.href); }
  };
  function draw() {
    points = projectCells(cells, el('Yaw').valueAsNumber, el('Tilt').valueAsNumber);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,540,320);
    for (const { index, x,y } of points) {
      const c = cells[index];
      ctx.fillStyle = c[5] ? c[4] ? '#65f1a4' : '#f1b265' : '#637387';
      ctx.fillRect(x-2,y-2,5,5);
    }
    const selected = points.find(p => p.index === el('Point').selectedIndex);
    if (selected) { ctx.strokeStyle = '#fff'; ctx.strokeRect(selected.x-5,selected.y-5,11,11); }
  }
  function changeGrid() {
    reviewed = null;
    cells = (structure()?.cells ?? []).filter(c => !el('Active').checked || c[5]);
    options('Point', cells.map(([x,y,z,id,on,active]) => [x,y,z].join(', ') + ' · #' + id + (active ? on ? ' ●' : ' ○' : ' —')));
    draw();
  }
  function changeServer() {
    options('Structure', profile().structures.map(s => s.id)); changeGrid();
    show({ build: profile().build, ids: profile().ids.length, structures: profile().structures.length });
  }
  bind('Title', () => { dialog.showModal(); reviewed = null; output.textContent = ''; el('Lua').textContent = ''; });
  async function read(file) {
    if (file.size > 8388608) throw new Error('BRIDGE_FILE_LIMIT');
    return file.text();
  }
  bind('Profile', async () => {
    const files = Array.from(el('Profile').files), token = ++generation;
    if (!files.length || files.length > 8) throw new Error('PROFILE_SELECT_1_TO_8');
    const next = await Promise.all(files.map(async file => readProfile(JSON.parse(await read(file)))));
    if (generation !== token) return;
    profiles = next;
    options('Server', files.map((f,i) => f.name + ' · ' + profiles[i].build)); changeServer();
  }, 'onchange');
  bind('Server', changeServer, 'onchange');
  for (const key of ['Structure','Active']) bind(key, changeGrid, 'onchange');
  for (const key of ['Point','Yaw','Tilt']) bind(key, draw, 'oninput');
  bind('Canvas', e => {
    const x = e.offsetX * 540 / canvas.clientWidth, y = e.offsetY * 320 / canvas.clientHeight;
    let distance = 144;
    for (const p of points) {
      const d = (p.x-x)**2 + (p.y-y)**2;
      if (d <= distance) { distance = d; el('Point').selectedIndex = p.index; }
    }
    draw();
  });
  bind('Apply', () => {
    inspect();
    const block = workspace.getBlockById(authoring.selection().blockId), cell = cells[el('Point').selectedIndex];
    const axes = ['X','Y','Z'];
    if (!cell || !block || !ui.controller.editable() || axes.some(axis => !block.getField(axis) || block.getInputTargetBlock(axis + '_VAR')))
      throw new Error('SELECT_LITERAL_XYZ_BLOCK');
    Blockly.Events.setGroup(true);
    try { axes.forEach((axis,i) => block.setFieldValue(cell[i], axis)); } finally { Blockly.Events.setGroup(false); }
    dialog.close();
  });
  bind('Check', () => { const { project,id } = inspect(); show(targets(project,id,structure())); });
  bind('Scene', () => {
    if (simulation.stageScene((input, actor) => scene(input, actor, structure(), el('Player').checked && profile()?.sample))) {
      dialog.close(); authoring.showView('test'); document.getElementById('simulationDefinition').open = true;
    }
  });
  bind('Locate', () => {
    const selected = authoring.selection().entityId, { sourceMap, lua } = script();
    const matches = sourceMap.filter(span => span.nodeId === selected);
    if (!matches.length) throw new Error('LUA_SOURCE_NOT_MAPPED');
    el('Line').value = matches[0].start.line;
    const lines = lua.split('\n');
    el('Lua').textContent = matches.map(s => lines.slice(s.start.line-1,s.end.line)
      .map((text,i) => (s.start.line+i) + '  ' + text).join('\n')).join('\n');
    show(matches);
  });
  bind('Go', async () => {
    const line = el('Line').valueAsNumber;
    const span = script().sourceMap.find(s => s.start.line <= line && line <= s.end.line);
    if (!span) throw new Error('LUA_SOURCE_NOT_MAPPED');
    dialog.close(); await authoring.selectEntity(span.nodeId, true);
  });
  bind('Progress', async () => show(progression(await read(el('Progress').files[0]))), 'onchange');
  bind('Log', async () => show(gameLog(await read(el('Log').files[0]), script())), 'onchange');
  bind('Plan', async () => {
    reviewed = null;
    const view = inspect(), pack = compile(view), server = profile(), grid = structure();
    const report = await review(view.project, pack, server, grid);
    if (profile() !== server || structure() !== grid || inspect().stamp !== view.stamp) throw new Error('REVIEW_STALE');
    reviewed = { stamp: view.stamp, pack, report }; show(report);
  });
  bind('Report', () => download('npc-deployment-review.json', reviewedFiles(reviewed, inspect().stamp).report));
  bind('Pack', () => download('npc-scripts.native-package.json', reviewedFiles(reviewed, inspect().stamp).pack));
  bind('Admin', () => {
    const { project,id } = inspect(), state = project.presentation.workspaces[id];
    if (!state || !ui.controller.editable()) throw new Error('ADMIN_EDITABLE_WORKSPACE_REQUIRED');
    const raw = JSON.stringify(state);
    if (new TextEncoder().encode(raw).length > 512000) throw new Error('ADMIN_WORKSPACE_LIMIT');
    if (browser.confirm(message('bridgeAllow'))) download('npc-admin-workspace.json', raw);
  });
}
