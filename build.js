import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isWatch = process.argv.includes('--watch');

const inlineVendorBundlePlugin = {
  name: 'inline-vendor-bundle',
  setup(build) {
    build.onResolve({ filter: /vendor-bundle\.js$/ }, args => ({
      path: path.resolve(args.resolveDir, args.path),
      namespace: 'vendor-bundle-ns'
    }));

    build.onLoad({ filter: /.*/, namespace: 'vendor-bundle-ns' }, () => ({
      resolveDir: path.join(__dirname, 'src/handlers'),
      loader: 'js',
      contents: `
        import allMinCss from '../vendor/fontawesome/css/all.min.css';
        import faSolidWoff2 from '../vendor/fontawesome/webfonts/fa-solid-900.woff2';
        import faRegularWoff2 from '../vendor/fontawesome/webfonts/fa-regular-400.woff2';
        import faBrandsWoff2 from '../vendor/fontawesome/webfonts/fa-brands-400.woff2';
        import faV4CompatWoff2 from '../vendor/fontawesome/webfonts/fa-v4compatibility.woff2';
        import markedMinJs from '../vendor/marked/marked.min.js';

        export default new Map([
          ['/src/vendor/fontawesome/css/all.min.css', { body: allMinCss, contentType: 'text/css; charset=utf-8' }],
          ['/src/vendor/fontawesome/webfonts/fa-solid-900.woff2', { body: faSolidWoff2, contentType: 'font/woff2' }],
          ['/src/vendor/fontawesome/webfonts/fa-regular-400.woff2', { body: faRegularWoff2, contentType: 'font/woff2' }],
          ['/src/vendor/fontawesome/webfonts/fa-brands-400.woff2', { body: faBrandsWoff2, contentType: 'font/woff2' }],
          ['/src/vendor/fontawesome/webfonts/fa-v4compatibility.woff2', { body: faV4CompatWoff2, contentType: 'font/woff2' }],
          ['/src/vendor/marked/marked.min.js', { body: markedMinJs, contentType: 'application/javascript; charset=utf-8' }]
        ]);
      `
    }));

    build.onResolve({ filter: /marked\.min\.js$/ }, args => ({
      path: path.resolve(args.resolveDir, args.path),
      namespace: 'raw-text'
    }));

    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, async args => ({
      contents: await fs.promises.readFile(args.path, 'utf8'),
      loader: 'text'
    }));
  }
};

const buildOptions = {
  entryPoints: ['./src/index.js'],
  bundle: true,
  minify: false,
  outfile: './dist/_worker.js',
  format: 'esm',
  target: 'esnext',
  plugins: [inlineVendorBundlePlugin],
  loader: {
    '.css': 'text',
    '.woff2': 'binary'
  },
  external: [
    'cloudflare:sockets',
    'node:buffer',
    'node:crypto',
    'node:process',
    'node:stream',
    'node:util'
  ],
  logLevel: 'info'
};

if (isWatch) {
  esbuild.context(buildOptions).then(ctx => {
    ctx.watch();
    console.log('Watching for changes...');
  });
} else {
  esbuild.build(buildOptions).catch(() => process.exit(1));
}
