import { connectionEfficiency, coresPerLevel } from '../../factory/connection-pool';
import { machines } from '../../factory/topology';
import type { Packet } from '../traffic';
import { ClusterController, type Instance, type Group } from './controller';
import { serveProcessor } from '../stations/processor';
import type { AddressLookup, RegionalNetwork } from './regions';

/** Service membership follows readiness. The gateway weights deployments, then rotates their ready endpoints. */
export class ServiceDirectory {
	private readonly routes = new Map<string, { group: Group; endpoints: Instance[] }[]>();
	private readonly cursors = new Map<string, number>();
	constructor(controller: ClusterController) {
		for (const g of controller.groups) {
			const w = g.spec;
			if (w.image !== 'nodejs' && w.image !== 'postgresql') continue;
			const key = w.region + '/' + w.service;
			let groups = this.routes.get(key);
			if (!groups) this.routes.set(key, (groups = []));
			groups.push({ group: g, endpoints: [] });
		}
		this.refresh();
	}
	/** Serving Pods change only during controller reconciliation. Keep
	 * iteration order intact for round-robin, including a mid-run refit. */
	refresh() {
		for (const groups of this.routes.values()) for (const { group, endpoints } of groups) {
			endpoints.length = 0;
			for (const pod of group.pods.values()) if (pod.phase === 'ready') endpoints.push(pod);
		}
	}
	ready(region: string, service: string) {
		const groups = this.routes.get(region + '/' + service);
		if (groups) for (const { group, endpoints } of groups) if (group.spec.weight && endpoints.length) return true;
		return false;
	}
	select(region: string, service: string) {
		const key = region + '/' + service;
		const groups = this.routes.get(key);
		if (!groups) return;
		let total = 0;
		for (const { group, endpoints } of groups) if (endpoints.length) total += group.spec.weight;
		const i = this.cursors.get(key) ?? 0;
		this.cursors.set(key, i + 1);
		let slot = ((i * 0.61803398875) % 1) * total;
		for (const { group, endpoints } of groups) {
			if (!endpoints.length) continue;
			slot -= group.spec.weight;
			if (slot >= 0) continue;
			group.requests++;
			return endpoints[group.cursor++ % endpoints.length];
		}
	}
}
/** Connection grant and final cause are separate from the caller's timeout.
 * Only observed row operations retain this small record of the attempt. */
export interface RecordWork {
	borrowed?: number;
	poolWaitMs?: number;
	lane?: number;
	cause?: 'unrouted' | 'pool' | 'deadline' | 'empty' | 'stale' | 'full' | 'interrupted' | 'read-only';
	causeAt?: number;
}

export interface Visit extends Packet {
	origin: number;
	deadline: number;
	home: string;
	cachedAddress?: string;
	lookup?: AddressLookup;
	/** Selected at dispatch. The return stack is empty on delivery. */
	entryWorkload?: string;
	want?: number;
	via?: string;
	record?: 'write' | 'read';
	target?: string;
	reading?: boolean;
	revision?: number;
	publisher?: Instance;
	work?: RecordWork;
	version?: number;
	logged?: boolean;
	path: { pod: Instance; epoch: number }[];
}

export interface AdmissionRefusal {
	cause: 'pool' | 'deadline';
	wait: number;
	maxWait: number;
	remaining: number;
	/** CPU service and the return allowance used for processor admission. */
	required?: number;
}

export interface RefusalProbe {
	tracks(id: number): boolean;
	record(id: number, refusal: AdmissionRefusal): void;
}

export function admit(p: Instance, at: number, until: number, work?: RecordWork, probe?: RefusalProbe, id = 0) {
	const w = p.group.spec;
	const db = w.image === 'postgresql';
	if (db && work) work.poolWaitMs = p.pool.waitMs;
	const grant = db ? p.pool.reserve(at) : undefined;
	if (db && !grant) {
		if (work) work.cause = 'pool';
		if (probe?.tracks(id)) probe.record(id, {
			cause: 'pool', wait: Math.min(...p.pool.save().free) - at,
			maxWait: p.pool.waitMs, remaining: until - at,
		});
		return;
	}
	const start = grant?.start ?? at;
	const capacity = db
		? machines.primary.capacity * connectionEfficiency(p.pool.inUse(start), w.units)
		: machines.app.capacity;
	const cpu = ((db ? coresPerLevel : 1) * 1000) / capacity;
	const latest = until - cpu - 4;
	const slot = serveProcessor(p.processor, start, capacity * w.units, latest);
	if (slot === 'queue' && probe?.tracks(id)) probe.record(id, {
		cause: 'deadline', wait: Math.max(start, p.processor.free) - at,
		maxWait: Math.max(0, latest - at), remaining: until - at, required: cpu + 4,
	});
	if (grant) p.pool.commit(grant, slot === 'queue' ? start : slot.end);
	if (work) {
		if (slot === 'queue') work.cause = 'deadline';
		else {
			work.borrowed = grant?.start;
			work.lane = slot.lane;
		}
	}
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
