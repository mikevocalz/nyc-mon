import type { ReactNode } from 'react';
import { useIsHeadset } from '@acme/ui';

type Layout = typeof import('@acme/spatial/layout');

// Headset identity is stable across window resizes. Keep the same provider
// around the stack whether the drawer is open or closed. Avoid starting
// Viro on ordinary phones or mounting a second router in the spatial panel.
export function SpatialShell({ children, panel }: { children: ReactNode; panel?: ReactNode }) {
  const headset = useIsHeadset();
  if (headset) {
    const { ForkSpatialLayout, getSpatialForkCapabilities } = require('@acme/spatial/layout') as Layout;
    if (getSpatialForkCapabilities().metaSpatialWindows) {
      return <ForkSpatialLayout panel={panel}>{children}</ForkSpatialLayout>;
    }
  }
  return <>{children}{panel}</>;
}
