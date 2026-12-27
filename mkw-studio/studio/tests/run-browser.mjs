import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { selectBrowserShard } from './browser-shard.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.otf': 'font/otf', '.icc': 'application/octet-stream' };
const tests = process.argv.slice(2);
if (!tests.length) tests.push('workspace-compatibility', 'material-touch', 'svg-image-import', 'static-image-import', 'backup-retirement', 'row-object-ownership', 'signature-tool', 'daten-trennen-flow', 'wiki-navigation-shortcuts', 'bezier-game', 'export-preview-space', 'export-split', 'quick-export', 'wiki-training', 'wiki-illustrations', 'optical-edges', 'jxl-export', 'fd-card-texts', 'campaign-hidden-texts', 'backup-safe-copy', 'text-frame-controls', 'template-text', 'template-placeholders', 'shape-preview', 'mkw-zip-ui', 'mkw-zip-linked', 'project-file-drop', 'campaign-family-migration', 'campaign-conversion-guard', 'footer-messages', 'row-performance', 'optical-alignment', 'export-colour', 'legacy-photo-transform', 'backup-migration', 'review-comments', 'review-comments-fd', 'angle-fill', 'continuous-row', 'paragraph-size-flow', 'campaign-cards', 'text-workflow', 'text-soft-breaks', 'family-text-colour', 'campaign-preview', 'campaign-migration', 'row-folders', 'row-workflow', 'page-dialog-material', 'numeric-expression-ui', 'row-export', 'row-psd', 'row-format', 'row-context', 'artboard-parity', 'idml-package', 'studio-idml', 'studio-idml-angle', 'studio-idml-expanded', 'idml-grain-psd', 'idml-smart-photo', 'idml-whole-row', 'idml-object-rebuild', 'idml-isolation', 'text-leading-validation', 'indesign-source-fixtures', 'text-panel-ux', 'text-selection-panel', 'designer-copy-safety', 'artboard-rename', 'page-transfer', 'persona-text-recovery', 'designer-stability', 'persona-workflow', 'webp-redesign', 'ui-spacing', 'ui-improvements', 'inspector-width', 'pages-panel', 'unified-text-tools', 'spread-layout', 'spread-layout-files', 'inspector-split', 'designer-artboards', 'designer-artboard-files', 'template-guidance', 'approved-templates', 'text-editing', 'workspace-entry', 'export-panel', 'psd-post-editability', 'psd-editability', 'project-setup', 'project-dialogs', 'settings-redesign', 'comprehensive-check', 'five-person-check', 'seven-perspectives', 'audit-interactions', 'modifier-scroll', 'colour-combinations', 'material-fields', 'floating-labels', 'gradient-kinds', 'zoom-ui', 'subject-import', 'material-motion', 'material-consistency', 'layer-renaming', 'layer-multiselect', 'material-paint-wiki', 'material-bars', 'material-setup', 'material-cards', 'material-inspectors', 'material-start', 'material-workflow', 'material-controls', 'material-ui', 'paint-sampler', 'paint-tab-navigation', 'row-palette', 'dialog-layout', 'designer-layout', 'path-continuation', 'templates', 'template-library', 'carousel-limits', 'inline-fidelity', 'text-hyphenation', 'post-text-size-scope', 'text-justification', 'sponsor-auto', 'sponsor-strips', 'post-text-stack', 'advanced-typography', 'post-safezones', 'angle-axis', 'post-angle', 'native-incremental-save', 'setup-file', 'large-project-frames', 'sponsors-help', 'project-retention', 'carousel-photo-effects', 'folder-effects', 'carousel-refinements', 'interactive-performance', 'project-storage', 'project-reload', 'project-migration', 'render-export', 'carousel-export-images', 'project-open', 'asset-cache', 'advanced-tools', 'paint-paths', 'paint-rendering', 'paint-position', 'path-bounds', 'appearance-carousel-psd', 'carousel-frames-text', 'carousel-text-alignment', 'carousel-alignment', 'carousel-pdf', 'workspace-ui', 'user-fonts', 'editor-forms', 'post-workspace', 'fd-template', 'fd-image-check', 'fd-draft', 'setup-standard');
const selected = selectBrowserShard(tests, process.env.MKW_TEST_SHARD, process.env.MKW_TEST_SHARD_COUNT);
if (process.env.MKW_TEST_SHARD) {
  console.log(`Browser shard ${process.env.MKW_TEST_SHARD}/${process.env.MKW_TEST_SHARD_COUNT}: ${selected.length}/${tests.length} suites`);
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root)) throw Error('Outside root');
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(await readFile(file));
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const studioURL = process.env.STUDIO_URL || `http://127.0.0.1:${server.address().port}/`;
let failed = 0;
try {
  for (const test of selected) {
    console.log(`\nBrowser: ${test}`);
    let output = '';
    const code = await new Promise(resolve => {
      const child = spawn(process.execPath, [`tests/${test.replace(/\.cjs$/, '')}.cjs`], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, STUDIO_URL: studioURL } });
      const record = (stream, chunk) => {
        stream.write(chunk);
        output = (output + chunk.toString()).slice(-12000);
      };
      child.stdout.on('data', chunk => record(process.stdout, chunk));
      child.stderr.on('data', chunk => record(process.stderr, chunk));
      const timeout = setTimeout(() => {
        output += '\nBrowser test timed out';
        console.error('Browser test timed out');
        child.kill('SIGTERM');
      }, 180000);
      child.on('exit', code => { clearTimeout(timeout); resolve(code ?? 1); });
      child.on('error', error => { clearTimeout(timeout); output += '\n' + error.message; console.error(error); resolve(1); });
    });
    if (code) {
      failed++;
      // Surface the actual failure in the run summary, including for readers who
      // cannot open GitHub's authenticated raw logs. Never reduce test assertions.
      if (process.env.GITHUB_ACTIONS === 'true') {
        const message = output.replace(/\u001b\[[0-9;]*m/g, '').trim().slice(-4000).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
        console.error(`::error title=Browser test ${test}::${message}`);
      }
    }
  }
} finally {
  server.close();
}
if (failed) process.exitCode = 1;
console.log(`\n${selected.length - failed}/${selected.length} browser suites passed.`);
