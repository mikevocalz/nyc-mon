import { access, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

// Resolve from the actual workspace that declares the renderer.
const webRequire = createRequire(join(root, 'apps/web/package.json'));

let rendererRoot;
try {
  rendererRoot = dirname(webRequire.resolve('@reactvision/viro-web-renderer/package.json'));
} catch {
  process.exit(0);
}

/**
 * Turbopack resolves new URL(directory, import.meta.url) at build time.
 * Viro 1.4 now assigns the directory to a local variable. Point just those
 * two defaults at the public copies, preserving explicit application URLs.
 * Rename a new file to avoid mutating the Bun cache through a hard link.
 */
for (const [file, folder] of [['loader.js', 'wasm'], ['slamLoader.js', 'slam']]) {
  const path = join(rendererRoot, 'dist', file);
  const source = await readFile(path, 'utf8');
  const absolute = JSON.stringify('/viro/' + folder + '/');
  const directory = JSON.stringify('../' + folder + '/');
  const next = source
    .replace('new URL(' + directory + ', import.meta.url).href', absolute)
    .replace('const dir = ' + directory + ';\n    const href = new URL(dir, import.meta.url).href;', 'const href = ' + absolute + ';');
  if (!next.includes(absolute)) throw new Error('Unrecognized Viro asset loader: ' + path);
  if (next !== source) {
    const temporary = path + '.nycmon-' + process.pid;
    await writeFile(temporary, next);
    await rename(temporary, path);
  }
}

/**
 * Keep the fork's JS glue, WASM and data together, as its native bridge
 * expects the reticle switch and gesture exports from this build.
 */
const VENDORED_RENDERER_FILES = [
  'viro-web.js',
  'viro-web.wasm',
  'viro-web.data',
  'THIRD-PARTY-LICENSES.md',
];

let vendoredRendererDir = null;
try {
  const viroRoot = dirname(webRequire.resolve('@reactvision/react-viro/package.json'));
  const candidate = join(viroRoot, 'web/renderer');
  await access(join(candidate, 'viro-web.wasm'));
  vendoredRendererDir = candidate;
} catch {
  // Public npm Viro has no vendored renderer; keep the npm WASM.
}

const targets = [
  join(root, 'apps/web/public/viro'),
  join(root, 'apps/mobile/public/viro'),
  // The ops console's Models page previews Mon GLBs with the Viro web renderer.
  join(root, 'apps/admin-vite/public/viro'),
];

for (const target of targets) {
  await mkdir(target, { recursive: true });
  for (const folder of ['wasm', 'slam']) {
    const source = join(rendererRoot, folder);
    try {
      await access(source);
      await cp(source, join(target, folder), { recursive: true, force: true });
    } catch {
      // A renderer release may omit an optional sidecar family.
    }
  }
  if (vendoredRendererDir) {
    for (const file of VENDORED_RENDERER_FILES) {
      try {
        await cp(join(vendoredRendererDir, file), join(target, 'wasm', file), {
          force: true,
        });
      } catch {
        // THIRD-PARTY-LICENSES.md is optional; the three binaries are checked
        // together below.
      }
    }
  }
}

if (vendoredRendererDir) {
  const wasm = await readFile(join(root, 'apps/web/public/viro/wasm/viro-web.wasm'));
  if (!wasm.includes('viroSetReticleVisible')) {
    console.error('[viro] vendored renderer copy did not land in apps/web/public/viro/wasm');
    process.exit(1);
  }
}
