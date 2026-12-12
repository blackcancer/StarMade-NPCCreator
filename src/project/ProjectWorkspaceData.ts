/** Closed legacy Blockly presentation normalization, independent of Blockly or a browser. */
import type { ProjectJson, ProjectObject } from './ProjectTypes.js';

const object = (value: ProjectJson): value is ProjectObject => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Preserve arbitrary fields/metadata; strip layout only at declared block locations. */
export function projectWorkspaceSemantics(state: ProjectObject): ProjectObject {
  const block = (value: ProjectJson): ProjectJson => {
    if (!object(value)) return value;
    const { id, x, y, collapsed, icons, inputs, next, ...rest } = value;
    const otherIcons = object(icons ?? null) ? Object.fromEntries(Object.entries(icons as ProjectObject).filter(([key]) => key !== 'comment')) : icons;
    const input = (value: ProjectJson): ProjectJson => object(value) ? { ...value,
      ...(value.block ? { block: block(value.block) } : {}), ...(value.shadow ? { shadow: block(value.shadow) } : {}) } : value;
    const retainIcons = icons !== undefined && (!object(icons) || Object.keys(otherIcons as ProjectObject).length > 0);
    return { ...rest, ...(retainIcons ? { icons: otherIcons as ProjectJson } : {}),
      ...(inputs !== undefined ? { inputs: object(inputs) ? Object.fromEntries(Object.entries(inputs).map(([key, child]) => [key, input(child)])) : inputs } : {}),
      ...(next !== undefined ? { next: input(next) } : {}) };
  };
  const { npcnotes, ...content } = state;
  return { ...content, ...(object(state.blocks ?? null) && Array.isArray((state.blocks as ProjectObject).blocks)
    ? { blocks: { ...state.blocks as ProjectObject, blocks: ((state.blocks as ProjectObject).blocks as readonly ProjectJson[]).map(block) } } : {}) };
}
