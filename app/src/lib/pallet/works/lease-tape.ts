import type { ClusterCard } from './fleet-cluster';
import { part } from './cluster-deck';
import type { Playback } from './playback';
import type { OrderCard } from './types';

function cluster(card: OrderCard): card is ClusterCard {
	return 'kind' in card && card.kind === 'cluster';
}

/** Use the same socket values as the physical switches. All coordinates and
 * stops use milliseconds, including timer choices beyond the end of a run. */
export function leaseTape(play: Playback) {
	const { card } = play.shift;
	if (!cluster(card)) return;
	const start = card.sockets.findIndex(socket => 'start' in part(socket, 0));
	if (start < 0) return;
	const contract = card.sockets[start];
	const pad = contract.pad;
	const rack = play.receipt.fitted?.[pad]?.host;
	const lease = rack?.lease;
	const timer = part(contract, play.pins[start]).start === 'scheduled';
	const limits = (['from', 'until'] as const).flatMap(key => {
		const slot = card.sockets.findIndex(socket => socket.pad === pad && key in part(socket, 0));
		if (slot < 0) return [];
		const socket = card.sockets[slot];
		const times = socket.options.map((_, i) => Number(part(socket, i)[key]) * 1000);
		return [{ key, slot, socket, times, pin: play.pins[slot] }];
	});
	if (limits.length !== 2) return;
	const duration = play.receipt.duration;
	const extent = timer ? Math.max(duration, ...limits.flatMap(limit => limit.times)) : duration;
	const position = (ms: number) => 100 * ms / extent + '%';

	// Split the posted traffic schedule at each change or power cut.
	// Two simultaneous waves count towards the same demand.
	const requests = card.demand.requests ?? [];
	const faults = (card.demand.faults ?? []).filter(f =>
		f.kind === 'host' || f.kind === 'zone' || f.kind === 'region');
	const changes = new Set([0, duration]);
	for (const wave of [...requests, ...faults]) {
		changes.add(Math.min(duration, wave.at * 1000));
		changes.add(Math.min(duration, wave.until * 1000));
	}
	const stops = [...changes].sort((a, b) => a - b);
	const waves = stops.slice(0, -1).map((from, i) => {
		const until = stops[i + 1];
		const at = from / 1000;
		const rate = requests.reduce((n, r) => n + (r.at <= at && at < r.until ? r.rate : 0), 0);
		const cut = faults.some(f => f.at <= at && at < f.until);
		const name = at + ' s · ' + rate + ' reads/s' + (cut ? ' · power cut' : '');
		return { from, until, rate, cut, name };
	});
	const peak = Math.max(1, ...waves.map(w => w.rate));
	function waveAt(at: number) {
		for (const wave of waves) if (wave.from <= at && at < wave.until) return wave;
	}
	const states = rack?.placements ?? [];
	const phases = states.map((state, i) => ({
		from: state.at, until: states[i + 1]?.at ?? duration, phase: state.phase,
	}));

	// The ledger closes a second at its end. Never expose later rentals
	// just because the player is looking at an earlier point in the replay.
	function paid(at: number) {
		if (!lease) return '';
		let seconds = 0;
		for (const span of lease.spans) {
			if (span.from >= at) break;
			seconds += Math.floor((Math.min(at, span.until) - span.from) / 1000);
		}
		return seconds + ' s × ' + lease.rate + ' = ' + Number((seconds * lease.rate).toFixed(2)) + ' cr';
	}
	return { start, contract, name: card.pads[pad].name, timer, limits, duration, extent, position,
		waves, waveAt, peak, phases, paid };
}

export type LeaseLimit = NonNullable<ReturnType<typeof leaseTape>>['limits'][number];

export function closestPin(limit: LeaseLimit, at: number) {
	let best = 0;
	for (let i = 1; i < limit.times.length; i++) {
		if (Math.abs(at - limit.times[i]) < Math.abs(at - limit.times[best])) best = i;
	}
	return best;
}
