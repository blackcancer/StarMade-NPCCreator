/** Bundled browser Blockly, with no Java source, DOM emulation or authored-code execution. */
import Blockly from 'blockly/core-browser.js';
import { registerAllBlocks } from './blocks/index.js';
import { installProjectCaptureWorker } from './projectCaptureCompile.js';
import { bindBundledWorkspaceLoading } from './workspaceImport.js';
bindBundledWorkspaceLoading(Blockly);
registerAllBlocks(Blockly);
installProjectCaptureWorker(globalThis, Blockly);
