import { expect, it } from 'vitest';
import { messageHopMs } from '../../../game/traffic';
import { FlightTrace, trafficMarks } from '../flight-trace';
import { cableKey } from '../cable-key';
import { extras, type Shift } from '../catalog';
import { campaign } from '../course';
import { Playback } from '../playback';
import type { Mark, Receipt } from '../types';
import { builds } from './course-fixture';

const pace = { screenAt: (at: number) => at * 80, simulatedAt: (n: number) => n / 80 };
const packet: Mark = {
	pad: 1,
	from: 0,
	departed: 2,
	arrived: 12,
	at: 50,
	key: 20,
	op: 'work',
	text: 'Received',
};
function run(key: string) {
	return new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		builds[key],
	);
}

function largeFloor(marks: Mark[]) {
	const shift: Shift = {
		key: 'crossings', rank: 'Lab', chapter: 'Crossings', total: 1,
		card: {
			id: 'crossings', goal: 1, title: 'Crossings', brief: '', lesson: '',
			pads: Array.from({ length: 64 }, (_, i) => ({ kind: 'app', name: String(i) })),
			links: [[63, 0]],
			sockets: [{ pad: 13, jack: 5, title: 'Fiber', options: ['Off', 'On'], help: '' }],
			start: [1],
		},
		measure: () => ({ duration: 100, checks: [], marks }),
	};
	return new Playback(shift, shift.card.start);
}

it('keeps all 2,016 fibers and their simultaneous pulses distinct on a 64-pad floor', () => {
	const traffic: Mark[] = [];
	for (let pad = 1; pad < 64; pad++)
		for (let from = 0; from < pad; from++) traffic.push({ ...packet, from, pad });
	const play = largeFloor(traffic);
	expect(play.wires).toHaveLength(2016);
	const keys = new Set(play.wires.map(([a, b]) => cableKey(b, a)));
	expect(keys.size).toBe(2016);
	play.seek(7);
	expect(play.flights.visible).toHaveLength(2016);
	expect(new Set(play.flights.visible.map((f) => f.cable))).toEqual(keys);
});

it('keeps idle links, crossing calls and a cut on independent fibers through rewind', () => {
	// Each pair of distinct cables used to share a key (63 and 12).
	const play = largeFloor([
		{ at: 8, until: 20, cutFrom: 12, pad: 0, key: 0, op: 'work', text: 'Cut' },
		{ ...packet, from: 0, pad: 12, loss: { kind: 'link', at: 8, from: 0, to: 12, departed: 2, due: 12 } },
		{ ...packet, from: 2, pad: 1, op: 'reply' },
	]);
	expect(play.wires).toEqual([[0, 12], [1, 2], [0, 63], [5, 13]]);
	expect(play.flights.duplex.size).toBe(0);
	for (const at of [7, 8, 20, 8, 7]) {
		play.seek(at);
		expect(play.flights.disconnected(cableKey(0, 12), at)).toBe(at === 8);
		expect(play.flights.disconnected(cableKey(1, 2), at)).toBe(false);
		expect(play.flights.impacts.map((hit) => hit.cable)).toEqual(at === 8 ? [cableKey(0, 12)] : []);
		const visible = play.flights.visible.map((f) => f.cable);
		expect(visible).toEqual(at === 7 ? [12, cableKey(0, 12)] : at === 8 ? [12] : []);
	}
});

it('uses the recorded flight instead of assuming the last four milliseconds of a queue wait', () => {
	const trace = new FlightTrace([packet], pace);
	const [flight] = trace.legs;
	expect(flight).toMatchObject({ start: 2, end: 12, cable: 1, reverse: false });
	for (const t of [1, 7, 12, 15, 49, 50, 7, 2, 0]) {
		trace.seek(t);
		if (t < 2 || t >= 15) expect(trace.visible).toHaveLength(0);
		else {
			expect(trace.visible).toHaveLength(1);
			expect(trace.visible[0].elapsed).toBeCloseTo((messageHopMs * (t - 2)) / 10);
			expect(trace.visible[0].strength).toBe(0);
		}
	}
});

it('stops a severed pulse where it was cut without lighting the far socket', () => {
	const trace = new FlightTrace([{ ...packet, cutAt: 8 }], pace);
	for (const t of [7, 8, 12, 7, 12]) {
		trace.seek(t);
		expect(trace.visible.length).toBe(Number(t < 8));
		if (t < 8) expect(trace.visible[0].elapsed).toBeCloseTo(messageHopMs / 2);
	}
});

it('isolates a broken fiber from an offline writer including during rewind', () => {
	const play = run('breaking-news/3');
	for (const at of [0, 149, 150, 229, 230, 260, 300, 165, 335]) {
		play.seek(at);
		expect(play.flights.disconnected(23, at)).toBe(at >= 150 && at < 230);
		expect(play.flights.disconnected(12, at)).toBe(false);
		expect(play.stations[3].loss).toBeUndefined();
		expect(!!play.stations[2].loss).toBe(at >= 260);
	}
	expect(play.flights.legs.some((f) => f.mark.op === 'off')).toBe(false);
});

it('keeps distinct jobs with the same key while merging repeated references to one sampled transfer', () => {
	const other = { ...packet, deliveryId: 15 };
	const reverse: Mark = { ...packet, from: 1, pad: 0, op: 'reply' };
	const activity = [packet, other, reverse];
	const receipt: Receipt = {
		duration: 200,
		marks: [packet],
		checks: [],
		fitted: [{ activity }, { activity }],
	};
	const trace = new FlightTrace(trafficMarks(receipt), pace);
	expect(trace.legs.map((f) => f.mark)).toEqual([packet, other, reverse]);
	trace.seek(7);
	expect(trace.visible.map((f) => f.reverse)).toEqual([false, true]);
	trace.seek(8);
	expect(trace.visible).toHaveLength(2);
	expect(receipt.marks).toEqual([packet]);
});

it('shows the same request until the live worker accepts or refuses it, then carries the rejection home', () => {
	const lab = extras.get(campaign.find((s) => s.key === 'kits/night/1')!)!;
	const missing = new Playback(lab, [1, 2, 2, 2, 1, 0]);
	const ready = new Playback(lab, [1, 2, 2, 0, 1, 2]);
	const signal = (play: Playback, at: number, from: number, pad: number) => {
		play.seek(at);
		return play.flights.visible.find(
			(f) => f.mark.request?.at === 320 && f.mark.from === from && f.mark.pad === pad,
		)?.hue;
	};
	for (const at of [326, 327.99, 328, 326, 328]) {
		expect(signal(missing, at, 1, 3)).toBe(at < 328 ? 'request' : 'fault');
		expect(signal(ready, at, 1, 3)).toBe('request');
	}
	expect(signal(missing, 330, 3, 1)).toBe('fault');
	expect(signal(missing, 334, 1, 0)).toBe('fault');
	expect(signal(ready, 362, 3, 1)).toBe('reply');
	expect(missing.receipt.checks.map((c) => c.value)).toEqual([4, 1, 3]);
	expect(ready.receipt.checks.map((c) => c.value)).toEqual([6, 2, 3]);
});

it('keeps a full intake from advertising a failure to the sender during transmission', () => {
	const shift = campaign.find((s) => s.key === 'kits/request-path/1')!;
	const play = new Playback(shift, [0, 0, 0, 1]);
	for (const at of [50, 52, 50]) {
		play.seek(at);
		const inbound = play.flights.visible.find((f) => f.mark.bufferFull === 'intake' && f.end === 52);
		expect(inbound?.hue).toBe(at < 52 ? 'request' : 'fault');
	}
});

it('preserves simultaneous arrivals whose receiving tips diverge after a later refusal', () => {
	const rejected: Mark = { ...packet, key: 21, at: 13, op: 'drop', stage: 'Incoming' };
	const trace = new FlightTrace([packet, rejected], pace);
	for (const at of [10, 12, 13, 12]) {
		trace.seek(at);
		expect(trace.visible.map((f) => f.hue)).toEqual(['request', at === 13 ? 'fault' : 'request']);
	}
});

it('keeps the cable dark until the simultaneous pickup, even just before arrival at a free slot', () => {
	const board = run('dispatch/1');
	for (const t of [999.999, 1000, 1001, 1500, 999, 1000]) {
		board.seek(t);
		const nozzles = board.flights.visible.filter((f) => f.mark.urgent && f.mark.from === 1);
		expect(nozzles.length).toBe(t === 1000 || t === 1001 ? 2 : 0);
		for (const leg of nozzles) {
			expect(leg.start).toBe(leg.end);
			expect(leg.elapsed).toBeGreaterThanOrEqual(messageHopMs);
			expect(leg.strength).toBeGreaterThan(0);
		}
	}
});

it('shows unsampled builds and both acknowledgements without letting the ACK consume a queued job', () => {
	const board = run('video-site/2');
	const legs = board.flights.legs.filter((f) => f.mark.deliveryId !== undefined);
	const work = legs.filter((f) => f.mark.from === 3 && f.mark.pad === 4);
	expect(work).toHaveLength(72);
	const first = work[0];
	expect(first.mark.key).toBe(265);
	expect(first.start).toBe(first.end);
	expect(first.start).toBeCloseTo(422.136);
	const id = first.mark.deliveryId;
	const group = legs.filter((f) => f.mark.deliveryId === id);
	expect(group).toHaveLength(5);
	expect(group.map((f) => f.cable).sort((a, b) => a - b)).toEqual([1, 1, 13, 13, 34]);
	board.seek(first.start - 0.1);
	expect(board.flights.visible).not.toContain(first);
	board.seek(first.start);
	expect(board.flights.visible).toContain(first);
	const second = work.find((f) => !board.receipt.marks.includes(f.mark))!;
	board.seek(second.start);
	expect(board.flights.visible).toContain(second);
	expect(board.stations[3].line.lastDispatch).toBeCloseTo(second.start);
	const surge = campaign.find((s) => s.key === 'kits/video-site/6')!;
	const slow = new Playback(surge, surge.card.start);
	const held = slow.flights.legs.find(
		(f) => f.cable === 34 && f.mark.key === 944 && f.start > 879 && f.start < 880,
	)!;
	// This build arrived through B. Its acknowledgement runs forward on
	// the 3–6 strand, while A's would run in reverse on 1–3.
	const pair = slow.flights.legs.filter((f) => f.mark.deliveryId === held.mark.deliveryId && f.cable === 36);
	expect(pair.map((f) => [f.mark.from, f.mark.pad])).toEqual([[6, 3], [3, 6]]);
	const ack = pair[1];
	expect(ack.end).toBeLessThan(held.start);
	slow.seek(ack.end);
	expect(slow.stations[3].line.depth).toBeGreaterThan(0);
	expect(slow.flights.visible).not.toContain(held);
	slow.seek(held.start);
	expect(slow.flights.visible).toContain(held);
});

it('separates overlapping directions but never splits a strand merely because the plug is still glowing', () => {
	const back: Mark = { ...packet, from: 1, pad: 0, op: 'reply' };
	const test = (departed: number, arrived: number) =>
		new FlightTrace([packet, { ...back, departed, arrived }], pace);
	expect([...test(12, 16).duplex]).toEqual([]);
	expect([...test(4, 4).duplex]).toEqual([]);
	expect([...test(4, 8).duplex]).toEqual([1]);
	expect([...test(11, 15).duplex]).toEqual([1]);
	const burst = run('viral-link/2');
	for (const t of [860, 1860, 860]) {
		burst.seek(t);
		expect(burst.flights.duplex.has(13)).toBe(true);
		const active = burst.flights.visible.filter((f) => f.cable === 13 && f.end > t);
		expect(new Set(active.map((f) => f.reverse))).toEqual(new Set([true, false]));
	}
});

it('holds one running loss count per outlet and starts fresh after a quiet interval', () => {
	const lost = (at: number, output: number): Mark => ({
		at, key: 1, pad: 1, op: 'drop', text: '',
		loss: { kind: 'unsent', from: 1, at },
		routeFault: { pad: 1, output, kind: 'unwired' },
	});
	const wave = Array.from({ length: 20 }, () => lost(5, 2));
	const refusal: Mark = { at: 5, key: 1, pad: 1, op: 'drop', text: '', stage: 'Refused' };
	const activity = [lost(21, 2), ...wave, lost(5, 3), lost(6, 2), refusal];
	const trace = new FlightTrace(trafficMarks({
		duration: 50, checks: [], marks: [wave[0]], fitted: [{ activity }, { activity }],
	}), pace);
	function counts(at: number) {
		trace.seek(at);
		return trace.losses.map(({ impact, count }) => [impact.output, count]).sort();
	}
	expect(counts(4.99)).toEqual([]);
	expect(counts(5)).toEqual([[2, 20], [3, 1]]);
	expect(trace.impacts).toHaveLength(2);
	expect(counts(6)).toEqual([[2, 21], [3, 1]]);
	expect(counts(15)).toEqual([[2, 21], [3, 1]]);
	expect(trace.impacts).toEqual([]);
	expect(counts(20)).toEqual([[2, 21]]);
	expect(counts(21)).toEqual([[2, 1]]);
	expect(counts(36)).toEqual([]);
	expect(counts(5)).toEqual([[2, 20], [3, 1]]);
});
