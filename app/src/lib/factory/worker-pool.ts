import { writerFor } from './records';
import { storageRecovery } from './components/storage-recovery';
import type { Machine } from './topology';
import type { Save } from './sandbox-state';
import type { Connections } from './connections';
import type { WorldIncident } from './world-events';
export function placementReady(writer: Machine, event: WorldIncident | null, time: number) {
	return event?.kind !== 'storage-restart' || writer.id !== event.target ||
		storageRecovery(time - event.start).placement;
}

export function allocateWorkers(s: Save, routes: Connections, event: WorldIncident | null, assigned?: Set<string>) {
	const offline = event?.kind === 'app-outage' || event?.kind === 'device-down' ? event.target : null;
	const source = s.board.nodes.find((n) => n.kind === 'client');
	const publicApps = new Set(
		routes.reachableApps(source?.id ?? '').filter((n) => n.id !== offline),
	);
	const pool = s.board.nodes
		.filter((n) => n.kind === 'app' && n.id !== offline)
		.map((n) => ({ node: n, free: n.level, public: publicApps.has(n) }))
		.sort((a, b) => Number(a.public) - Number(b.public));
	const hasMedia = (app: Machine) => !!writerFor(app,routes.from(app.id));
	const total = pool.reduce((sum, p) => sum + p.free, 0);
	let count = 0;
	const renderWorkers: string[] = [];
	for (const p of pool) {
		if (routes.from(p.node.id).some((n) => n.kind === 'counter')) {
			const used = Math.min(p.free, s.pipeline.workers - count);
			if (used > 0) assigned?.add(p.node.id);
			count += used;
			p.free -= used;
		}
	}
	pool.sort((a, b) => Number(a.public) - Number(b.public) || b.free - a.free);
	for (const p of pool) {
		if (hasMedia(p.node)) {
			const used = Math.min(p.free, s.videoSlots - renderWorkers.length);
			if (used > 0) assigned?.add(p.node.id);
			for (let slot = 0; slot < used; slot++) renderWorkers.push(p.node.id + '/' + slot);
			p.free -= used;
		}
	}
	const ingressSlots = [...publicApps].reduce((sum, n) => sum + n.level, 0);
	return {
		total,
		count,
		video: renderWorkers.length,
		renderWorkers,
		webByApp: new Map(pool.map(p => [p.node.id, p.public ? p.free : 0])),
		ingressSlots,
		web: pool.reduce((sum, p) => sum + (p.public ? p.free : 0), 0),
		uploadIngress:
			[...publicApps].some(app => {
				const writer = writerFor(app,routes.from(app.id));
				return writer && placementReady(writer, event, s.time);
			}),
		clickIngress: [...publicApps].some((n) =>
			routes.from(n.id).some((dest) => dest.kind === 'counter'),
		),
	};
}
