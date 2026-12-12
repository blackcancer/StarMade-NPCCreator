/**
 * @fileoverview Shared native graph validation, binding and Lua emission.
 * No DOM, authoring singleton, Java source or runtime I/O is used here. Prefix
 * fragments are supplied by qualified storage/authoring adapters, never evaluated.
 */
import type { NativeDialogueProgram, NativeDialogueNode, NativeDialogueHook, NativeDialogueSourceSpan, DialogueDeclarationSourceSpan } from '../core/NativeDialogueProgram.js';
import { JAVA_CLASSES } from '../core/DialogObject.js';
import { readLiveValueContract, LIVE_VALUE_MARKER } from './LiveValue.js';
import { RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_HELPER, runtimeValueExpression } from './RuntimeVariables.js';
import { textExpr, luaStringLiteral } from './LuaText.js';
import { CUSTOM_HOOK_MARKER, assertCompatibleHookDefinitions, validateHookDefinition, validateHookArguments } from '../core/HookContract.js';
import { luaLongComment } from './LuaText.js';
import { validateCreateLocalCount, validateDialogGraph } from '../core/GraphContract.js';
import { emitResultGuard, RESULT_GUARD_PREFIX } from './HookResultGuard.js';
import { isDialogueMenuPresentation } from '../core/DialogNode.js';
import { readDialogueDisplayHook } from '../core/DialogueDisplays.js';
import { semanticsForHook } from '../core/DialogueHookSemantics.js';
import type { DialogueDiagnostic } from '../core/DialogueIR.js';
import { validateDialogueEntry, validateDialogueDependencies, type DialogueSemanticNode } from '../core/DialogueSemanticValidation.js';
import type { EntrySemantics } from '../core/DialogueHookSemantics.js';
import { decodeDialogueCampaignBundle, validateDialogueCampaignContext, DIALOGUE_CAMPAIGN_SESSION } from '../core/DialogueCampaigns.js';
import { emitCampaignRuntime } from '../db/CampaignRuntime.js';
import { emitBoundedWaitRuntime } from './BoundedWait.js';
import { emitNativeWaitEntryRuntime } from './NativeWaitEntry.js';
import { emitNativeScaleRuntime } from './NativeScaleRuntime.js';
import { nativeConstructionIsScaled, nativeConstructionReference, NATIVE_CONSTRUCTION_HELPER_STATEMENTS } from './NativeConstructionLayout.js';

/** Emit native statements and construction spans from an explicit lowering model. */
export function compileNativeDialogue(program: NativeDialogueProgram): {
  lua: string; sourceMap: NativeDialogueSourceSpan[]; declarationSourceMap: DialogueDeclarationSourceSpan[];
} {
  if (!['fluent', 'visual'].includes(program.presentation)) throw new Error('UNSUPPORTED_NATIVE_PRESENTATION');
  const fluent = program.presentation === 'fluent';
  for (const node of program.nodes) {
    if (!node.disabled && !node.hook && [node.action, node.condition, node.wait, node.customEffect, node.display, node.runtimeRead, node.bindings]
      .some(value => value !== undefined)) {
      const error = new Error('DECLARED_ENTRY_WITHOUT_HOOK');
      Object.assign(error, { code: 'DECLARED_ENTRY_WITHOUT_HOOK', nodeId: node.varName, property: 'hook',
        ...(node.blockId === undefined ? {} : { blockId: node.blockId }) }); throw error;
    }
    if (node.blockIdAliases !== undefined && (!Array.isArray(node.blockIdAliases)
        || node.blockIdAliases.length > 10000 || node.blockIdAliases.some(id => typeof id !== 'string' || id === ''))) {
      throw new Error('INVALID_AUTHORING_BLOCK_ID');
    }
    for (const source of [node, ...node.choices]) if (source.blockId !== undefined && (typeof source.blockId !== 'string' || source.blockId === '')) {
      throw new Error('INVALID_AUTHORING_BLOCK_ID');
    }
  }
  for (const node of program.nodes) if (node.menuKind !== undefined && !isDialogueMenuPresentation(node.menuKind,
    node.varName === program.rootVar, Boolean(node.hook), node.choices.map(choice => choice.label))) {
    throw new Error('INVALID_MENU_PRESENTATION');
  }
  const unsupported = program.nodes.find(node => node._unsupportedNative && !node.disabled);
  if (unsupported) throw new Error(unsupported._unsupportedNative);
  if (program.nodes.some(node => node._delayedFollowup)) {
    throw new Error('UNQUALIFIED_DELAYED_FOLLOWUP: installed queue lifecycle is not qualified; draft metadata cannot be exported');
  }
  if (program.nodes.some(node => node._unqualifiedPolling)) {
    throw new Error('UNQUALIFIED_POLLING: draft waits require a qualified scheduler before native export');
  }
  const definitions = new Map<string, NativeDialogueHook>();
  const runtimeValues = program.runtimeVariables.size > 0;
  for (const definition of program.hooks) {
    const { funcName } = definition;
    if (definition.resultType !== 'integer') throw new Error('INVALID_NATIVE_HOOK_RESULT_TYPE');
    if (!['generated', 'opaque'].includes(definition.sourceKind)) throw new Error('INVALID_NATIVE_HOOK_SOURCE_KIND');
    validateHookDefinition(definition);
    if (program.moduleVariables?.has(funcName)) throw new Error('CONFLICTING_MODULE_NAME: ' + funcName);
    if (runtimeValues && definition.parameterNames?.includes('__npc_values')) throw new Error('RESERVED_RUNTIME_CONTEXT_PARAMETER');
    if (definition.unsupportedNative) throw new Error(definition.unsupportedNative);
    const previous = definitions.get(funcName);
    if (previous) assertCompatibleHookDefinitions(previous, definition);
    else definitions.set(funcName, definition);
  }
  const nodesWithHooks = program.nodes.filter(node => node.hook);
  const liveNodes = program.nodes.filter(node => node.liveTemplate !== undefined);
  const liveOwners = new Map(liveNodes.map(node => [node.varName, 0]));
  if (!program.validateLiveValues && program.nodes.some(node => node.liveDisplay !== undefined || node.liveTemplate !== undefined)) throw new Error('LIVE_VALUES_NOT_ENABLED');
  const attachments = new Map<NativeDialogueNode, { name: string; guard: string; binding: string; args: readonly string[] }>();
  const declaredEntries = new Map<NativeDialogueNode, EntrySemantics>();
  const rejectSemantics = (diagnostics: DialogueDiagnostic[]) => {
    const first = diagnostics[0];
    const owner = program.nodes.find(node => node.varName === first.nodeId);
    const owned = diagnostics.map(diagnostic => {
      const blockId = program.nodes.find(node => node.varName === diagnostic.nodeId)?.blockId;
      return blockId === undefined ? diagnostic : { ...diagnostic, blockId };
    });
    const error = new Error('INVALID_DECLARED_ENTRY_DEPENDENCIES: ' + JSON.stringify(owned));
    Object.assign(error, { code: first.code, nodeId: first.nodeId, property: first.property,
      ...(owner?.blockId === undefined ? {} : { blockId: owner.blockId }), diagnostics: owned });
    throw error;
  };
  for (const node of nodesWithHooks) {
    const definition = definitions.get(node.hook!);
    if (!definition) throw new Error(`UI hook attachment references missing definition ${node.hook}`);
    const args = node.hookArguments === undefined ? [] : node.hookArguments;
    validateHookArguments(definition, args);
    if (!node.disabled && [node.action ?? definition.action, node.condition ?? definition.condition, node.wait ?? definition.wait,
      node.customEffect ?? definition.customEffect, node.display ?? definition.display, node.runtimeRead ?? definition.runtimeRead,
      node.bindings ?? definition.bindings]
      .some(value => value !== undefined)) {
      const declaration = { action: node.action ?? definition.action, condition: node.condition ?? definition.condition,
        wait: node.wait ?? definition.wait,
        customEffect: node.customEffect ?? definition.customEffect, display: node.display ?? definition.display,
        runtimeRead: node.runtimeRead ?? definition.runtimeRead, bindings: node.bindings ?? definition.bindings };
      const entryDiagnostics = validateDialogueEntry({ ...declaration, id: node.varName, text: node.text,
        duration: node.ms, choices: node.choices.filter(choice => !choice.disabled).map(choice => ({ label: choice.label,
          target: typeof choice.targetVarName === 'string' ? choice.targetVarName : choice.targetVarName.varName })),
        reactions: node.reactions.map(reaction => ({ code: reaction.code,
          target: typeof reaction.target === 'string' ? reaction.target : reaction.target.varName })) }, program.persistence ?? null, 'guarded-native');
      if (entryDiagnostics.length) rejectSemantics(entryDiagnostics);
      const diagnostics: DialogueDiagnostic[] = [];
      const semantics = semanticsForHook({ ...definition, body: [...definition.body], parameterNames: definition.parameterNames?.slice(), params: [...args],
        action: node.action ?? definition.action, condition: node.condition ?? definition.condition,
        wait: node.wait ?? definition.wait,
        customEffect: node.customEffect ?? definition.customEffect, display: node.display ?? definition.display,
        runtimeRead: node.runtimeRead ?? definition.runtimeRead,
        bindings: (node.bindings ?? definition.bindings)?.slice() }, node.varName, diagnostics);
      if (diagnostics.length) {
        const error = new Error('INVALID_DECLARED_ENTRY_SEMANTICS');
        Object.assign(error, { code: 'INVALID_DECLARED_ENTRY_SEMANTICS', nodeId: node.varName,
          blockId: node.blockId, property: diagnostics[0].property, diagnostics });
        throw error;
      }
      if (semantics) declaredEntries.set(node, semantics);
    }
    // Explicit opaque source cannot acquire a generated display contract from
    // its authored function name or embedded marker-looking Lua text.
    const inspectDisplay = program.validateLiveValues && definition.sourceKind !== 'opaque';
    const spec = inspectDisplay && !definition.body[0].startsWith(LIVE_VALUE_MARKER)
      ? readDialogueDisplayHook(definition.body.join('\n'), definition.parameterNames ?? []) : null;
    const contract = spec ? { text: spec.text, ms: spec.duration } : inspectDisplay
      ? readLiveValueContract(node.hook!, definition.body.join('\n'), definition.parameterNames?.slice() ?? []) : undefined;
    if (contract || node.liveDisplay !== undefined) {
      const display = program.nodes.find(candidate => candidate.varName === node.liveDisplay);
      if (!contract || !display || display.liveTemplate !== contract.text || display.ms !== contract.ms
          || display.hook || display.disabled !== node.disabled || node.text !== (spec?.labels?.reading ?? 'Reading value...') || node.ms !== 0
          || args[0] !== '__npc_text_' + display.varName
          || node.reactions.length !== 1 || node.reactions[0].code !== 0 || node.reactions[0].target !== display.varName
          || node.choices.length || display.choices.length > 1
          || (display.choices.length === 1 && display.choices[0].label !== (spec?.labels?.continue ?? 'Continue'))) throw new Error('INVALID_LIVE_VALUE_GRAPH');
      liveOwners.set(display.varName, liveOwners.get(display.varName)! + 1);
    }
    attachments.set(node, { name: `hook_instance_${attachments.size + 1}`, guard: RESULT_GUARD_PREFIX + (attachments.size + 1),
      binding: `__npc_live_instance_${attachments.size + 1}`, args });
  }
  for (const count of liveOwners.values()) if (count !== 1) throw new Error('SHARED_OR_UNUSED_LIVE_MESSAGE');
  const targetId = (target: string | { readonly varName: string }, kind: string) => {
    const id = typeof target === 'string' ? target : target?.varName;
    if (typeof id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) throw new Error('Invalid UI ' + kind + ' target');
    return id;
  };
  const graph = validateDialogGraph(program.nodes.map(node => ({
    id: node.varName, text: node.text, duration: node.ms, disabled: node.disabled, marking: node.marking,
    hook: node.hook, hookDisabled: node.hook ? !!definitions.get(node.hook)!.disabled : false,
    reactions: node.reactions.map(reaction => ({ code: reaction.code, target: targetId(reaction.target, 'reaction') })),
    choices: node.choices.map(choice => ({ label: choice.label, disabled: choice.disabled, target: targetId(choice.targetVarName, 'choice') })),
  })), program.rootVar);
  // Native guards fail closed on unmapped builtin results. They do not change
  // IR's exhaustive routing requirement or declared custom outcome contracts.
  // Opaque attachments remain hooked graph nodes without inferred effects.
  const semanticNodes: DialogueSemanticNode[] = program.nodes.filter(node => !node.disabled).map(node => ({
    ...declaredEntries.get(node), id: node.varName, text: node.text, duration: node.ms, hooked: Boolean(node.hook),
    reactions: node.reactions.map(reaction => ({ code: reaction.code, target: targetId(reaction.target, 'reaction') })),
    choices: node.choices.filter(choice => !choice.disabled).map(choice => ({ label: choice.label, target: targetId(choice.targetVarName, 'choice') })),
  }));
  const semanticDiagnostics = validateDialogueDependencies(semanticNodes, program.runtimeVariables,
    program.moduleVariables ?? new Set<string>()).diagnostics;
  const campaignActions = semanticNodes.flatMap(node => node.action?.kind === 'campaign-transition' ? [{ nodeId: node.id, action: node.action }] : []);
  if (program.campaigns !== undefined) {
    const decoded = decodeDialogueCampaignBundle(program.campaigns);
    for (const issue of decoded.diagnostics) semanticDiagnostics.push({ severity: 'error', code: issue.code, nodeId: null, property: 'campaigns' + (issue.property ? '.' + issue.property : '') });
    if (decoded.bundle) {
      for (const issue of validateDialogueCampaignContext(decoded.bundle, program.persistence ?? null, campaignActions)) semanticDiagnostics.push({ ...issue, severity: 'error' });
      if (!program.prefix.includes(emitCampaignRuntime(decoded.bundle))) semanticDiagnostics.push({ severity: 'error', code: 'CAMPAIGN_RUNTIME_REQUIRED', nodeId: null, property: 'campaigns' });
    }
  } else for (const { nodeId } of campaignActions) semanticDiagnostics.push({ severity: 'error', code: 'CAMPAIGN_DECLARATION_REQUIRED', nodeId, property: 'action.questId' });
  if (semanticDiagnostics.length) rejectSemantics(semanticDiagnostics);
  const waitNodes = nodesWithHooks.filter(node => declaredEntries.get(node)?.wait !== undefined);
  // Two parameters plus dSys/factory/TextEntry/HookLua; comments allocate no locals.
  const activeNodes = program.nodes.filter(node => !node.disabled).length;
  const activeHooks = nodesWithHooks.filter(node => !node.disabled).length;
  const activeMessages = liveNodes.filter(node => !node.disabled).length;
  const scaled = nativeConstructionIsScaled(activeNodes, activeHooks, activeMessages, runtimeValues, program.campaigns !== undefined);
  validateCreateLocalCount(scaled ? 9 : (fluent ? 4 : 6) + activeNodes + activeHooks + activeMessages + Number(runtimeValues) + Number(program.campaigns !== undefined));
  const nodeReference = (name: string) => nativeConstructionReference('nodes', name, scaled);
  const hookReference = (name: string) => nativeConstructionReference('hooks', name, scaled);
  const messageReference = (name: string) => nativeConstructionReference('messages', name, scaled);
  const messageArguments = new Set(liveNodes.map(node => '__npc_text_' + node.varName));
  const lines: string[] = [];
  const sourceMap: NativeDialogueSourceSpan[] = [];
  const declarationSourceMap: DialogueDeclarationSourceSpan[] = [];
  const hookOwners = new Map<string, NativeDialogueNode[]>();
  for (const node of nodesWithHooks) {
    const owners = hookOwners.get(node.hook!) ?? [];
    owners.push(node); hookOwners.set(node.hook!, owners);
  }
  let nextLine = 1;
  const append = (...chunks: string[]) => {
    for (const chunk of chunks) {
      lines.push(chunk);
      nextLine += chunk.split('\n').length;
    }
  };
  let constructing = false, helperOpen = false, helperStatements = 0;
  const prepareConstruction = () => {
    if (!constructing || !scaled) return;
    if (helperOpen && helperStatements === NATIVE_CONSTRUCTION_HELPER_STATEMENTS) {
      append('  end)()'); helperOpen = false;
    }
    if (!helperOpen) {
      append('  ;(function()'); helperOpen = true; helperStatements = 0;
    }
  };
  const construct = (...chunks: string[]) => {
    for (const chunk of chunks) {
      if (chunk.trim() && !chunk.trim().startsWith('--')) { prepareConstruction(); helperStatements++; }
      append(chunk);
    }
  };
  const nodeLine = (node: NativeDialogueNode, properties: readonly string[], line: string, disabled = !!node.disabled, blockId = node.blockId) => {
    if (line.trim() && !line.trim().startsWith('--')) prepareConstruction();
    const parts = line.split('\n');
    const owners = blockId === node.blockId ? [...new Set([blockId, ...(node.blockIdAliases ?? [])])] : [blockId];
    for (const property of properties) for (const owner of owners) sourceMap.push({ nodeId: node.varName, property,
      ...(owner === undefined ? {} : { blockId: owner }),
      start: { line: nextLine, column: 1 },
      end: { line: nextLine + parts.length - 1, column: parts.at(-1)!.length + 1 }, disabled });
    construct(line);
  };
  // One definition may own different literal bindings at several entries. Map
  // each body chunk to every owner without parsing comments/source afterwards.
  const hookBodySpans = (fn: string, body: readonly string[], start: number, disabled: boolean) => {
    let line = start;
    for (const [index, chunk] of body.entries()) {
      const parts = ('  ' + chunk).split('\n');
      for (const owner of hookOwners.get(fn) ?? []) {
        const properties = ['hook.body.' + index];
        if (waitNodes.includes(owner)) {
          if (index === 2) properties.push('wait.condition');
          if (index === 3) properties.push('wait.intervalMs', 'wait.timeoutMs');
        }
        for (const property of properties) sourceMap.push({ nodeId: owner.varName, property,
          ...(owner.blockId === undefined ? {} : { blockId: owner.blockId }),
          start: { line, column: 1 }, end: { line: line + parts.length - 1, column: parts.at(-1)!.length + 1 }, disabled });
      }
      line += parts.length;
    }
  };
  const prefixLines = [nextLine];
  for (const chunk of program.prefix) prefixLines.push(prefixLines.at(-1)! + chunk.split('\n').length);
  for (const fragment of program.declarationFragments ?? []) {
    if (!Number.isSafeInteger(fragment.startChunk) || !Number.isSafeInteger(fragment.endChunk)
        || fragment.startChunk < 0 || fragment.startChunk >= fragment.endChunk || fragment.endChunk > program.prefix.length
        || typeof fragment.property !== 'string' || fragment.property === ''
        || fragment.blockId !== undefined && (typeof fragment.blockId !== 'string' || fragment.blockId === '')) {
      throw new Error('INVALID_DECLARATION_SOURCE_FRAGMENT');
    }
    declarationSourceMap.push({ nodeId: null, property: fragment.property,
      ...(fragment.blockId === undefined ? {} : { blockId: fragment.blockId }),
      start: { line: prefixLines[fragment.startChunk], column: 1 },
      end: { line: prefixLines[fragment.endChunk] - 1, column: program.prefix[fragment.endChunk - 1].split('\n').at(-1)!.length + 1 },
      disabled: false });
  }
  append(...program.prefix);
  if (scaled) append(emitNativeScaleRuntime(), '');
  if (waitNodes.length) append(emitBoundedWaitRuntime(), emitNativeWaitEntryRuntime(), '');

  // Hook functions
  if (runtimeValues) append(RUNTIME_VALUE_HELPER, '');
  if (definitions.size > 0) {
    append('-- Hook functions');
    for (const [fn, hook] of definitions) {
      const { body, disabled, comment } = hook;
      const parameterNames = hook.parameterNames === undefined ? ['...'] : hook.parameterNames;
      const parameters = ['dialogObject', ...(runtimeValues ? ['__npc_values'] : []), ...parameterNames].join(', ');

      if (comment) {
        // Emit block comment above the hook function
        for (const cline of comment.split('\n')) {
          append(`-- ${cline}`);
        }
      }

      if (disabled) {
        // A literal closing delimiter in custom source must not enable the hook.
        const source = [`function ${fn}(${parameters})`, ...body.map(line => `  ${line}`), 'end'].join('\n');
        hookBodySpans(fn, body, nextLine + 2, true);
        append(luaLongComment(source).replace(/\[\n/, '[ DISABLED\n'));
      } else {
        append(`function ${fn}(${parameters})`);
        if (fluent && hook.opaque) append('  ' + CUSTOM_HOOK_MARKER);
        hookBodySpans(fn, body, nextLine, false);
        for (const l of body) append(`  ${l}`);
        append('end');
      }
      append('');
    }
  }

  for (const node of nodesWithHooks) {
    if (!node.disabled) append(...emitResultGuard(attachments.get(node)!.guard, node.hook!, [
      ...node.reactions.map(reaction => reaction.code), ...(waitNodes.includes(node) ? [-1] : []),
    ]));
  }

  // create()
  append('function create(dialogObject, bindings)');
  append('');
  if (runtimeValues) append('  ' + RUNTIME_VALUE_CONTEXT);
  if (program.campaigns) append('  local ' + DIALOGUE_CAMPAIGN_SESSION + ' = _campaignAttach(dialogObject, ' + luaStringLiteral(program.campaigns.npcDefinitionId) + ')');
  if (fluent) append('  -- Bind Java dialog classes');
  append('  local dSys = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogSystem", dialogObject)');
  append('  local factory = dSys:getFactory(bindings)');
  if (scaled) {
    append('  factory = __npcScaleFactory(dSys, factory, dialogObject, bindings)');
    append('  local __npc_graph = {nodes = {}, hooks = {}, messages = {}}');
  }
  if (!fluent) {
    append('  local TextEntry = "org.schema.game.common.data.player.dialog.TextEntry"');
    append('  local HookLua   = "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua"');
  }
  append('');
  constructing = true;

  const isHookDisabled = (fn: string) => !!definitions.get(fn)!.disabled;
  const disabledLine = (line: string) => `  -- [DISABLED] ${line.trim()}`;

  // The native TextEntry and read hook share one message array per create call.
  for (const node of liveNodes) {
    const owner = program.nodes.find(candidate => candidate.liveDisplay === node.varName)!;
    const line = `${scaled ? '' : 'local '}${messageReference('__npc_text_' + node.varName)} = ${textExpr(owner.text)}`;
    construct(node.disabled ? disabledLine(line) : `  ${line}`);
  }

  // Hook instances — keep disabled ones as commented Lua, not silently removed
  if (nodesWithHooks.length > 0) {
    append('  -- Hook instances');
    for (const node of nodesWithHooks) {
      const attachment = attachments.get(node)!;
      const target = node.disabled ? node.hook : attachment.guard;
      const live = node.liveDisplay !== undefined;
      const campaignBound = declaredEntries.get(node)?.action?.kind === 'campaign-transition';
      const contextual = runtimeValues;
      const bindingName = contextual ? `__npc_context_instance_${attachment.name.slice('hook_instance_'.length)}` : attachment.binding;
      if (contextual) {
        const slot = `__npc_values.bound_${attachment.name.slice('hook_instance_'.length)}`;
        const capturedArgs: string[] = [];
        const args = attachment.args.map(raw => {
          const arg = messageArguments.has(raw) ? messageReference(raw) : raw;
          if (program.runtimeVariables.has(arg)) return runtimeValueExpression(arg);
          capturedArgs.push(arg);
          return `${slot}[${capturedArgs.length}]`;
        });
        if (capturedArgs.length) {
          // Ordinary native arguments are evaluated once at create(), including
          // operation UUIDs. Only explicit SQL-value references are late-bound.
          const capture = `${slot} = {${capturedArgs.join(', ')}}`;
          construct(node.disabled ? disabledLine(capture) : `  ${capture}`);
        }
        const binding = `bindings:put("${bindingName}", function(_contextDialog) return ${target}(_contextDialog, __npc_values${args.length ? ', ' + args.join(', ') : ''}) end)`;
        construct(node.disabled ? disabledLine(binding) : `  ${binding}`);
      } else if (live || campaignBound) {
        // Native hook arguments accept scalars only. The bound Lua closure owns
        // the message reference; constructing another dialog cannot replace it.
        const args = attachment.args.map(arg => messageArguments.has(arg) ? messageReference(arg) : arg);
        const binding = `bindings:put("${attachment.binding}", function(_liveDialog) return ${target}(_liveDialog, ${args.join(', ')}) end)`;
        construct(node.disabled ? disabledLine(binding) : `  ${binding}`);
      }
      const captured = live || contextual || campaignBound;
      const line = `${scaled ? '' : 'local '}${hookReference(attachment.name)} = luajava.newInstance(${fluent ? '"' + JAVA_CLASSES.DialogTextEntryHookLua + '"' : 'HookLua'}, "${captured ? bindingName : target}", {${captured ? '' : attachment.args.join(', ')}})`;
      if (node.disabled || isHookDisabled(node.hook!)) construct(disabledLine(line));
      else construct(`  ${line}`);
    }
    append('');
  }

  // Node declarations
  append('  -- Dialog nodes');
  for (const node of program.nodes) {
    if (node.menuKind) append('  -- NPCC_MENU_V1 ' + node.menuKind);
    if (node.objectiveQuestId !== undefined) append('  -- NPCC_OBJECTIVE_V1 ' + JSON.stringify(node.objectiveQuestId));
    if (node.comment) {
      // One JSON marker preserves exact multiline text without section ambiguity.
      append('  -- NPCC_COMMENT_V1 ' + JSON.stringify(node.comment));
    }
    const message = node.liveTemplate === undefined ? textExpr(node.text) : messageReference('__npc_text_' + node.varName);
    const line = `${scaled ? '' : 'local '}${nodeReference(node.varName)} = luajava.newInstance(${fluent ? '"' + JAVA_CLASSES.TextEntry + '"' : 'TextEntry'}, ${message}, ${node.ms})`;
    if (node.disabled) {
      // Disabled node: preserve exact generated Lua as a comment
      nodeLine(node, ['text', 'duration'], disabledLine(line));
    } else {
      nodeLine(node, ['text', 'duration'], `  ${line}`);
    }
    if (node.marking) {
      const marking = `${nodeReference(node.varName)}:setEntryMarking(${luaStringLiteral(node.marking)})`;
      nodeLine(node, ['marking'], node.disabled ? disabledLine(marking) : `  ${marking}`);
    }
  }
  append('');

  // Root
  const rootLine = `factory:setRootEntry(${nodeReference(program.rootVar)})`;
  if (fluent) append('  -- Root entry');
  nodeLine(program.nodes.find(node => node.varName === program.rootVar)!, ['root'], `  ${rootLine}`);
  append('');

  // Hooks — disabled node/hook wiring is preserved as commented Lua
  if (nodesWithHooks.length > 0) {
    append('  -- Attach hooks');
    for (const n of nodesWithHooks) {
      const line = `${nodeReference(n.varName)}:setHook(${hookReference(attachments.get(n)!.name)})`;
      if (n.disabled || isHookDisabled(n.hook!)) nodeLine(n, ['hook'], disabledLine(line));
      else nodeLine(n, ['hook'], `  ${line}`);
    }
    append('');
  }

  // Reactions — disabled source/target wiring is preserved as commented Lua
  const nodesWithReactions = program.nodes.filter(n => n.reactions.length > 0);
  if (nodesWithReactions.length > 0) {
    append('  -- Hook reactions');
    for (const n of nodesWithReactions) {
      for (const [index, r] of graph.get(n.varName)!.reactions.entries()) {
        const line = `${nodeReference(n.varName)}:addReaction(${hookReference(attachments.get(n)!.name)}, ${r.code}, ${nodeReference(r.target)})`;
        if (n.disabled) nodeLine(n, [`reactions.${index}.code`, `reactions.${index}.target`], disabledLine(line));
        else nodeLine(n, [`reactions.${index}.code`, `reactions.${index}.target`], `  ${line}`);
      }
    }
    append('');
  }

  // Pending is a native construction edge, never an authored terminal outcome.
  for (const node of waitNodes) nodeLine(node, ['wait.pending'],
    `  ${nodeReference(node.varName)}:addReaction(${hookReference(attachments.get(node)!.name)}, -1, ${nodeReference(node.varName)})`);

  // Choices — choices leading to disabled nodes, or disabled themselves, are preserved as commented Lua
  const nodesWithChoices = program.nodes.filter(n => n.choices.length > 0);
  if (nodesWithChoices.length > 0) {
    append('  -- Player choices');
    for (const n of nodesWithChoices) {
      for (const [index, c] of graph.get(n.varName)!.choices.entries()) {
        const targetNode = graph.get(c.target)!;
        const line = `${nodeReference(n.varName)}:add(${nodeReference(c.target)}, ${textExpr(c.label)})`;
        const disabled = !!(n.disabled || c.disabled || targetNode.disabled);
        nodeLine(n, [`choices.${index}.label`, `choices.${index}.target`], disabled ? disabledLine(line) : `  ${line}`, disabled,
          n.choices[index].blockId ?? n.blockId);
      }
    }
    append('');
  }

  if (helperOpen) append('  end)()');
  constructing = false;
  append('  dSys:add(factory)');
  for (const node of waitNodes) nodeLine(node, ['wait.profile', 'wait.cancellation'],
    `  _npcWaitBindEntry(${nodeReference(node.varName)}, bindings, ${hookReference(attachments.get(node)!.name)})`);
  append('  return dSys');
  append('');
  append('end');

  return { lua: lines.join('\n'), sourceMap, declarationSourceMap };
}
