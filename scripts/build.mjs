import * as esbuild from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

const mainOptions = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'dist/main.js',
  target: 'es2019',
  logLevel: 'info'
};

// Figma plugin UIs must be a single self-contained HTML file, so the UI
// bundle (JS + CSS) is composed into dist/ui.html rather than emitted as
// separate assets.
const uiOptions = {
  entryPoints: ['src/ui/index.tsx'],
  bundle: true,
  write: false,
  outdir: 'dist',
  target: 'es2019',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
  plugins: [
    {
      name: 'compose-ui-html',
      setup(build) {
        build.onEnd(async (result) => {
          if (result.errors.length > 0) return;
          let js = '';
          let css = '';
          for (const file of result.outputFiles ?? []) {
            if (file.path.endsWith('.css')) css += file.text;
            else js += file.text;
          }
          const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Sentinel</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>`;
          await mkdir('dist', { recursive: true });
          await writeFile('dist/ui.html', html);
        });
      }
    }
  ]
};

if (watch) {
  const [mainCtx, uiCtx] = await Promise.all([esbuild.context(mainOptions), esbuild.context(uiOptions)]);
  await Promise.all([mainCtx.watch(), uiCtx.watch()]);
} else {
  await Promise.all([esbuild.build(mainOptions), esbuild.build(uiOptions)]);
}
