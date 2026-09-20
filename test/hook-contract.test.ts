import { expect } from 'chai';
import { assertCompatibleHookDefinitions, validateHookArguments, validateHookDefinition, validateLuaIdentifier } from '../src/core/HookContract.js';

describe('Shared hook function contract', () => {
  const definition = { funcName: 'shared', body: ['return 0'] };
  it('validates Lua identifiers and protects the entry point', () => {
    for (const value of ['valid', '_private', 'a123']) expect(() => validateLuaIdentifier(value)).not.to.throw();
    for (const value of [null, 1, '', '1first', 'semi;colon', 'negative_-1', 'with space', 'end', 'function', 'goto']) {
      expect(() => validateLuaIdentifier(value)).to.throw(/Invalid Lua identifier/);
    }
    expect(() => validateHookDefinition({ ...definition, funcName: 'create' })).to.throw(/entry point/);
    for (const funcName of ['__npc_result_1', '__npc_live_instance_1', '__npc_text_entry2', 'pcall', 'type', 'error', 'tostring']) {
      expect(() => validateHookDefinition({ ...definition, funcName })).to.throw(/reserved for result validation/);
    }
  });
  it('keeps valid formal names separate from trusted bound expressions', () => {
    expect(() => validateHookDefinition(definition)).not.to.throw();
    expect(() => validateHookDefinition({ ...definition, parameterNames: [] })).not.to.throw();
    expect(() => validateHookDefinition({ ...definition, parameterNames: ['amount', 'label'] })).not.to.throw();
    for (const names of [null, 'amount', ['same', 'same'], ['dialogObject'], ['end'], ['1value']]) {
      expect(() => validateHookDefinition({ ...definition, parameterNames: names } as any)).to.throw();
    }
    for (const body of [null, 'return 0', [], [12]]) expect(() => validateHookDefinition({ ...definition, body } as any)).to.throw(/body/);
    for (const args of [null, '11', [12], [' ']]) expect(() => validateHookArguments(definition, args as any)).to.throw(/arguments/);
    expect(() => validateHookArguments(definition, [])).not.to.throw();
    expect(() => validateHookArguments(definition, ['11', '"value"'])).not.to.throw();
    expect(() => validateHookArguments({ ...definition, parameterNames: ['amount'] }, ['22'])).not.to.throw();
    expect(() => validateHookArguments({ ...definition, parameterNames: ['amount'] }, [])).to.throw(/count/);
  });
  it('compares complete function contracts while allowing independent attachments', () => {
    assertCompatibleHookDefinitions(definition, { ...definition });
    assertCompatibleHookDefinitions({ ...definition, parameterNames: [] }, { ...definition, parameterNames: [] });
    for (const incoming of [
      { ...definition, funcName: 'another' }, { ...definition, body: ['return 1'] },
      { ...definition, parameterNames: [] },
    ]) expect(() => assertCompatibleHookDefinitions(definition, incoming)).to.throw(/Conflicting/);
  });
  it('preserves explicit custom import intent when hook symbols are shared', () => {
    for (const opaque of [true, false]) {
      const custom = { ...definition, opaque };
      expect(() => validateHookDefinition(custom)).not.to.throw();
      expect(() => assertCompatibleHookDefinitions(custom, { ...custom })).not.to.throw();
    }
    expect(() => assertCompatibleHookDefinitions(definition, { ...definition, opaque: false })).not.to.throw();
    expect(() => assertCompatibleHookDefinitions({ ...definition, opaque: false }, definition)).not.to.throw();
    expect(() => assertCompatibleHookDefinitions(definition, { ...definition, opaque: true })).to.throw(/Conflicting/);
    for (const opaque of [null, 1, 'true']) {
      expect(() => validateHookDefinition({ ...definition, opaque } as any)).to.throw(/opaque/);
    }
  });
});
