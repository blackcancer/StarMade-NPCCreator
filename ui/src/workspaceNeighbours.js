/** Owned native neighbour indexing and order-preserving connection relocation. */
const signatures = { getNeighbours: 2322129837, addConnection: 1969309860, removeConnection: 1109441962 };
const inactive = () => false;
const invalidators = new WeakMap();
const movements = new WeakMap();
const nativeSplice = Array.prototype.splice;

function hasDataCoordinates(point) {
  if (!point || (typeof point !== 'object' && typeof point !== 'function')) return false;
  const x = Object.getOwnPropertyDescriptor(point, 'x'), y = Object.getOwnPropertyDescriptor(point, 'y');
  return Boolean(x && y && Object.hasOwn(x, 'value') && Object.hasOwn(y, 'value'));
}

function signature(method) {
  if (typeof method !== 'function') return 0;
  let hash = 2166136261;
  for (const character of Function.prototype.toString.call(method)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * Install only on unmodified databases from the locked public Blockly 10.4.3.
 * No global prototype, serializer, connection ordering or drag policy changes.
 * Every native insertion/removal invalidates the complete derived index before
 * mutation, including failures. Foreign providers keep their original methods.
 * Native rendered members own a disposable moveTo method. Identical finite
 * tracked coordinates can avoid remove/add only when all database members are
 * enrolled and the actual Y position has no tie. Data/provider guards preserve
 * native assignments, failures and callbacks; no icon or field update is skipped.
 * Removal retires membership before mutation, so disposed connections are not
 * retained by the owner map, even after a failed or borrowed removal.
 * @returns {() => void|boolean} Idempotent retirement; inactive providers return false.
 */
export function installWorkspaceNeighbours(Blockly, workspace) {
  if (Blockly?.VERSION !== '10.4.3' || !Blockly.ConnectionDB || !Array.isArray(workspace?.connectionDBList)) return inactive;
  const databases = workspace.connectionDBList.filter(Boolean);
  if (!databases.length || !databases.every(db => Object.getPrototypeOf(db) === Blockly.ConnectionDB.prototype
      && Object.isExtensible(db) && Array.isArray(db.connections)
      && Object.keys(signatures).every(key => !Object.hasOwn(db, key) && signature(db[key]) === signatures[key]))) return inactive;
  const retire = databases.map(db => {
    let grid, indexedEntries;
    const native = db.getNeighbours, add = db.addConnection, remove = db.removeConnection;
    const klass = Blockly.RenderedConnection, prototype = klass?.prototype;
    const move = prototype && Object.getOwnPropertyDescriptor(prototype, 'moveTo')?.value;
    const dbPrototype = Blockly.ConnectionDB.prototype;
    const find = Object.getOwnPropertyDescriptor(dbPrototype, 'findIndexOfConnection')?.value;
    const calculate = Object.getOwnPropertyDescriptor(dbPrototype, 'calculateIndexForYPos')?.value;
    const states = klass && Object.getOwnPropertyDescriptor(klass, 'TrackedState')?.value, entriesAtInstall = db.connections;
    const canMove = Boolean(states && Object.getOwnPropertyDescriptor(states, 'TRACKED')?.value === 1)
      && signature(move) === 4027398975 && signature(find) === 654250623
      && signature(calculate) === 2816039237;
    const records = new Map(); let active = true;
    const closeMovement = connection => {
      const method = records.get(connection);
      if (!method) return;
      records.delete(connection);
      const descriptor = Object.getOwnPropertyDescriptor(connection, 'moveTo');
      if (descriptor?.value === method && descriptor.configurable) delete connection.moveTo;
    };
    const enrol = (connection, nextY, provided) => {
      if (!active || !canMove || !connection || Object.getPrototypeOf(connection) !== prototype
          || !Object.isExtensible(connection) || Object.hasOwn(connection, 'moveTo')
          || Object.getOwnPropertyDescriptor(prototype, 'moveTo')?.value !== move
          || !Object.getOwnPropertyDescriptor(prototype, 'moveTo').writable
          || Object.getOwnPropertyDescriptor(connection, 'db')?.value !== db
          || !hasDataCoordinates(connection)) return;
      // During native moveTo the insertion precedes the coordinate assignment.
      // Qualify its actual Y argument, not the connection's previous position.
      if (!Number.isFinite(provided ? nextY : Object.getOwnPropertyDescriptor(connection, 'y')?.value)) return;
      const method = function (x, y) {
        const dx = Object.getOwnPropertyDescriptor(connection, 'x'), dy = Object.getOwnPropertyDescriptor(connection, 'y');
        const entries = Object.getOwnPropertyDescriptor(db, 'connections')?.value;
        if (this === connection && active && records.get(connection) === method
            && Object.getOwnPropertyDescriptor(connection, 'moveTo')?.value === method
            && Object.getOwnPropertyDescriptor(prototype, 'moveTo')?.value === move
            && Object.getOwnPropertyDescriptor(connection, 'db')?.value === db
            && Object.getOwnPropertyDescriptor(connection, 'trackedState')?.value === 1
            && Object.getOwnPropertyDescriptor(klass, 'TrackedState')?.value === states
            && Object.getOwnPropertyDescriptor(states, 'TRACKED')?.value === 1
            && dx?.writable && dy?.writable && Object.hasOwn(dx, 'value') && Object.hasOwn(dy, 'value')
            && Number.isFinite(x) && Number.isFinite(y) && Object.is(x, dx.value) && Object.is(y, dy.value)
            && Object.getOwnPropertyDescriptor(db, 'addConnection')?.value === insert
            && Object.getOwnPropertyDescriptor(db, 'removeConnection')?.value === erase
            && !Object.hasOwn(db, 'findIndexOfConnection') && !Object.hasOwn(db, 'calculateIndexForYPos')
            && Object.getOwnPropertyDescriptor(dbPrototype, 'findIndexOfConnection')?.value === find
            && Object.getOwnPropertyDescriptor(dbPrototype, 'calculateIndexForYPos')?.value === calculate
            && entries === entriesAtInstall && records.size === entries.length
            && Object.getPrototypeOf(entries) === Array.prototype && !Object.hasOwn(entries, 'splice')
            && Array.prototype.splice === nativeSplice) {
          const index = Reflect.apply(find, db, [connection, y]);
          // Every member is an enrolled native data-coordinate connection.
          // Equal-Y ties retain remove/add because reinsertion can reorder them.
          if (index >= 0 && (index === 0 || entries[index - 1].y !== y)
              && (index + 1 === entries.length || entries[index + 1].y !== y)) return true;
        }
        return Reflect.apply(move, this, [x, y]);
      };
      records.set(connection, method); connection.moveTo = method;
    };
    const movement = { enrol, close: closeMovement }; movements.set(db, movement);
    const invalidate = () => { grid = undefined; indexedEntries = undefined; };
    const invalidateReceiver = receiver => { invalidate(); const close = invalidators.get(receiver); if (close) close(); };
    invalidators.set(db, invalidate);
    const insert = function (...args) {
      invalidateReceiver(this);
      const result = Reflect.apply(add, this, args);
      movements.get(this)?.enrol(args[0], args[1], true); return result;
    };
    const erase = function (...args) {
      invalidateReceiver(this); movements.get(this)?.close(args[0]);
      return Reflect.apply(remove, this, args);
    };
    const query = function (point, radius) {
      const fallback = () => { invalidate(); return Reflect.apply(native, this, [point, radius]); };
      if (this !== db || this.addConnection !== insert || this.removeConnection !== erase
          || !hasDataCoordinates(point)
          || !Number.isFinite(radius) || radius < 0.000001 || radius > 1000000000
          || !Number.isFinite(point.x) || !Number.isFinite(point.y)
          || Math.abs(point.x) > 1073741824 || Math.abs(point.y) > 1073741824) return fallback();
      // Expand bucket bounds for floating-point subtraction; the final native
      // square-root predicate, not the grid, decides actual membership.
      const margin = Number.EPSILON * Math.max(Math.abs(point.x), Math.abs(point.y), radius, 1) * 8;
      const left = Math.floor((point.x - radius - margin) / 64), right = Math.floor((point.x + radius + margin) / 64);
      const top = Math.floor((point.y - radius - margin) / 64), bottom = Math.floor((point.y + radius + margin) / 64);
      if ((right - left + 1) * (bottom - top + 1) > 64) return fallback();
      const entries = this.connections;
      if (!grid || entries !== indexedEntries) {
        grid = new Map(); indexedEntries = entries;
        for (let index = 0; index < entries.length; index++) {
          const connection = entries[index];
          if (!hasDataCoordinates(connection) || !Number.isFinite(connection.x) || !Number.isFinite(connection.y)
              || Math.abs(connection.x) > 1073741824 || Math.abs(connection.y) > 1073741824) return fallback();
          const key = Math.floor(connection.x / 64) + ':' + Math.floor(connection.y / 64);
          const row = { connection, index }, bucket = grid.get(key);
          if (bucket) bucket.push(row); else grid.set(key, [row]);
        }
      }
      // Preserve native pivot and traversal order, including the first tested
      // point at the backward stopping boundary and equal-Y tie asymmetry.
      let start = 0, upper = entries.length - 2, pivot = upper;
      while (start < pivot) {
        if (entries[pivot].y < point.y) start = pivot; else upper = pivot;
        pivot = Math.floor((start + upper) / 2);
      }
      let low = 0, high = Math.max(0, pivot + 1);
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (point.y - entries[middle].y >= radius) low = middle + 1; else high = middle;
      }
      const backwardStop = low - 1, matches = [];
      for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) {
        for (const row of grid.get(x + ':' + y) ?? []) {
          if (row.index <= pivot && row.index < backwardStop) continue;
          const dx = point.x - row.connection.x, dy = point.y - row.connection.y;
          if (Math.sqrt(dx * dx + dy * dy) <= radius) matches.push(row);
        }
      }
      matches.sort((a, b) => a.index <= pivot
        ? (b.index <= pivot ? b.index - a.index : -1)
        : (b.index <= pivot ? 1 : a.index - b.index));
      return matches.map(row => row.connection);
    };
    db.addConnection = insert; db.removeConnection = erase; db.getNeighbours = query;
    for (const connection of entriesAtInstall) enrol(connection);
    return () => {
      active = false; invalidate();
      for (const connection of records.keys()) closeMovement(connection);
      if (movements.get(db) === movement) movements.delete(db);
      if (invalidators.get(db) === invalidate) invalidators.delete(db);
      // Do not overwrite a later provider replacement during retirement.
      if (db.addConnection === insert) delete db.addConnection;
      if (db.removeConnection === erase) delete db.removeConnection;
      if (db.getNeighbours === query) delete db.getNeighbours;
    };
  });
  return () => { retire.forEach(close => close()); };
}
