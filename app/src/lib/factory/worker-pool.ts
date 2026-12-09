import { storageRecovery } from './components/storage-recovery';
import type { Machine } from './topology';
import type { Save } from './sandbox-state';
import type { Connections } from './connections';
import type { WorldIncident } from './world-events';
export function allocateWorkers(s: Save, routes: Connections, event: WorldIncident | null) {
	const offline = event?.kind === 'app-outage' ? event.target : null;
	const source = s.board.nodes.find((n) => n.kind === 'client');
	const publicApps = new Set(
		routes.reachableApps(source?.id ?? '').filter((n) => n.id !== offline),
	);
	const pool = s.board.nodes
		.filter((n) => n.kind === 'app' && n.id !== offline)
		.map((n) => ({ node: n, free: n.level, public: publicApps.has(n) }))
		.sort((a, b) => Number(a.public) - Number(b.public));
	const hasMedia = (app: Machine) => routes.from(app.id).some((n) => n.kind === 'primary');
	const total = pool.reduce((sum, p) => sum + p.free, 0);
	let count = 0,
		video = 0;
	for (const p of pool) {
		if (routes.from(p.node.id).some((n) => n.kind === 'counter')) {
			const used = Math.min(p.free, s.pipeline.workers - count);
			count += used;
			p.free -= used;
		}
	}
	for (const p of pool) {
		if (hasMedia(p.node)) {
			const used = Math.min(p.free, s.videoSlots - video);
			video += used;
			p.free -= used;
		}
	}
	const ingressSlots = [...publicApps].reduce((sum, n) => sum + n.level, 0);
	return {
		total,
		count,
		video,
		ingressSlots,
		web: pool.reduce((sum, p) => sum + (p.public ? p.free : 0), 0),
		uploadIngress:
			[...publicApps].some(hasMedia) &&
			(event?.kind !== 'storage-restart' || storageRecovery(s.time - event.start).placement),
		clickIngress: [...publicApps].some((n) =>
			routes.from(n.id).some((dest) => dest.kind === 'counter'),
		),
	};
}
