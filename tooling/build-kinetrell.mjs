// Bun fetches Git sources without building them. tsdown skips declarations
// under node_modules, so use a temporary directory beside it.
import { cpSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const source = resolve('node_modules/kinetrell');
const cwd = mkdtempSync(resolve('.kinetrell-'));
try {
  for (const name of ['src', 'package.json', 'tsdown.config.ts', 'tsconfig.json']) {
    cpSync(resolve(source, name), resolve(cwd, name), { recursive: true });
  }
  execFileSync('bun', ['run', 'build'], { cwd, stdio: 'inherit' });
  for (const ext of ['mjs', 'd.mts']) statSync(resolve(cwd, 'dist/index.' + ext));
  rmSync(resolve(source, 'dist'), { recursive: true, force: true });
  cpSync(resolve(cwd, 'dist'), resolve(source, 'dist'), { recursive: true });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
