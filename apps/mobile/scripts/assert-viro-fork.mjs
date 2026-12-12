import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

let packageJsonPath;
try {
  packageJsonPath = require.resolve('@reactvision/react-viro/package.json');
} catch {
  console.error('[Viro] @reactvision/react-viro is not installed.');
  process.exit(1);
}

const root = dirname(packageJsonPath);
const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
const platformSource = join(root, 'components/Utilities/ViroPlatform.ts');
const openXRSource = join(root, 'components/Utilities/VRModuleOpenXR.ts');
const metaTargetingSource = join(root, 'plugins/metaTargeting.ts');

const platformBody = existsSync(platformSource)
  ? readFileSync(platformSource, 'utf8')
  : '';
const openXRBody = existsSync(openXRSource)
  ? readFileSync(openXRSource, 'utf8')
  : '';

const hasPico = platformBody.includes('isPico');
const hasMetaHorizonRuntime = platformBody.includes('isMetaHorizonXR');
const hasRivePanel = existsSync(join(root, 'components/ViroRivePanel.tsx'));
const hasSpatialLayout = existsSync(
  join(root, 'components/Spatial/ViroSpatialLayout.tsx'),
);
const hasOpenXRBridge = existsSync(openXRSource);
const hasOpenXRCapabilityProbe =
  openXRBody.includes('getOpenXRRuntimeCapabilities');
const hasMetaVrGlassesTargeting =
  existsSync(metaTargetingSource) &&
  readFileSync(metaTargetingSource, 'utf8').includes(
    'metaVrGlassesCompatible',
  );

// Verify both the application runtime and the specific fork. Peer support
// for the native ABI still needs to be proven by device builds.
const expoVersion = require('expo/package.json').version;
const rnVersion = require('react-native/package.json').version;
const forkCompatible =
  expoVersion.startsWith('59.') &&
  rnVersion.startsWith('0.89.') &&
  pkg.version === '3.0.2-moyo.1' &&
  hasPico &&
  hasMetaHorizonRuntime &&
  hasRivePanel &&
  hasSpatialLayout &&
  hasOpenXRBridge &&
  hasOpenXRCapabilityProbe &&
  hasMetaVrGlassesTargeting;

if (!forkCompatible) {
  console.error(`
[Viro] Expected Expo 59 / RN 0.89 with the vendored NYC-MON fork.
Resolved Expo ${expoVersion}, React Native ${rnVersion}, Viro ${pkg.version} at ${packageJsonPath}.
Restore the root package.json catalog pin and run bun install --frozen-lockfile.

Required fork capabilities:
  PICO platform detection
  generalized Meta Horizon runtime detection
  Meta VR Glasses Store targeting
  ViroRivePanel
  ViroSpatialLayout
  VRModuleOpenXR
  typed OpenXR runtime capability probe
`);
  process.exit(1);
}

console.warn('[Viro] SDK 59 is outside the vendor peer range. Verify native builds on target hardware.');
console.log(
  `[Viro] Fork capabilities verified: ${pkg.version} (${packageJsonPath})`,
);
