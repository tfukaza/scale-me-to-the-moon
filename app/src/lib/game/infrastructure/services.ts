import { connectionEfficiency, coresPerLevel } from '../../factory/connection-pool';
import { machines } from '../../factory/topology';
import type { Packet } from '../traffic';
import { ClusterController, type Instance, type Group } from './controller';
import { serveProcessor } from '../stations/processor';
import type { RegionalNetwork } from './regions';

/** Service membership follows readiness. The gateway weights deployments, then rotates their ready endpoints. */
export class ServiceDirectory {
	private readonly routes = new Map<string, Group[]>();
	private readonly cursors = new Map<string, number>();
	constructor(controller: ClusterController) {
		for (const g of controller.groups) {
			const w = g.spec;
			if (w.image !== 'nodejs' && w.image !== 'postgresql') continue;
			const key = w.region + '/' + w.service;
			let groups = this.routes.get(key);
			if (!groups) this.routes.set(key, (groups = []));
			groups.push(g);
		}
	}
	ready(region: string, service: string) {
		const groups = this.routes.get(region + '/' + service);
		if (groups) for (const g of groups) if (g.spec.weight && g.ready) return true;
		return false;
	}
	select(region: string, service: string) {
		const key = region + '/' + service;
		const groups = this.routes.get(key);
		if (!groups) return;
		let total = 0;
		for (const g of groups) if (g.ready) total += g.spec.weight;
		const i = this.cursors.get(key) ?? 0;
		this.cursors.set(key, i + 1);
		let slot = ((i * 0.61803398875) % 1) * total;
		for (const g of groups) {
			const ready = g.ready;
			if (!ready) continue;
			slot -= g.spec.weight;
			if (slot >= 0) continue;
			g.requests++;
			let pick = g.cursor++ % ready;
			for (const p of g.pods.values()) if (p.phase === 'ready' && !pick--) return p;
		}
	}
}
export interface Visit extends Packet {
	origin: number;
	deadline: number;
	home: string;
	cachedAddress?: string;
	/** Selected at dispatch. The return stack is empty on delivery. */
	entryWorkload?: string;
	want?: number;
	via?: string;
	record?: 'write' | 'read';
	version?: number;
	logged?: boolean;
	path: { pod: Instance; epoch: number }[];
}

export function admit(p: Instance, at: number, until: number) {
	const w = p.group.spec;
	const db = w.image === 'postgresql';
	const grant = db ? p.pool.reserve(at) : undefined;
	if (db && !grant) return;
	const start = grant?.start ?? at;
	const capacity = db
		? machines.primary.capacity * connectionEfficiency(p.pool.inUse(start), w.units)
		: machines.app.capacity;
	const slot = serveProcessor(
		p.processor,
		start,
		capacity * w.units,
		until - ((db ? coresPerLevel : 1) * 1000) / capacity - 4,
	);
	if (grant) p.pool.commit(grant, slot === 'queue' ? start : slot.end);
	return slot === 'queue' ? undefined : slot;
}

export function stepTime(
	network: RegionalNetwork,
	source: string,
	target: string,
	at: number,
	previous?: Instance,
	next?: Instance,
) {
	const crosses =
		previous && next && (previous.node.spec.purchase === 'owned') !== (next.node.spec.purchase === 'owned');
	if (crosses) network.cost += 0.001;
	return network.reserve(source, target, at, crosses ? 8 : 0, !previous || !next);
}
