import { describe, expect, it } from 'vitest';
import { extras, kitShifts } from '../catalog';
import { platform } from '../kit-platform';
import { ModuleTrace, type ModuleFrame } from '../module-trace';
import { runModules } from '../modules';
import { Playback } from '../playback';
import { ReplayPace } from '../replay-pace';

const first = kitShifts.find((s) => s.key === 'kits/first-server/1')!;
const lab = extras.get(kitShifts.find((s) => s.key === 'kits/night/1')!)!;
const vertical = [1, 0, 2, 2, 1, 0];
const split = [1, 2, 0, 2, 1, 2];

function at(play: Playback, time: number) {
	play.seek(time);
	return play.modules!;
}

// Activity is independent of which animation frame illustrates a service.
function working(frame: ModuleFrame) {
	return frame.sockets.flatMap((s, i) => (s.phase > 0 ? [i] : []));
}

describe('Node.js pallet paths', () => {
	const loaded = first.card.sockets.findIndex((s) => s.module?.input === 'loaded');
	const empty = first.card.sockets.findIndex((s) => s.module?.input === 'empty');
	const gate = first.card.sockets.findIndex((s) => s.module?.input === 'return');

	it('hands each stamp to the Router inside a single reservation and shows the measured owner', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		const play = new Playback(shift, [1, 10, 10, 1, 1, 1]);
		expect(working(at(play, 4))).toEqual([3]);
		expect(at(play, 4).sockets[3].stamp).toEqual({ loaded: true, part: 0 });
		expect(at(play, 12).sockets[3].stamp).toEqual({ loaded: true, part: 0 });
		expect(at(play, 13).sockets[3].stamp).toBeUndefined();
		expect(at(play, 23).sockets[3].stamp).toEqual({ loaded: true, part: 1 });
		expect(at(play, 223).sockets[3].stamp).toEqual({ loaded: false, part: 1 });
		expect(working(at(play, 6.5))).toEqual([4]);
		expect(at(play, 6.5).sockets[3].signal).toBe(1);
		expect(at(play, 6.5).sockets[3].transfer).toEqual({
			column: 3,
			start: play.pace.screenAt(6.5),
			end: play.pace.screenAt(9),
		});
		expect(at(play, 9).sockets[3].transfer).toBeUndefined();
		const reverse = new Playback(shift, [1, 10, 10, 2, 2, 2]);
		expect(at(reverse, 7).sockets[4].transfer).toEqual(at(play, 7).sockets[3].transfer);
		expect(at(reverse, 7).sockets[3].transfer).toBeUndefined();
		expect(at(play, 7).sockets[4].destinations).toEqual([2]);
		// Neither the local handoff nor the DB leg prints the client receipt.
		expect(at(play, 7).hosts[1].returnPhase).toBe(0);
		expect(at(play, 47).hosts[1].returnPhase).toBe(0);
		expect([49, 50, 51, 52, 52.5, 53].map((t) => at(play, t).hosts[1].returnPhase)).toEqual([
			1, 2, 3, 4, 5, 0,
		]);
		expect(working(at(play, 9))).toEqual([]);
		expect(at(play, 8.9).sockets[3].signal).toBe(5);
		expect(at(play, 9).sockets[3].signal).toBe(0);
		expect(at(play, 9).sockets[4]).toMatchObject({ signal: 1, destinations: [2] });
		expect(at(play, 13).sockets[4].destinations).toEqual([]);
		expect(at(play, 23).sockets[4].destinations).toEqual([3]);
		expect(at(play, 223).sockets[4].destinations).toEqual([3]);
		const swapped = new Playback(shift, [1, 10, 5, 1, 1, 1]);
		expect(at(swapped, 223).sockets[4].destinations).toEqual([2]);
		expect(at(swapped, 23).sockets[4].destinations).toEqual([3]);
		const disconnected = new Playback(shift, [1, 10, 10, 1, 1, 0]);
		expect(working(at(disconnected, 7))).toEqual([3]);
		expect(at(disconnected, 9).sockets[3].blocked).toBe(true);
		expect(at(disconnected, 23).sockets[4].destinations).toEqual([]);
		const oneDisk = new Playback(shift, [0, 10, 10, 1, 1, 1]);
		expect(at(oneDisk, 23).sockets[4].destinations).toEqual([2]);
	});

	it('moves each live stamp, pulse and destination with the fitted tools when the lead is reversed', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		const forward = new Playback(shift, [1, 10, 10, 1, 1, 1]);
		const old = new Playback(shift, [1, 10, 10]);
		const reverse = new Playback(shift, [1, 10, 10, 2, 2, 2]);
		for (const time of [0, 4, 6.5, 7, 9, 13, 20, 23, 223, 247, 224, 7]) {
			const expected = at(forward, time);
			expect(at(old, time)).toEqual(expected);
			const actual = at(reverse, time);
			expect(actual.sockets[4]).toEqual(expected.sockets[3]);
			expect(actual.sockets[3]).toEqual(expected.sockets[4]);
			expect(actual.hosts).toEqual(expected.hosts);
		}
		const wrong = new Playback(shift, [1, 10, 10, 2, 2, 1]);
		expect(working(at(wrong, 23))).toEqual([4]);
		expect(at(wrong, 25).sockets[4].blocked).toBe(true);
		expect(at(wrong, 25).sockets[3].destinations).toEqual([]);
		const empty = new Playback(shift, [1, 10, 10, 0, 0, 1]);
		expect(working(at(empty, 223))).toEqual([]);
	});

	it('identifies the actual wrong-way jack on late receipt review, never the launch dock', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		for (const [tool, lead, output] of [
			[1, 2, 4],
			[2, 1, 3],
		]) {
			const play = new Playback(shift, [1, 10, 10, tool, tool, lead]);
			const fault = play.receipt.marks[play.problem];
			expect(fault.routeFault).toEqual({ kind: 'reversed', pad: 1, output });
			const blocked = () => play.modules!.sockets.flatMap((s, i) => (s.blocked ? [i] : []));
			play.seek(play.receipt.duration);
			expect(blocked()).toEqual([output]);
			const filter = output === 3 ? 4 : 3;
			expect(play.modules!.sockets[filter].stamp).toEqual({ loaded: true, part: 2 });
			expect(working(play.modules!)).toEqual([]);
			play.seek(fault.at, play.problem);
			expect(play.modules!.sockets[filter].stamp).toEqual({ loaded: true, part: 2 });
			// The simultaneous live call is a different kit.
			expect(play.moduleTrace!.at(fault.at).sockets[filter].stamp).toEqual({ loaded: true, part: 3 });
			expect(blocked()).toEqual([output]);
			const first = play.boxes[0];
			expect(play.receipt.marks[first].routeFault).toBeUndefined();
			play.seek(play.receipt.marks[first].at, first);
			expect(blocked()).not.toContain(output);
			play.seek(0);
			expect(blocked()).toEqual([]);
		}
		const missing = new Playback(shift, [1, 10, 10, 2, 0, 2]);
		expect(missing.receipt.marks[missing.problem].routeFault).toMatchObject({ kind: 'missing', pad: 1 });
		expect(missing.receipt.marks[missing.problem].routeFault?.output).toBeUndefined();
	});

	it('keeps the idle fiber to a bare platform until its Router is unplugged', () => {
		const wired = new Playback(lab, [1, 0, 2, 2, 0, 0]);
		expect(wired.wires).toContainEqual([1, 3]);
		expect(wired.wires).toContainEqual([1, 2]);
		const removed = new Playback(lab, [3, 0, 2, 2, 0, 0]);
		expect(removed.wires).not.toContainEqual([1, 3]);
		expect(removed.wires).toContainEqual([1, 2]);
	});

	it('uses only the admitted lane and leaves the return gate quiet during storage', () => {
		const play = new Playback(first, [1, 1, 1, 1, 1]);
		expect(working(at(play, 0))).toEqual([]);
		expect(working(at(play, 4))).toEqual([loaded]);
		expect(working(at(play, 9))).toEqual([]);
		expect(working(at(play, 45))).toEqual([]); // Commit precedes the return hop.
		expect(working(at(play, 49))).toEqual([gate]);
		expect(working(at(play, 53))).toEqual([]);
		expect(working(at(play, 79))).toEqual([empty]);
		expect(working(at(play, 124))).toEqual([gate]);
		expect(working(at(play, 128))).toEqual([]);
	});

	it('shows the echo returning immediately, even though the shipment fails inspection', () => {
		const play = new Playback(first, [1, 1, 0, 0, 1]);
		expect(working(at(play, 8))).toEqual([loaded]);
		expect(working(at(play, 9))).toEqual([gate]);
		expect(working(at(play, 13))).toEqual([]);
		expect(play.delivered?.slip?.complete).toBe(false);
		expect(working(at(play, 80))).toEqual([empty]);
		expect(working(at(play, 84))).toEqual([gate]);
	});

	it('separates a blocked return from a missing store or a pallet that never left the dock', () => {
		const blocked = new Playback(first, [1, 1, 1, 1, 0]);
		expect(at(blocked, 48).sockets[gate].blocked).toBe(false);
		expect(at(blocked, 49).sockets[gate]).toMatchObject({ blocked: true, phase: 0 });
		expect(at(blocked, 79).sockets[gate].blocked).toBe(false);
		const missing = new Playback(first, [1, 0, 1, 1, 1]);
		expect(working(at(missing, 4))).toEqual([loaded]);
		expect(at(missing, 9).sockets[gate]).toMatchObject({ blocked: false, phase: 0 });
		const unplugged = new Playback(first, first.card.start);
		for (const m of unplugged.receipt.marks) expect(working(at(unplugged, m.at))).toEqual([]);
	});
});

describe('Reply sources', () => {
	const shift = kitShifts.find((s) => s.key === 'kits/celebrity/2')!;
	const signals = (frame: ModuleFrame) => frame.sockets.flatMap((s, i) => (s.signal ? [i] : []));

	it('tracks a combined query and pulses its two leads only for the measured return trip', () => {
		const play = new Playback(shift, [2, 1, 2, 0, 1, 1]);
		expect(working(at(play, 809))).toEqual([]);
		expect(working(at(play, 810))).toEqual([1, 6]);
		expect(signals(at(play, 833))).toEqual([]);
		expect(signals(at(play, 834))).toEqual([1, 6]);
		expect(at(play, 834).hosts[1].returning).toBe(true);
		expect(signals(at(play, 838))).toEqual([]);
		// The next request has its own DB reservation during the reply.
		expect(working(at(play, 838))).toEqual([1, 6]);
		expect(working(at(play, 970))).toEqual([]);
	});

	it('shows Filter on a Redis probe and only Clone in PostgreSQL on a cache hit', () => {
		for (const [pins, filter, clone] of [
			[[2, 1, 2, 2, 1, 1, 0, 0, 0], 6, 1],
			[[2, 2, 2, 2, 1, 1, 2, 0, 0], 1, 6],
		] as const) {
			const play = new Playback(shift, pins);
			expect(working(at(play, 808))).toEqual([filter]);
			expect(working(at(play, 810))).toEqual([]);
			expect(working(at(play, 820))).toEqual([1, 6]);
			expect(working(at(play, 1709))).toEqual([filter]);
			expect(working(at(play, 1720))).toEqual([clone]);
			expect(signals(at(play, 1734))).toEqual([1, 6]);
			expect(working(at(play, 1720))).toEqual([clone]);
		}
	});

	it('distinguishes unplugged sources from a connected Filter set to select no workshops', () => {
		for (const [a, b, live, loose, source, count] of [
			[1, 0, 6, 1, 'clone', 1],
			[0, 1, 1, 6, 'filter', 9],
		] as const) {
			const play = new Playback(shift, [2, 1, 2, 0, 1, 1, 0, a, b]);
			const first = play.receipt.marks[play.problem];
			expect(first.routeFault).toMatchObject({ kind: 'unwired', pad: 1, source, output: loose });
			expect(first.order?.actual).toHaveLength(count);
			expect(working(at(play, 810))).toEqual([live]);
			expect(signals(at(play, 824))).toEqual([live]);
			play.seek(first.at, play.problem);
			expect(play.modules!.sockets[loose].blocked).toBe(true);
			expect(play.modules!.sockets[live].blocked).toBe(false);
		}
		const none = new Playback(shift, [2, 1, 4, 0, 1, 1]);
		expect(working(at(none, 810))).toEqual([1]);
		expect(none.receipt.marks[none.problem].routeFault).toBeUndefined();
		const bothFilters = new Playback(shift, [2, 2, 2, 0, 1, 1, 0, 0, 0]);
		const secondOnly = new Playback(shift, [2, 2, 2, 0, 1, 1, 0, 1, 0]);
		expect(working(at(bothFilters, 810))).toEqual([1]);
		expect(working(at(secondOnly, 810))).toEqual([6]);
		expect(secondOnly.receipt).toEqual(bothFilters.receipt);
	});
});

describe('CPU sockets', () => {
	it('shows independent queues alongside parallel work and a return alongside the next job', () => {
		const play = new Playback(lab, vertical);
		const rush = at(play, 8);
		expect(working(rush)).toEqual([2, 3, 4]);
		expect(rush.sockets.slice(2, 6).map((s) => s.queued)).toEqual([1, 1, 1, 0]);
		expect(rush.sockets.slice(2, 6).map((s) => s.parcels)).toEqual([[1], [2], [1], []]);
		expect(play.stations[2].intake.waiting.map((s) => Number(s.key) - 1)).toEqual(
			rush.sockets.slice(2, 4).flatMap((s) => s.parcels),
		);
		expect(rush.hosts.map((s) => s.working)).toEqual([undefined, false, true, true]);
		expect(rush.hosts[2].returning).toBe(false);
		const next = at(play, 40);
		expect(working(next)).toEqual([2, 3, 4]);
		expect(next.sockets.every((s) => !s.queued)).toBe(true);
		expect(next.hosts[2].returning).toBe(true);
		expect(at(play, 44).hosts[2].returning).toBe(false);
		expect(working(at(play, 72))).toEqual([]);
		expect(at(play, 72).hosts.some((h) => h.working)).toBe(false);
		const job = play.receipt.marks.filter((m) => m.key === 5);
		expect(job.map((m) => play.moduleTrace!.worker(m))).toEqual([undefined, 3, 3, 3, 3]);
	});

	it('follows distinct requests even when address, dispatch and delivery times are identical', () => {
		const visit = platform.visits[2];
		const card = { ...platform, visits: [visit, visit] };
		const receipt = runModules(card, vertical, 7143);
		const trace = new ModuleTrace(card, receipt, vertical, new ReplayPace(receipt));
		const [a, b] = receipt.marks.filter((m) => m.slip);
		expect(a.request).toEqual(b.request);
		expect(a.request).not.toBe(b.request);
		expect(a.at).toBe(b.at);
		expect([trace.worker(a), trace.worker(b)]).toEqual([2, 3]);
	});

	it('keeps the empty first socket, follows each surviving host and restores the rush on rewind', () => {
		const play = new Playback(lab, split);
		const dispatch = at(play, 4);
		expect(dispatch.sockets[0].destinations).toEqual([3, 3]);
		expect(dispatch.sockets[1].destinations).toEqual([2, 3, 2, 3]);
		const rush = at(play, 8);
		expect(working(rush)).toEqual([3, 4, 5]);
		expect(rush.sockets[2].queued).toBe(0);
		expect(at(play, 300).hosts[2].offline).toBe(true);
		expect(at(play, 324).sockets[1].destinations).toEqual([3]);
		expect(working(at(play, 328))).toEqual([5]);
		expect(at(play, 460).hosts[2].offline).toBe(false);
		expect(at(play, 624).hosts[3].offline).toBe(true);
		expect(at(play, 624).sockets[1].destinations).toEqual([2]);
		expect(working(at(play, 628))).toEqual([3]);
		expect(at(play, 8)).toEqual(rush);
		expect(at(play, 4)).toEqual(dispatch);
		expect(working(at(play, 0))).toEqual([]);
	});

	it('distinguishes no live destination from refusal by a live host without an Assembler', () => {
		const blocked = new Playback(lab, vertical);
		expect(at(blocked, 324).sockets[1]).toMatchObject({ blocked: true, destinations: [] });
		expect(at(blocked, 328).hosts.every((h) => !h.refused)).toBe(true);
		const refused = new Playback(lab, [1, 2, 2, 2, 1, 0]);
		expect(at(refused, 324).sockets[1]).toMatchObject({ blocked: false, destinations: [3] });
		const failure = at(refused, 328);
		expect(failure.hosts[3]).toMatchObject({ offline: false, refused: true, returning: false });
		expect(working(failure)).toEqual([]);
		const reply = refused.receipt.marks.find((m) => m.key === 6 && m.slip);
		expect(reply?.stage).toBe('Blocked');
		expect(refused.moduleTrace!.rejectedAt(reply!)).toBe(3);
		expect(refused.moduleTrace!.worker(reply)).toBeUndefined();
	});
});

describe('local handoffs', () => {
	const third = extras.get(kitShifts.find((s) => s.key === 'kits/night/3')!)!;
	const linked = [0, 2, 1, 2, 2, 0, 1, 0, 0, 0];

	it('shows one handoff on entry to the queue and attributes both stages to the correct machines', () => {
		const p = new Playback(third, linked);
		const job = p.receipt.marks.filter((m) => m.key === 0 && m.request);
		expect(job.map((m) => p.moduleTrace!.worker(m))).toEqual([undefined, 2, 3, 3, 3, 3]);
		expect(at(p, 39).sockets[2].signal).toBe(0);
		const handoff = at(p, 40);
		expect(handoff.sockets[2].signal).toBe(1);
		expect(handoff.sockets[3].queued).toBe(1);
		expect(handoff.sockets[2].transfer?.column).toBe(0);
		expect(handoff.sockets[3].parcels).toEqual([]);
		const done = p.pace.simulatedAt(handoff.sockets[2].transfer!.end);
		expect(at(p, done).sockets[2].transfer).toBeUndefined();
		expect(at(p, done).sockets[3].parcels).toEqual([0]);
		expect(at(p, 72).sockets[2].transfer?.column).toBe(1);
		expect(handoff.hosts[2].returning).toBe(true); // a direct package finishes concurrently
		expect(at(p, 72).sockets[3].queued).toBe(1);
		expect(at(p, 40)).toEqual(handoff);
		const dedicated = new Playback(third, [0, 1, ...linked.slice(2)]);
		const parallel = at(dedicated, 40);
		expect(parallel.hosts[2].returning).toBe(false);
		expect(parallel.sockets[2].signal).toBe(1);
		expect(parallel.sockets[3].queued).toBe(0);
		expect(working(parallel)).toEqual([2, 3, 4]);
		expect(at(dedicated, 660).sockets[2].signal).toBe(1);
		expect(at(dedicated, 692).sockets[3].signal).toBe(1);
	});

	it('keeps the same stamp on the preview even when a direct package wins the race', () => {
		for (const pins of [third.card.start, linked, [0, 1, ...linked.slice(2)]]) {
			const p = new Playback(third, pins);
			expect(p.preview?.key).toBe(0);
			for (const ms of [0, 8, 20, 41]) {
				p.seek(ms);
				expect(p.pendingOrder?.request).toBe(p.preview?.request);
				expect(p.pendingOrder?.request?.address).toContain('X');
			}
			p.seek(48);
			expect(p.delivered?.at).toBe(48);
			p.seek(320);
			expect(p.pendingOrder?.request?.at).toBe(320);
		}
	});

	it('marks the jack that broke the chain without inventing service on the next CPU', () => {
		const p = new Playback(third, [0, 1, 1, 2, 2, 0, 2, 0, 0, 0]);
		const failure = at(p, 40);
		expect(failure.hosts[2].refused).toBe(true);
		expect(failure.sockets[2].blocked).toBe(true);
		expect(failure.sockets[3].phase).toBe(0);
		expect(failure.sockets[2].signal).toBe(0);
		expect(failure.sockets[2].transfer).toBeUndefined();
		expect(at(p, 8).sockets[2].blocked).toBe(false);
	});
});
