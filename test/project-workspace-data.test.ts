import assert from 'node:assert/strict';
import { projectWorkspaceSemantics } from '../src/project/ProjectWorkspaceData.js';
import type { ProjectJson, ProjectObject } from '../src/project/ProjectTypes.js';

describe('Pure legacy workspace semantic normalization', () => {
  it('strips presentation only at declared block locations and preserves business metadata', () => {
    const metadata = { id: 'business-id', x: 9, y: 8, collapsed: true,
      comment: 'business comment', icons: { comment: 'business icon' },
      block: { id: 'not-a-connection', x: 7 }, blocks: [{ id: 'not-a-workspace' }] };
    const leaf = { type: 'npc_say', id: 'visual-leaf', x: 3, y: 4, collapsed: false,
      disabled: false, fields: { TEXT: 'Original text', ...metadata },
      extraState: metadata, icons: { comment: 'editor note' }, comment: 'opaque direct comment' };
    const leafExpected = { type: 'npc_say', disabled: false, fields: { TEXT: 'Original text', ...metadata },
      extraState: metadata, comment: 'opaque direct comment' };
    const source: ProjectObject = { ...metadata, variables: [{ id: 'variable-id', name: 'counter' }],
      blocks: { id: 'container-id', x: 1, languageVersion: 0, metadata, blocks: [{
        type: 'npc_greeting', id: 'visual-root', x: 12, y: -4, collapsed: true,
        disabled: true, enabled: false, fields: metadata, extraState: metadata,
        metadata, comment: 'not an editor icon', icons: { comment: { text: 'remove' }, custom: metadata, warning: 'retain' },
        inputs: { CHOICES: { block: leaf, shadow: { ...leaf, disabled: true }, id: 'connection-id', x: 5, metadata } },
        next: { block: leaf, shadow: leaf, id: 'next-id', collapsed: true, metadata },
      }] } };
    const before = JSON.stringify(source);
    const expected: ProjectObject = { ...metadata, variables: [{ id: 'variable-id', name: 'counter' }],
      blocks: { id: 'container-id', x: 1, languageVersion: 0, metadata, blocks: [{
        type: 'npc_greeting', disabled: true, enabled: false, fields: metadata, extraState: metadata,
        metadata, comment: 'not an editor icon', icons: { custom: metadata, warning: 'retain' },
        inputs: { CHOICES: { block: leafExpected, shadow: { ...leafExpected, disabled: true }, id: 'connection-id', x: 5, metadata } },
        next: { block: leafExpected, shadow: leafExpected, id: 'next-id', collapsed: true, metadata },
      }] } };
    assert.deepEqual(projectWorkspaceSemantics(source), expected);
    assert.equal(JSON.stringify(source), before);
    assert.deepEqual(projectWorkspaceSemantics(expected), expected);
  });

  it('preserves absent, scalar, array and non-workspace blocks containers unchanged', () => {
    const cases: ProjectObject[] = [{}, ...[null, false, 0, 'opaque', [], {},
      { blocks: null }, { blocks: 'opaque' }, { blocks: {} }, { blocks: [] },
    ].map(blocks => ({ blocks }))];
    for (const source of cases) {
      const before = JSON.stringify(source);
      assert.deepEqual(projectWorkspaceSemantics(source), source);
      assert.equal(JSON.stringify(source), before);
    }
  });

  it('retains non-object block entries and opaque input/next values without recursive stripping', () => {
    const scalars: ProjectJson[] = [null, false, true, 0, 2, '', 'opaque', [{ id: 'array-payload', x: 1 }]];
    const blocks: ProjectJson[] = [...scalars, {}, ...scalars.map(value => ({ type: 'opaque', inputs: value, next: value })),
      { inputs: { absent: {}, nil: null, primitive: 3, array: [{ id: 'metadata' }],
        falsy: { block: null, shadow: false, id: 'retained' },
        zero: { block: 0, shadow: '', y: 3 },
        truthy: { block: 'opaque', shadow: true },
        empty: { block: {}, shadow: {} } } },
      { next: {} }, { next: { block: null, shadow: false } },
    ];
    const source = { blocks: { blocks } };
    assert.deepEqual(projectWorkspaceSemantics(source), source);
  });

  it('removes only editor comment icons while retaining all unknown icon representations, including falsy values', () => {
    const cases: [ProjectJson, ProjectObject][] = [
      [null, { icons: null }], [false, { icons: false }], [0, { icons: 0 }], ['', { icons: '' }], [{}, {}], [[], { icons: [] }],
      [{ comment: 'remove' }, {}],
      [{ comment: 'remove', custom: { id: 'retain', x: 1, comment: 'keep' } },
        { icons: { custom: { id: 'retain', x: 1, comment: 'keep' } } }],
      [true, { icons: true }], [5, { icons: 5 }], ['opaque', { icons: 'opaque' }],
      [[{ comment: 'array data', id: 'retain' }], { icons: [{ comment: 'array data', id: 'retain' }] }],
    ];
    for (const [icons, expected] of cases) {
      const source = { blocks: { blocks: [{ icons }] } };
      const before = JSON.stringify(source);
      assert.deepEqual(projectWorkspaceSemantics(source), { blocks: { blocks: [expected] } });
      assert.equal(JSON.stringify(source), before);
    }
  });
});
