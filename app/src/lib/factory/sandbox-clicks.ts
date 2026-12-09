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
export function runClicks(
	s: Save,
	ledger: ClickLedger,
	routes: Connections,
	event: WorldIncident | null,
	volume: number,
	workers: number,
	ingress: boolean,
	links: RequestLinks,
) {
	const wave = Math.floor(s.time / waveSeconds) + 1,
		deadline = wave * waveSeconds;
	const destination = reportingDestination(s.board, routes, event);
	const wires = syncChannels(s);
	const channels = wires.map(
		(w) =>
			new ReportChannel(
				s.channels[w.id],
				event?.wireId !== w.id && (event?.kind !== 'sink-outage' || w.store.role === 'mirror'),
				w.store.label,
				w.id,
			),
	);
	const route = channels.find((_, i) => wires[i].store.id === destination?.id);
	const first = ledger.arrived + 1,
		previous = ledger.acknowledged;
	const samples = new Map(s.journeys.samples.map((t) => [t.id, t]));
	const counter = s.board.nodes.find((n) => n.kind === 'counter');
	const shardRate =
		event?.kind === 'shard-scaleout'
			? shardRouting(s.time - event.start, counter?.splitRouting ? 2 : 1).routeRate
			: undefined;
	const sources =
		counter && ingress
			? routes
					.reachableApps(s.board.nodes.find((n) => n.kind === 'client')?.id ?? '')
					.filter(
						(n) =>
							!(event?.kind === 'app-outage' && event.target === n.id) &&
							routes.from(n.id).includes(counter),
					)
			: [];
	const acceptIngress = (id: number) => {
		const source = sources[(id - first) % sources.length];
		return (
			!!source &&
			!!counter &&
			links.send(source.id, counter.id, s.time * 1000 + ((id - first) * 1000) / volume) !== null
		);
	};
	ledger.process(
		s.pipeline,
		volume,
		workers,
		acceptIngress,
		!!destination,
		s.total.clicks - s.since.clicks + 1,
		!!event,
		{
			maxAttempts: shardRate,
			channels,
			route,
			observer: {
				arrival(id, accepted, reason) {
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
						step(t, s.time, reason);
					}
					if (accepted) s.journeys.origins[id] = wave;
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
	);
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
	return {
		accepted: ledger.acknowledged - previous,
		counted: ledger.lastCounted,
		timely: ledger.lastOnTime,
		flowing: wires
			.filter((_, i) => channels[i].delivered.length)
			.map((w) => w.from + '>' + w.store.id),
	};
}
