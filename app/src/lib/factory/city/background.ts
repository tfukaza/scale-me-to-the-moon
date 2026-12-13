import { consume, render, type StreamKind } from './operations';
import { inFlight, transitDelay, type Cable, type Network } from './network';
import type { CityEvent, CityState } from './state';
import type { EventScheduler } from '../../game/world';
import type { Traffic } from '../../game/traffic';
import { RenderPackets, renderPacketId } from '../video';

/** Where the city's renders are recorded. */
export interface RenderRecord {
	readonly packets: Traffic;
	/** A number for object store `id` that keeps its renders' packet ids apart from another store's. */
	storeNumber(id: string): number;
}

export function advancePrivateWork(
	s: CityState,
	net: Network,
	clock: EventScheduler<CityEvent>,
	deliver: (from: string, kind: StreamKind, value: number, deleted?: boolean) => boolean,
	record?: RenderRecord,
) {
	let remaining = 0;
	const blocked = new Set<string>();
	for (const event of s.outbox) {
		if (blocked.has(event.from) || !deliver(event.from, event.kind, event.value, event.deleted)) {
			s.outbox[remaining++] = event;
			blocked.add(event.from);
		}
	}
	s.outbox.length = remaining;
	const workersInUse = new Set<string>();
	const ownership = new Map<string, string>();
	for (const [id, store] of Object.entries(s.objects))
		for (const job of store.jobs)
			if (job.done === null && job.worker !== null) ownership.set(job.worker, id);
	// Change first claimant each second when multiple stores share the same render workers.
	for (let offset = 0; offset < s.layout.units.length; offset++) {
		const n = s.layout.units[(offset + s.time) % s.layout.units.length];
		if (!net.up(n.id)) continue;
		if (n.role === 'writer') {
			for (const role of ['reader', 'backup'] as const)
				for (const destination of net.targets(n.id, role)) {
					if (role === 'backup' && s.time % 12 !== 0) continue;
					if (
						role === 'reader' &&
						(destination.replicationPaused || !s.fleets[destination.id]?.copies.some((copy) => copy.phase === 'ready'))
					)
						continue;
					const path = net.path(n.id, destination.id);
					if (!path || !net.send(path)) continue;
					clock.schedule(s.time * 1000 + (role === 'reader' ? 1500 : 500) + transitDelay(path), {
						kind: 'sync',
						source: n.id,
						capturedAt: s.time,
						target: destination.id,
						wire: inFlight(path),
						data: structuredClone(s.dbs[n.id]),
					});
				}
		}
		if (n.role === 'log') {
			const log = s.logs[n.id];
			while (log.records.length && log.records[0].at <= s.time - 20) log.records.shift();
			for (const role of ['index', 'analytics', 'chat'] as const)
				for (const target of net.targets(n.id, role)) {
					if (!net.up(target.id)) continue;
					const c = s.consumers[target.id];
					if (role === 'chat' && c.outstanding > 0) {
						const delivered = Math.min(c.outstanding, 12);
						c.outstanding -= delivered;
						c.messages += delivered;
					}
					if (c.offset === log.next) continue;
					const path = net.path(n.id, target.id);
					if (path && net.send(path)) consume(c, log, role === 'chat' ? 2 : 8, role);
				}
		}
		if (n.role === 'object') {
			const store = s.objects[n.id];
			if (!store.jobs.length) continue;
			// Each render is a packet: it waits at the store, crosses to the worker that takes it and comes back.
			const routes = new Map<string, readonly [Cable[], Cable[]]>();
			const number = record?.storeNumber(n.id) ?? 0;
			const packets = record && new RenderPackets<string>(record.packets, {
				id: job => renderPacketId(job.upload, job.type, number),
				machine: worker => worker,
				route: (worker, result) => routes.get(worker)![result ? 1 : 0],
			});
			if (packets) for (const job of store.jobs) if (job.done === null && job.worker === null) packets.waiting(job, n.id, s.time * 1000);
			const workers: string[] = [];
			for (const w of net.targets(n.id, 'worker')) {
				if (workersInUse.has(w.id) || (ownership.has(w.id) && ownership.get(w.id) !== n.id)) continue;
				const input = net.path(n.id, w.id),
					output = net.path(w.id, n.id);
				if (input && output && net.send(input) && net.send(output)) {
					workers.push(w.id);
					workersInUse.add(w.id);
					routes.set(w.id, [input, output]);
				}
			}
			if (workers.length) render(store, workers, s.policy.schedule, s.time, packets);
		}
	}
	for (const [id, session] of Object.entries(s.sessions)) {
		if (!session.connected) continue;
		const path = session.wire.map((h) => net.cables.get(h.id));
		if (path.some((c, i) => !c || (c.epoch ?? 0) !== session.wire[i].epoch || !net.open(c))) {
			session.connected = false;
			continue;
		}
		const waiting = s.consumers[id].messages - session.seen;
		if (
			waiting > 0 &&
			net.send(
				path.filter((c): c is NonNullable<typeof c> => !!c),
				true,
			)
		) {
			session.live += waiting;
			session.seen += waiting;
		}
	}
}
