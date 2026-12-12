/** Deterministic browser build from the locked, public npm dependencies. */
import { join } from 'node:path';

export const BLOCKLY_MEDIA = Object.freeze([
  '1x1.gif', 'click.mp3', 'click.ogg', 'click.wav', 'delete.mp3', 'delete.ogg', 'delete.wav',
  'disconnect.mp3', 'disconnect.ogg', 'disconnect.wav', 'dropdown-arrow.svg',
  'handclosed.cur', 'handdelete.cur', 'handopen.cur', 'pilcrow.png',
  'quote0.png', 'quote1.png', 'sprites.png', 'sprites.svg',
]);

/** Prevent dependency or application strings from closing their HTML script. */
export function inlineScript(source) {
  return '<script>\n' + source.replace(/<\/script/gi, match => match.replace('/', '\\/')) + '\n</script>';
}

/** Dependencies are read before writing; missing or wrong versions fail closed. */
export async function buildOfflineUi({ build, readFile, writeFile, mkdir, directory }) {
  const dependency = join(directory, '../node_modules/blockly');
  const metadata = JSON.parse(readFile(join(dependency, 'package.json'), 'utf8'));
  if (metadata.version !== '10.4.3' || metadata.license !== 'Apache-2.0') {
    throw new Error('UNQUALIFIED_BLOCKLY_BUILD');
  }
  const blockly = readFile(join(dependency, 'blockly.min.js'), 'utf8');
  const assets = BLOCKLY_MEDIA.map(name => [name, readFile(join(dependency, 'media', name))]);
  const css = readFile(join(directory, 'style.css'), 'utf8');
  let shell = readFile(join(directory, 'shell.html'), 'utf8');
  for (const name of ['npccreator.svg', 'favicon.svg']) {
    const svg = readFile(join(directory, name));
    shell = shell.replaceAll('"' + name + '"', '"data:image/svg+xml;base64,' + svg.toString('base64') + '"');
  }
  for (const marker of ['<!-- BLOCKLY -->', '<!-- BUNDLE -->']) {
    if (shell.split(marker).length !== 2) throw new Error('INVALID_BROWSER_BUILD_MARKER: ' + marker);
  }
  const options = { bundle: true, format: 'iife', platform: 'browser', minify: true,
    supported: { 'template-literal': false }, write: false };
  const worker = await build({ ...options, entryPoints: [join(directory, 'src/projectPreviewWorker.js')] });
  const capture = await build({ ...options, entryPoints: [join(directory, 'src/projectCaptureWorker.js')] });
  const storage = await build({ ...options, entryPoints: [join(directory, 'src/projectStoreWorker.js')] });
  const application = await build({ ...options, entryPoints: [join(directory, 'src/main.js')],
    define: { 'window.Blockly': 'window.Blockly',
      'globalThis.__NPCC_PREVIEW_WORKER__': JSON.stringify(worker.outputFiles[0].text),
      'globalThis.__NPCC_CAPTURE_WORKER__': JSON.stringify(capture.outputFiles[0].text),
      'globalThis.__NPCC_STORE_WORKER__': JSON.stringify(storage.outputFiles[0].text) } });
  if (shell.includes('<style>')) {
    shell = shell.replace(/<style>[\s\S]*?<\/style>/, () => '<style>\n' + css + '\n</style>');
  } else {
    shell = shell.replace('</head>', () => '<style>\n' + css + '\n</style>\n</head>');
  }
  shell = shell.replace('<!-- BLOCKLY -->', () => inlineScript(blockly))
    .replace('<!-- BUNDLE -->', () => inlineScript(application.outputFiles[0].text));
  const mediaDirectory = join(directory, 'assets/blockly');
  mkdir(mediaDirectory, { recursive: true });
  for (const [name, bytes] of assets) writeFile(join(mediaDirectory, name), bytes);
  const output = join(directory, 'index.html');
  writeFile(output, shell, 'utf8');
  return output;
}
