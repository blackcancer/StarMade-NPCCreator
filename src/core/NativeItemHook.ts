/** @fileoverview Validated native-priced equipment, crew and enum bindings. */
import type { HookDefinition } from './Hook.js';
import { validateLuaIdentifier } from './HookContract.js';
import { luaStringLiteral } from '../emitter/LuaText.js';

/** Native method names, not executable input supplied by a project. */
export const ITEM_METHODS = Object.freeze({
  laser: 'giveLaserWeapon', sniper: 'giveSniperRifle', rocket: 'giveRocketLauncher',
  helmet: 'giveHelmet', healing: 'giveHealingBeam', power: 'givePowerSupplyBeam',
  marker: 'giveMarkerBeam', transporter: 'giveTransporterMarkerBeam',
  grapple: 'giveGrappleBeam', torch: 'giveTorchBeam', prohibiter: 'giveBuildProhibiter', flashlight: 'giveFlashLight',
});
/** Closed equipment choices backed by the qualified native method bindings. */
export type NativeEquipmentKind = keyof typeof ITEM_METHODS;

/** Public enum identifiers in the selected native profile; no engine implementation. */
export const META_TYPES = Object.freeze(['WEAPON', 'HELMET', 'BLUEPRINT', 'RECIPE', 'LOG_BOOK',
  'FLASH_LIGHT', 'BUILD_PROHIBITER', 'BLOCK_STORAGE', 'VIRTUAL_BLUEPRINT'] as const);
/** Enum identifier only; valid subtypes still depend on the game catalog. */
export type NativeMetaItemType = typeof META_TYPES[number];

/** Validate a native nonnegative int cost or signed short subtype without narrowing. */
export function itemNumber(value: unknown, kind: 'COST' | 'SUBTYPE'): number {
  const minimum = kind === 'COST' ? 0 : -32768;
  const maximum = kind === 'COST' ? 2147483647 : 32767;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`INVALID_ITEM_${kind}: Expected an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

/** Normalize a Blockly decimal integer; never accept expressions or coercive values. */
export function itemNumberField(value: unknown, kind: 'COST' | 'SUBTYPE'): number {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
  return itemNumber(value, kind);
}

const costGuard = [
  'if type(cost) ~= "number" or cost < 0 or cost > 2147483647 or cost % 1 ~= 0 then',
  '  error("INVALID_ITEM_COST: Expected a nonnegative Java int", 0)',
  'end',
];

/**
 * Bind the native price independently from the shared method definition.
 * @throws Error for unknown methods, invalid costs or invalid variable identifiers.
 * @returns A hook with native 0/-1/-2 outcomes; effects are not a SQL transaction.
 * @example createPricedHook('spawnCrew', 50000);
 */
export function createPricedHook(method: string, cost: number, variable = ''): HookDefinition {
  if (method !== 'spawnCrew' && !(Object.values(ITEM_METHODS) as readonly string[]).includes(method)) throw new Error('Unknown priced native method: ' + method);
  let argument: string;
  if (variable) { validateLuaIdentifier(variable); argument = variable; }
  else argument = String(itemNumber(cost, 'COST'));
  return { funcName: method + 'Hook', parameterNames: ['cost'], params: [argument],
    ...(variable ? {} : { action: method === 'spawnCrew' ? { kind: 'spawn-crew' as const, cost }
      : { kind: 'grant-equipment' as const, equipment: (Object.keys(ITEM_METHODS) as NativeEquipmentKind[])
        .find(equipment => ITEM_METHODS[equipment] === method)!, cost } }),
    body: [...costGuard, `return dialogObject:${method}(cost);`] };
}

/**
 * Bind the actual Java enum, signed short subtype and nonnegative int price.
 * Catalog-specific subtype validity and successful game effects require qualification.
 * @throws Error for unknown enum identifiers or out-of-range numeric arguments.
 * @returns A reusable definition returning native 0/-1/-2.
 * @example createMetaItemHook('HELMET', -1, 0);
 */
export function createMetaItemHook(metaType: string, subType: number, cost: number): HookDefinition {
  if (!(META_TYPES as readonly string[]).includes(metaType)) throw new Error('INVALID_META_TYPE: Unknown native enum identifier.');
  itemNumber(subType, 'SUBTYPE'); itemNumber(cost, 'COST');
  return { funcName: 'giveMetaItemHook', parameterNames: ['metaType', 'subType', 'cost'],
    action: { kind: 'grant-meta-item', metaType: metaType as NativeMetaItemType, subType, cost },
    params: [luaStringLiteral(metaType), String(subType), String(cost)], body: [
      ...costGuard,
      'if type(subType) ~= "number" or subType < -32768 or subType > 32767 or subType % 1 ~= 0 then',
      '  error("INVALID_ITEM_SUBTYPE: Expected a Java short", 0)',
      'end',
      'local allowed = { ' + META_TYPES.map(name => name + ' = true').join(', ') + ' }',
      'if type(metaType) ~= "string" or not allowed[metaType] then error("INVALID_META_TYPE", 0) end',
      'local MetaType = luajava.bindClass("org.schema.game.common.data.element.meta.MetaObjectManager$MetaObjectType")',
      'return dialogObject:giveMetaItem(MetaType[metaType], subType, cost);',
    ] };
}
