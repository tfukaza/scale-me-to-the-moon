import type { Tray } from './yard';

export type Mount = (t: Tray, x: number, y: number, small?: boolean) => void;

// Native art positions exist only for this frame. Keep the hit test and the
// fittings on the very same mounts as the physical pallet or dispatch slip.
