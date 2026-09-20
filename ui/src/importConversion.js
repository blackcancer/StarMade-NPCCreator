/** @fileoverview Serializable original Lua and blocking conversion diagnostics. */
const records = new WeakMap();
const runtimes = new WeakSet();

/** Validate untrusted workspace metadata before attaching it to a workspace. */
export function validateImportConversion(record) {
  if (!record || record.version !== 1 || typeof record.source !== 'string'
      || record.source.length > 2 * 1024 * 1024 || !Array.isArray(record.issues)
      || record.issues.length > 50000) throw new Error('INVALID_IMPORT_CONVERSION_RECORD');
  for (const issue of record.issues) {
    if (!issue || !['UNSUPPORTED_CREATE_STATEMENT', 'UNSUPPORTED_MODULE_TAIL', 'UNREPRESENTED_HOOK_BODY',
      'UNREPRESENTED_FUNCTION', 'UNSUPPORTED_MODULE_PREAMBLE', 'UNQUALIFIED_IMPORT_MODEL'].includes(issue.code)
        || !Number.isSafeInteger(issue.statement) || issue.statement < 1
        || typeof issue.text !== 'string' || issue.text.length > 200) {
      throw new Error('INVALID_IMPORT_CONVERSION_ISSUE');
    }
  }
}

/** Read immutable source metadata; absence means this workspace was not imported. */
export function getImportConversion(workspace) { return records.get(workspace); }

/** Install once per Blockly runtime; normal JSON/recovery saves retain the source. */
export function registerImportConversion(Blockly, inspectSource) {
  if (runtimes.has(Blockly)) return;
  Blockly.serialization.registry.register('npcImport', {
    priority: 100,
    save(workspace) {
      const record = records.get(workspace);
      return record ? structuredClone(record) : null;
    },
    load(record, workspace) {
      validateImportConversion(record);
      // JSON carries recoverable source, not trusted proof. Recompute diagnostics
      // without executing Lua; edited/stale issue lists cannot waive a failure.
      const checked = inspectSource(record.source).npcImport;
      records.set(workspace, Object.freeze({ version: 1, source: record.source,
        issues: Object.freeze(checked.issues.map(issue => Object.freeze({ ...issue }))),
      }));
    },
    clear(workspace) { records.delete(workspace); },
  });
  runtimes.add(Blockly);
}

/** Never present a lossy conversion as validated Lua, even after block editing. */
export function assertImportConversion(workspace) {
  const record = records.get(workspace);
  if (record?.issues.length) {
    throw new Error(`IMPORT_CONVERSION_BLOCKED: ${record.issues.length} unrepresented Lua statement(s). ${record.issues[0].code}: ${record.issues[0].text}. Original source retained; export the original source or workspace for recovery.`);
  }
}
