import assert from 'node:assert/strict';
import { freezeOwnedProjectRead } from '../src/project/ProjectReadSnapshot.js';
import { projectReadView, businessReadView } from '../ui/src/projectReadView.js';

describe('Owned immutable presentation snapshots', () => {
  it('rejects a substituted freeze port instead of publishing a writable descendant as immutable', () => {
    const freeze = Object.freeze, isFrozen = Object.isFrozen, child = { name: 'Mutable' }, snapshot = { child };
    let calls = 0;
    Object.freeze = value => { calls++; return value === child ? value : freeze(value); };
    Object.isFrozen = () => true;
    try {
      assert.equal(Object.isFrozen(child), true, 'Positive control invokes the substituted predicate');
      assert.throws(() => freezeOwnedProjectRead(snapshot), /PROJECT_READ_FREEZE_FAILED/);
    }
    finally { Object.freeze = freeze; Object.isFrozen = isFrozen; }
    assert.equal(calls, 2); assert.equal(isFrozen(snapshot), true); assert.equal(isFrozen(child), false);
    child.name = 'Positive control'; assert.equal(child.name, 'Positive control');
    assert.equal(freezeOwnedProjectRead(snapshot), snapshot); assert.equal(isFrozen(child), true);
  });
  it('freezes every descendant, including shallow-frozen parents and repeated references', () => {
    const child = { name: 'owned' }, snapshot = Object.freeze({ entries: [child, child], empty: null, enabled: true });
    assert.equal(freezeOwnedProjectRead(snapshot), snapshot);
    assert.ok(Object.isFrozen(snapshot.entries)); assert.ok(Object.isFrozen(child));
    assert.equal(Reflect.set(child, 'name', 'poison'), false); assert.equal(child.name, 'owned');
    assert.equal(freezeOwnedProjectRead(null), null); assert.equal(freezeOwnedProjectRead('text'), 'text');
  });
  it('uses explicit immutable read ports without reading or retaining a mutable fallback', () => {
    const project = freezeOwnedProjectRead({ project: { id: 'owner' } });
    const draft = freezeOwnedProjectRead({ project, stamp: {} });
    let detachedReads = 0;
    const controller = { projectView: () => project, project: () => { detachedReads++; return project; } };
    const host = { businessView: () => draft, businessDraft: () => { detachedReads++; return draft; } };
    assert.equal(projectReadView(controller), project); assert.equal(businessReadView(host), draft);
    assert.equal(detachedReads, 0);
    Reflect.deleteProperty(controller, 'projectView'); Reflect.deleteProperty(host, 'businessView');
    assert.equal(projectReadView(controller), project); assert.equal(businessReadView(host), draft);
    assert.equal(detachedReads, 2, 'Older host ports are actually exercised after removing the immutable ports');
  });
  it('keeps legacy detached-read ports live and does not cache results or authorization', () => {
    let revision = 0;
    const controller = { project: () => ({ revision: ++revision }) };
    const host = { businessDraft: () => ({ revision: ++revision }) };
    assert.equal(projectReadView(controller).revision, 1); assert.equal(businessReadView(host).revision, 2);
    assert.equal(projectReadView(controller).revision, 3); assert.equal(businessReadView(host).revision, 4);
  });
});
