/**
 * Avoid a pinned Blockly SVG neighbour search when no other tree can be bumped.
 * The public timer, event group and PID remain entirely owned by Blockly. This
 * deliberately version-bound hook is private in Blockly 10.4.3; unknown engines
 * and custom methods keep their native behaviour. Nothing is cached about roots.
 */
const noop = () => {};
export function createAuthoringBumpPolicy(Blockly, workspace) {
  const nativePrototype = Blockly.BlockSvg?.prototype;
  const native = nativePrototype?.bumpNeighboursInternal;
  if (Blockly.VERSION !== '10.4.3' || workspace.rendered !== true || typeof native !== 'function') {
    return { installed: false, refresh: noop, dispose: noop };
  }
  let owner = workspace;
  const records = new WeakMap();
  const isNativeBlock = block => {
    if (block.workspace !== owner || owner.getBlockById(block.id) !== block) return false;
    const descriptor = Object.getOwnPropertyDescriptor(block, 'bumpNeighboursInternal');
    const record = records.get(block);
    // Do not invoke custom accessors while deciding whether to take a shortcut.
    const method = record && descriptor?.value === record.wrapper ? record.previous : descriptor;
    if (method) return method.value === native;
    return Object.getPrototypeOf(block) === nativePrototype
      && Object.getOwnPropertyDescriptor(nativePrototype, 'bumpNeighboursInternal')?.value === native;
  };
  const refresh = () => {
    if (!owner) return;
    for (const block of owner.getTopBlocks(false)) {
      if (records.has(block)) continue;
      const previous = Object.getOwnPropertyDescriptor(block, 'bumpNeighboursInternal');
      if (previous && !('value' in previous)) continue;
      if (block.bumpNeighboursInternal !== native) continue;
      const prototype = Object.getPrototypeOf(block);
      const wrapper = function (...args) {
        const effective = previous ? previous.value : Reflect.get(prototype, 'bumpNeighboursInternal', this);
        if (owner && this === block && this.workspace === owner && owner.getBlockById(this.id) === this && effective === native) {
          const roots = owner.getTopBlocks(false);
          // Native code only bumps connections belonging to a different root.
          // Read this at execution time, not at scheduling or capture time.
          if (roots.length === 1 && roots[0] === this.getRootBlock() && owner.getAllBlocks(false).every(isNativeBlock)) return;
        }
        return Reflect.apply(effective, this, args);
      };
      if (Reflect.defineProperty(block, 'bumpNeighboursInternal', { configurable: true, writable: true, value: wrapper })) {
        records.set(block, { previous, wrapper });
      }
    }
  };
  const dispose = () => {
    const current = owner;
    owner = null;
    if (!current) return;
    // WeakMap does not keep retired blocks alive. Former roots now connected to
    // another tree must also be restored; external/custom replacements survive.
    for (const block of current.getAllBlocks(false)) {
      const record = records.get(block);
      const descriptor = Object.getOwnPropertyDescriptor(block, 'bumpNeighboursInternal');
      if (!record || descriptor?.value !== record.wrapper) continue;
      if (record.previous) Reflect.defineProperty(block, 'bumpNeighboursInternal', record.previous);
      else Reflect.deleteProperty(block, 'bumpNeighboursInternal');
    }
  };
  return { installed: true, refresh, dispose };
}
