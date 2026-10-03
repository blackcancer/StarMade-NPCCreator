/** Closed numeric HSQLDB cell model. Other DDL remains unsupported, never silently unconstrained. */
import type { DialogueIR } from '../core/DialogueIR.js';
import type { DialoguePersistentValue } from '../core/DialogueRuntimePorts.js';
import { SimulationError } from './SimulationTypes.js';

/** Validate the actual destination domain after arithmetic, before changing the fake SQL row. */
export function simulationSqlCell(ir: DialogueIR, table: string, column: string, value: DialoguePersistentValue): number | null {
  const declaration = ir.persistence?.tables.find(item => item.name === table);
  // Only a two-column numeric row is modeled. DEFAULT/CHECK/foreign keys and additional columns need a qualified adapter.
  const shape = declaration?.columns.match(/^\s*"PLAYER"\s+VARCHAR\((\d+)\)\s+PRIMARY\s+KEY\s*,\s*"([A-Za-z_][A-Za-z0-9_]*)"\s+(SMALLINT|INTEGER|BIGINT|DOUBLE)(\s+NOT\s+NULL)?\s*$/i);
  if (!shape || Number(shape[1]) < 255 || shape[2] !== column) throw new SimulationError('SIMULATION_UNSUPPORTED_SQL_SCHEMA', table + '.' + column);
  if (value === null) {
    if (shape[4]) throw new SimulationError('SIMULATION_SQL_NOT_NULL', table + '.' + column);
    return null;
  }
  // LONGVARCHAR upsert parameters are coerced by HSQLDB, not by JavaScript's boolean or binary/octal grammar.
  if (typeof value === 'string' && /^ *[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)? *(?![\s\S])/.test(value)) value = Number(value);
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    throw new SimulationError('SIMULATION_SQL_NUMBER', table + '.' + column);
  const type = shape[3].toUpperCase();
  if (type !== 'DOUBLE') {
    // Fractional INTEGER assignment rounding is not covered by this adapter's qualified domain.
    if (!Number.isInteger(value)) throw new SimulationError('SIMULATION_UNSUPPORTED_SQL_ROUNDING', table + '.' + column);
    const minimum = type === 'SMALLINT' ? -32768 : type === 'INTEGER' ? -2147483648 : -Number.MAX_SAFE_INTEGER;
    const maximum = type === 'SMALLINT' ? 32767 : type === 'INTEGER' ? 2147483647 : Number.MAX_SAFE_INTEGER;
    if (value < minimum || value > maximum) throw new SimulationError('SIMULATION_SQL_RANGE', table + '.' + column);
  }
  return value;
}
