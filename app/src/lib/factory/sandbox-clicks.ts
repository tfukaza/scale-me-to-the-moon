import { shardRouting } from './components/shard-routing';
import type { RequestLinks } from './request-links';
import { type Connections } from './connections';
import { ReportChannel, newChannel } from './report-channel';
import { recordArrival, step } from './journeys';
import { ClickLedger, reportingDestination } from './reporting';
import { waveSeconds, type Save } from './sandbox-state';
import type { WorldIncident } from './world-events';

export function reportingWires(s: Save) {
	const counter = s.board.nodes.find((n) => n.kind === 'counter');
	return s.board.links
		.filter(([from]) => from === counter?.id)
		.flatMap(([from, to, id]) => {
			const store = s.board.nodes.find((n) => n.id === to && n.kind === 'report');
			return store && id ? [{ id, from, store }] : [];
		});
}
/** Return unacknowledged adapter entries to the durable worker queue when a cable is removed. */
export function syncChannels(s: Save) {
	const wires = reportingWires(s),
		installed = new Set(wires.map((w) => w.id));
	for (const [id, old] of Object.entries(s.channels)) {
		if (installed.has(id)) continue;
		s.clickQueue.unshift(...old.queue);
		for (const click of old.queue)
			step(
				s.journeys.samples.find((t) => t.id === click),
				s.time,
				'Link removed · returned to durable queue',
			);
		delete s.channels[id];
	}
	for (const wire of wires) s.channels[wire.id] ??= newChannel();
	return wires;
}
export function pendingClicks(s: Save) {
	return (
		s.clickQueue.length +
		Object.values(s.channels).reduce((sum, link) => sum + link.queue.length, 0)
	);
}
/** Where a second of the click pipeline stands: enough to continue it on new routes or after a save. */
export interface ClickProgress {
	/** The first visit of the second. */
	first: number;
	/** Redirects acknowledged before the second. */
	previous: number;
	/** Deliveries the workers have left in it. */
	attempts: number;
}
/**
 * A second of the click pipeline begins on the routes in force. `receive` takes each visit as it arrives;
 * `finish` ends the second: the workers hand their queue to the reporting route and delivered clicks are counted.
 * `resume` continues a second under way, on the routes as they are now.
 */
export function beginClicks(
	s: Save,
	ledger: ClickLedger,
	routes: Connections,
	event: WorldIncident | null,
	workers: number,
	ingress: boolean,
	links: RequestLinks,
	resume?: ClickProgress,
) {
	const wave = Math.floor(s.time / waveSeconds) + 1,
		deadline = wave * waveSeconds;
	const destination = reportingDestination(s.board, routes, event);
	const wires = syncChannels(s);
	const channels = wires.map(
		(w) =>
			new ReportChannel(
				s.channels[w.id],
				event?.wireId !== w.id && !(event?.kind === 'device-down' && event.target === w.store.id) && (event?.kind !== 'sink-outage' || w.store.role === 'mirror'),
				w.store.label,
				w.id,
				resume ? 'resume' : 'begin',
			),
	);
	const route = channels.find((_, i) => wires[i].store.id === destination?.id);
	if (route?.online) {
		for (const channel of channels) {
			if (channel.online || !channel.state.queue.length) continue;
			for (const click of channel.state.queue) {
				step(s.journeys.samples.find(t => t.id === click), s.time,
					'Reporting path failed · retry through ' + route.label);
			}
			s.clickQueue.unshift(...channel.state.queue);
			channel.state.queue.length = 0;
		}
	}
	const first = resume?.first ?? ledger.arrived + 1,
		previous = resume?.previous ?? ledger.acknowledged;
	const samples = new Map(s.journeys.samples.map((t) => [t.id, t]));
	const counter = s.board.nodes.find((n) => n.kind === 'counter');
	const shardRate =
		event?.kind === 'shard-scaleout'
			? shardRouting(s.time - event.start, counter?.splitRouting ? 2 : 1).routeRate
			: undefined;
	const handoff = s.board.nodes.find(n => n.kind === 'client');
	const ingressIssue = handoff && !routes.next(handoff.id).length ? routes.failure(handoff.id)?.reason : undefined;
	const paths = counter && ingress && handoff ? routes.servicePaths(handoff, 'counter')
		.filter(path => !(event?.kind === 'app-outage' && event.target === path.at(-2)!.id)) : [];
	let path: (typeof paths)[number] = [], acceptedAt = 0;
	const endOfSecond = (s.time + 1) * 1000;
	const acceptIngress = (id: number, start: number) => {
		if (!paths.length) return false;
		path = paths[(id - first) % paths.length];
		const at = links.traverse(path, start, endOfSecond);
		if (at === null) return false;
		acceptedAt = at;
		return true;
	};
	const second = ledger.begin(
		s.pipeline,
		workers,
		acceptIngress,
		!!destination,
		s.total.clicks - s.since.clicks + 1,
		!!event,
		{
			maxAttempts: shardRate,
			redirect: () => links.traverse(path, acceptedAt, endOfSecond, true) !== null,
			channels,
			route,
			observer: {
				arrival(id, accepted, reason, submitted) {
					const t = recordArrival(
						s.journeys,
						id,
						s.time,
						wave,
						deadline,
						id === first && s.time % 10 === 0,
					);
					if (t) {
						samples.set(id, t);
						t.redirected = accepted;
						step(t, s.time, reason === 'No public route' ? ingressIssue ?? reason : reason);
					}
					if (submitted) s.journeys.origins[id] = wave;
				},
				transit(id, ch, result) {
					const t = samples.get(id);
					if (result === 'full') step(t, s.time, ch.id + ' full · retry from durable queue');
					if (result === 'queued') step(t, s.time, 'Buffered on ' + ch.id + ' → ' + ch.label);
				},
				settled(id, ch) {
					const origin = s.journeys.origins[id];
					const t = samples.get(id);
					if (t) {
						t.completed = s.time + 1;
						step(t, s.time + 1, 'Delivered via ' + ch.id + ' → ' + ch.label);
					}
					if (origin && origin < wave) {
						const report = s.recent.find((r) => r.wave === origin);
						if (report) {
							report.lateDelivered++;
							report.lastLateWave = wave;
						}
					}
					delete s.journeys.origins[id];
				},
			},
		},
		resume?.attempts,
	);
	return { receive: second.receive, finish, progress: (): ClickProgress => ({ first, previous, attempts: second.attempts() }) };
	function finish() {
		second.finish();
		if (!route || !workers || shardRate === 0)
			for (const t of s.journeys.samples) {
				if (t.redirected && t.completed === null && s.clickQueue.includes(t.id))
					step(
						t,
						s.time,
						!route
							? 'Waiting · reporting route offline'
							: shardRate === 0
								? 'Waiting · shard map unavailable'
								: 'Waiting · no click worker',
					);
			}
		for (const [index, wire] of wires.entries()) {
			const sent = channels[index].state.lastSent;
			if (sent) links.report(wire.from, wire.store.id, sent);
		}
		return {
			arrivals: ledger.arrived - first + 1,
			accepted: ledger.acknowledged - previous,
			counted: ledger.lastCounted,
			timely: ledger.lastOnTime,
		};
	}
}
export type ClickSecond = ReturnType<typeof beginClicks>;
