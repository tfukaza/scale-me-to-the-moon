import { consume, drain, type StreamKind } from './operations';
import type { Publication } from './publications';
import { inFlight, transitDelay, type Crossing, type Network } from './network';
import type { CityEvent, CityState } from './state';
import type { EventScheduler } from '../../game/world';
import type { Traffic } from '../../game/traffic';

/** Where background packets are recorded. */
export interface RenderRecord {
	readonly packets: Traffic;
}

export function backgroundTrip(traffic: Traffic, path: readonly Crossing[], at: number) {
	const packet = traffic.background();
	for (const cable of path) {
		traffic.leg(packet, cable.from, cable.to, at, at + cable.latency, cable.back);
		at += cable.latency;
	}
	return packet.id;
}

/** Book one inbox insert. A worker only starts the next copy when this one is done. */
export function startInboxCopy(s: CityState, clock: EventScheduler<CityEvent>, id: string, at: number, record?: RenderRecord) {
	const inbox = s.consumers[id];
	if (!inbox?.outstanding || inbox.copyDue !== undefined) return;
	const end = inbox.copyDue = at + 20;
	const packet = record?.packets.background();
	if (packet && record) record.packets.stay(packet, id, at, at, end);
	clock.schedule(end, { kind: 'feed-copy', target: id, packet: packet?.id });
}

/** Both scheduled reconciliation and a commit stream use the same physical cable and apply event. */
export function sendReplicaCopy(s: CityState, net: Network, clock: EventScheduler<CityEvent>,
	source: string, target: string, at: number, applyMs: number, traffic?: Traffic) {
	const path: Crossing[] | undefined = net.path(source, target);
	if (!path || !net.send(path)) return;
	const packet = traffic?.background();
	if (packet && traffic) {
		let t = at;
		for (const cable of path) {
			traffic.leg(packet, cable.from, cable.to, t, t + cable.latency, cable.back);
			t += cable.latency;
		}
	}
	clock.schedule(at + transitDelay(path) + applyMs, {
		kind: 'sync', source, target, wire: inFlight(path), data: structuredClone(s.dbs[source]),
		capturedAt: Math.floor(at / 1000), packet: packet?.id,
	});
}

export function advancePrivateWork(
	s: CityState,
	net: Network,
	clock: EventScheduler<CityEvent>,
	deliver: (from: string, kind: StreamKind, value: number, deleted?: boolean, post?: Publication) => boolean,
	record?: RenderRecord,
) {
	let remaining = 0;
	const blocked = new Set<string>();
	for (const event of s.outbox) {
		if (blocked.has(event.from) || !deliver(event.from, event.kind, event.value, event.deleted, event.post)) {
			s.outbox[remaining++] = event;
			blocked.add(event.from);
		}
	}
	s.outbox.length = remaining;
	for (let offset = 0; offset < s.layout.units.length; offset++) {
		const n = s.layout.units[(offset + s.time) % s.layout.units.length];
		if (!net.up(n.id)) continue;
		if (n.role === 'chat' && n.inboxAudienceMax !== undefined) startInboxCopy(s, clock, n.id, s.time * 1000, record);
		if (n.role === 'writer') {
			for (const role of ['reader', 'backup'] as const)
				for (const destination of net.targets(n.id, role)) {
					if (role === 'backup' && s.time % 12 !== 0) continue;
					if (
						role === 'reader' &&
						(destination.replicationPaused || !s.fleets[destination.id]?.copies.some((copy) => copy.phase === 'ready'))
					)
						continue;
					sendReplicaCopy(s, net, clock, n.id, destination.id, s.time * 1000,
						role === 'reader' ? 1500 : 500, record?.packets);
				}
		}
		if (n.role === 'log') {
			const log = s.logs[n.id];
			while (log.records.length && log.records[0].at <= s.time - 20) log.records.shift();
			for (const role of ['index', 'analytics', 'chat'] as const)
				for (const target of net.targets(n.id, role)) {
					if (!net.up(target.id)) continue;
					const c = s.consumers[target.id];
					const personal = role === 'chat' && target.inboxAudienceMax !== undefined && s.layout.feedAudience;
					if (role === 'chat' && !personal) drain(c, 12);
					if (c.offset === log.next) continue;
					const path = net.path(n.id, target.id);
					if (!path || !net.send(path)) continue;
					if (personal) {
						const at = s.time * 1000;
						clock.schedule(at + transitDelay(path), { kind: 'feed-consume', source: n.id, target: target.id, through: log.next,
							wire: inFlight(path), packet: record && backgroundTrip(record.packets, path, at) });
					} else consume(c, log, role === 'chat' ? 2 : 8, role);
				}
		}
	}
	for (const [id, session] of Object.entries(s.sessions)) {
		if (!session.connected) continue;
		if (net.units.get(id)?.inboxAudienceMax !== undefined) {
			session.connected = false;
			continue;
		}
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
