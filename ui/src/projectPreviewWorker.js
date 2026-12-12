/** Bundled separately and embedded locally; never fetch a runtime compiler. */
import { installProjectPreviewWorker } from './projectPreviewCompile.js';
installProjectPreviewWorker(globalThis);
