import type { Pose } from './floor-motion';
import type { TrafficPlayback } from './traffic-playback';

// The desktop and GPU sample the same admitted stay. A short stay that
// finished between paints gets one contact pose. A queue by itself is idle.
export const serviceSteps = 12;
const steps = serviceSteps;
export const deskFrames = 1 + 2 * (steps + 1);
export function deskStroke(pose: Pose, playback: TrafficPlayback, now: number, still: boolean, hasTraffic: boolean) {
	if (pose.life !== -1) return 0;
	const load = playback.occupancy(pose.node.id);
	const service = load?.service;
	const demo = !pose.node.sprite.platform && !hasTraffic && pose.node.active;
	if (!service && !load?.passed && !demo) return 0;
	const read = service ? service.kind === 'read' : !!load?.reply;
	const t = service && service.end > service.start && Number.isFinite(service.end)
		? (now - service.start) / (service.end - service.start)
		: demo ? (pose.frame % 6) / 5 : 0.5;
	const column = still ? steps / 2 : Math.round(Math.max(0, Math.min(1, t)) * steps);
	return 1 + column + (read ? 0 : steps + 1);
}

