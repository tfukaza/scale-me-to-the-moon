import { describe, expect, it } from 'vitest';
import { extras, kitShifts } from '../catalog';
import { platform } from '../kit-platform';
import { inletRise } from '../module-cargo';
import { cargoPosition, ModuleTrace, type ModuleFrame } from '../module-trace';
import { runModules } from '../modules';
import { evidence, Playback } from '../playback';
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

	it('hands each stamp to the Router at the measured stage boundary and shows the measured owner', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		const play = new Playback(shift, [1, 10, 10, 1, 1, 1]);
		expect(working(at(play, 4))).toEqual([3]);
		expect(at(play, 4).sockets[3].stamp).toEqual({ loaded: true, part: 0 });
		expect(at(play, 12).sockets[3].stamp).toEqual({ loaded: true, part: 0, destination: 2 });
		expect(at(play, 13).sockets[3].stamp).toBeUndefined();
		expect(at(play, 23).sockets[3].stamp).toEqual({ loaded: true, part: 1, destination: 3 });
		expect(at(play, 223).sockets[3].stamp).toEqual({ loaded: false, part: 1, destination: 3 });
		expect(working(at(play, 6.5))).toEqual([4]);
		expect(at(play, 6.5).sockets[3].signal).toBe(1);
		expect(at(play, 6.5).sockets[3].transfer).toEqual({
			column: 6,
			start: play.pace.screenAt(6.5),
			end: play.pace.screenAt(8),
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
		const start = play.pace.screenAt(6.5);
		const pulse = Math.min(play.pace.screenAt(9) - start, 400);
		expect(at(play, play.pace.simulatedAt(start + 0.9 * pulse)).sockets[3].signal).toBe(5);
		expect(at(play, 9).sockets[3].signal).toBe(0);
		expect(at(play, 9).sockets[4]).toMatchObject({ signal: 1, destinations: [2] });
		expect(at(play, 13).sockets[4].destinations).toEqual([]);
		expect(at(play, 23).sockets[4].destinations).toEqual([3]);
		expect(at(play, 223).sockets[4].destinations).toEqual([3]);
		const swapped = new Playback(shift, [1, 10, 5, 1, 1, 1]);
		expect(at(swapped, 223).sockets[4].destinations).toEqual([2]);
		expect(at(swapped, 23).sockets[4].destinations).toEqual([3]);
		const disconnected = new Playback(shift, [1, 10, 10, 1, 1, 0]);
		expect(working(at(disconnected, 6))).toEqual([3]);
		expect(at(disconnected, 9).sockets[3].blocked).toBe(true);
		expect(at(disconnected, 23).sockets[4].destinations).toEqual([]);
		expect(at(disconnected, 23).sockets[3].stamp?.destination).toBe(2);
		const oneDisk = new Playback(shift, [0, 10, 10, 1, 1, 1]);
		expect(at(oneDisk, 23).sockets[4].destinations).toEqual([2]);
		expect(at(oneDisk, 23).sockets[3].stamp?.destination).toBe(2);
	});

	it('moves one loaded box or empty tray through both centers before the database call', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		const p = new Playback(shift, [1, 10, 10, 1, 1, 1]);
		for (const mark of p.receipt.marks.filter((m) => m.routeVia === 'filter-router')) {
			const { at: start, until: end } = mark;
			const column = (mark.key % 3) + (mark.op === 'write' ? 6 : 0);
			let previous = -0.5;
			for (let n = 0; n < 40; n++) {
				const time = start + ((end! - start) * n) / 40;
				const [, , , filter, router] = at(p, time).sockets;
				const seen = [filter.cargo, filter.transfer, router.cargo].filter((c) => c !== undefined);
				expect(seen).toHaveLength(1);
				const item = seen[0];
				expect(item.column).toBe(column);
				const position = cargoPosition(item, p.pace.screenAt(time)) + (router.cargo ? 1 : 0);
				expect(position).toBeGreaterThanOrEqual(previous);
				expect(position - previous).toBeLessThan(0.2);
				previous = position;
			}
			expect(previous).toBeGreaterThan(1.4);
			expect(at(p, end!).sockets.every((s) => !s.cargo && !s.transfer)).toBe(true);
		}
		const wrong = new Playback(shift, [1, 10, 10, 1, 1, 2]);
		expect(at(wrong, 6).sockets[3].cargo).toMatchObject({ column: 6, to: 0.5 });
		expect(at(wrong, 6.5).sockets[3].cargo).toBeUndefined();
		expect(at(wrong, 6.5).sockets[3].transfer).toBeUndefined();
		expect(at(wrong, 8).sockets[3].transfer).toBeUndefined();
		expect(at(wrong, 8).sockets[4].cargo).toBeUndefined();
		// A reservation with no recorded destination cannot animate a dispatch.
		const mark = p.receipt.marks.find((m) => m.routeVia)!;
		const held = { ...p.receipt, marks: [{ ...mark, routeTo: undefined }] };
		const trace = new ModuleTrace(shift.card, held, p.pins, p.pace);
		expect(trace.at(7).sockets[3].cargo).toMatchObject({ column: 6, to: 0 });
		expect(trace.at(7).sockets[3].transfer).toBeUndefined();
		expect(trace.at(7).sockets[4].destinations).toEqual([]);
		expect(trace.at(9).sockets[3].blocked).toBe(true);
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
		expect(working(at(wrong, 22))).toEqual([4]);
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
			expect(fault.routeFault).toEqual({ kind: 'reversed', pad: 1, output, destination: 2 });
			const blocked = () => play.modules!.sockets.flatMap((s, i) => (s.blocked ? [i] : []));
			play.seek(play.receipt.duration);
			expect(blocked()).toEqual([output]);
			const filter = output === 3 ? 4 : 3;
			expect(play.modules!.sockets[filter].stamp).toEqual({ loaded: true, part: 2, destination: 2 });
			expect(working(play.modules!)).toEqual([]);
			play.seek(fault.at, play.problem);
			expect(play.modules!.sockets[filter].stamp).toEqual({ loaded: true, part: 2, destination: 2 });
			// The shorter, broken path returns before the next kit enters.
			expect(play.moduleTrace!.at(fault.at).sockets[filter].stamp).toBeUndefined();
			expect(play.moduleTrace!.at(fault.at + 2).sockets[filter].stamp).toEqual({ loaded: true, part: 3 });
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

	it.each([
		{ layout: 1, filter: 3, put: 5, read: 10, saved: 'Owner B', queried: 'Owner A' },
		{ layout: 2, filter: 4, put: 10, read: 5, saved: 'Owner A', queried: 'Owner B' },
	])(
		'traces a misrouted lookup to its own empty stamp on Filter $filter',
		({ layout, filter, put, read, saved, queried }) => {
			const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
			const play = new Playback(shift, [1, put, read, layout, layout, layout]);
			expect(play.receipt.checks[0].value).toBe(8);
			const miss = play.receipt.marks[play.problem];
			const destination = queried === 'Owner B' ? 3 : 2;
			expect(miss.routeFault).toEqual({ kind: 'owner', pad: 1, destination });
			expect(miss.routeStamp).toBe(0);
			expect(evidence(miss)).toBe('Nose cone · Saved at ' + saved + ' → Read at ' + queried);
			expect(miss.text).toContain('Saved at ' + saved + ' v2 → ' + queried + ' · no matching kit');
			expect(miss.input?.text).toContain('Save receipt · ' + saved + ' v2');
			for (const time of [play.receipt.duration, miss.at]) {
				play.seek(time, play.problem);
				expect(play.modules!.sockets[filter].stamp).toEqual({ loaded: false, part: 0, destination });
				expect(play.modules!.sockets.some((s) => s.blocked)).toBe(false);
			}
			// Without a selected receipt the Filter is already handling a capsule.
			expect(at(play, miss.at).sockets[filter].stamp).toEqual({ loaded: false, part: 3 });
			expect(at(play, 0).sockets[filter].stamp).toBeUndefined();
		},
	);

	it('does not blame the stamp rule for a slow disk or a missing fiber', () => {
		const shift = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
		for (const [mask, score] of [
			[5, 12],
			[0, 2],
		]) {
			const play = new Playback(shift, [1, mask, mask, 1, 1, 1]);
			expect(play.receipt.checks[0].value).toBe(score);
			expect(play.receipt.marks.some((m) => m.diagnosis || m.routeFault)).toBe(false);
		}
		const disconnected = new Playback(shift, [0, 5, 10, 1, 1, 1]);
		expect(evidence(disconnected.receipt.marks[disconnected.problem])).toBe(
			'B disconnected · A only · 85 ms · late',
		);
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
		expect(at(play, 4).sockets[loaded].cargo).toMatchObject({ column: 6, from: -0.5 });
		expect(at(play, 4).sockets.every((s) => !s.transfer)).toBe(true);
		expect(at(play, 6).sockets[loaded].cargo).toMatchObject({ column: 6, from: 0, to: 0 });
		expect(at(play, 9).sockets[loaded].cargo).toBeUndefined();
		expect(working(at(play, 9))).toEqual([]);
		expect(working(at(play, 45))).toEqual([]); // Commit precedes the return hop.
		expect(working(at(play, 49))).toEqual([gate]);
		expect(working(at(play, 53))).toEqual([]);
		expect(working(at(play, 79))).toEqual([empty]);
		expect(working(at(play, 124))).toEqual([gate]);
		expect(working(at(play, 128))).toEqual([]);
	});

	it('separates the empty read stroke, waiting on the shelf, a returning copy and delivery', () => {
		const play = new Playback(first, [1, 1, 1, 1, 1]);
		expect(at(play, 81).sockets[empty].cargo?.column).toBe(0);
		for (const t of [84, 88, 120, 123.99, 128]) expect(at(play, t).sockets[empty].cargo).toBeUndefined();
		expect(at(play, 126).sockets[empty].cargo?.column).toBe(6);
		expect(at(play, 49).sockets[loaded].reply).toBeDefined();
		expect(at(play, 52.99).sockets[loaded].reply?.copy).toBeUndefined();
		for (const t of [53, 79, 82, 84, 88, 120, 123.99, 128, 140, 188.99, 193]) {
			expect(at(play, t).sockets.every((s) => !s.reply)).toBe(true);
		}
		for (const t of [124, 127.99, 189, 192.99, 125]) {
			const frame = at(play, t);
			expect(frame.sockets[empty].reply?.copy).toEqual({ key: 0, version: 2 });
			expect(frame.sockets[loaded].reply).toBeUndefined();
			expect(working(frame)).toEqual([gate]);
		}
		expect(at(play, 82).sockets[empty].reply).toBeUndefined();
	});

	it('returns the input without a copy on Echo and shows the old edition if storage missed the edit', () => {
		const echo = new Playback(first, [1, 1, 1, 0, 1]);
		expect(at(echo, 84).sockets[empty].reply).toBeDefined();
		expect(at(echo, 84).sockets[empty].reply?.copy).toBeUndefined();
		const stale = new Playback(first, [1, 1, 0, 1, 1]);
		expect(at(stale, 124).sockets[empty].reply?.copy?.version).toBe(1);
		expect(at(stale, 126).sockets[empty].cargo?.column).toBe(3);
		expect(stale.passed).toBe(false);
		const read = stale.receipt.marks.find((m) => m.request?.operation === 'Read')!;
		const miss = { ...read, order: { wanted: read.order!.wanted, actual: [], wells: [] } };
		const trace = new ModuleTrace(first.card, { ...stale.receipt, marks: [miss] }, stale.pins, stale.pace);
		expect(trace.at(124).sockets[empty].reply?.copy).toBeUndefined();
		for (const pins of [[1, 0, 1, 1, 1], [1, 1, 1, 1, 0]]) {
			const blocked = new Playback(first, pins);
			expect(blocked.passed).toBe(false);
			for (const mark of blocked.receipt.marks) {
				expect(at(blocked, mark.at).sockets.every((s) => !s.reply)).toBe(true);
			}
		}
	});

	it('shows the echo returning immediately, even though the shipment fails inspection', () => {
		const play = new Playback(first, [1, 1, 0, 0, 1]);
		expect(at(play, 3).sockets[loaded].cargo).toBeUndefined();
		expect(at(play, 6).sockets[loaded].cargo).toMatchObject({ column: 6 });
		expect(working(at(play, 8))).toEqual([loaded]);
		expect(working(at(play, 9))).toEqual([gate]);
		expect(at(play, 9).sockets[loaded].cargo).toBeUndefined();
		expect(at(play, 9).sockets[loaded].reply?.echo).toBe(true);
		expect(working(at(play, 13))).toEqual([]);
		expect(at(play, 13).sockets[loaded].reply).toBeUndefined();
		expect(play.delivered?.slip?.complete).toBe(false);
		expect(working(at(play, 80))).toEqual([empty]);
		expect(at(play, 81).sockets[empty].cargo).toMatchObject({ column: 0 });
		expect(working(at(play, 84))).toEqual([gate]);
		expect(at(play, 84).sockets[empty].reply?.echo).toBe(true);
		const saved = new Playback(first, [1, 1, 1, 1, 1]);
		expect(at(saved, 49).sockets[loaded].reply?.echo).toBe(false);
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

	it('points the failed receipt back to the Echo or reply gate that actually handled it', () => {
		for (const [pins, output, text, time] of [
			[[1, 1, 0, 1, 1], loaded, 'Echo · no save receipt', 13],
			[[1, 1, 1, 0, 1], empty, 'Echo · returned empty', 88],
			[[1, 1, 1, 1, 0], gate, 'Reply blocked at Node.js', 49],
			[[1, 0, 0, 0, 0], gate, 'Reply blocked at Node.js', 9],
		] as const) {
			const run = new Playback(first, pins);
			const failure = run.receipt.marks[run.problem];
			expect(evidence(failure)).toBe(text);
			expect(failure.at).toBe(time);
			expect(failure.pad).toBe(output === gate ? 1 : 0);
			expect(failure.diagnosis?.pad).toBe(1);
			expect(failure.routeFault?.output).toBe(output);
			const lit = () => run.modules!.sockets.flatMap((s, i) => (s.blocked ? [i] : []));
			run.seek(run.receipt.duration);
			expect(lit()).toEqual([output]);
			run.seek(time, run.problem);
			expect(lit()).toEqual([output]);
			run.seek(0);
			expect(lit()).toEqual([]);
		}
		for (const pins of [[0, 1, 0, 0, 0], [1, 1, 1, 1, 1]]) {
			const run = new Playback(first, pins);
			expect(run.receipt.marks.some((m) => m.routeFault || m.diagnosis)).toBe(false);
		}
	});

	it('trips only the disconnected storage jack after the actual attempt, including on rewind', () => {
		const missing = new Playback(first, [1, 0, 1, 1, 0]);
		const trips = (t: number) => at(missing, t).sockets.flatMap((s, i) => s.interlock ? [i] : []);
		expect(trips(8.99)).toEqual([]);
		expect(trips(9)).toEqual([loaded]);
		expect(trips(15)).toEqual([]);
		expect(trips(84)).toEqual([empty]);
		expect(trips(9)).toEqual([loaded]);
		missing.seek(missing.receipt.duration);
		expect(missing.modules!.sockets[loaded].interlock).toBe(true);
		for (const pins of [[1, 1, 1, 1, 1], [1, 1, 1, 1, 0], [1, 0, 0, 0, 1]]) {
			const run = new Playback(first, pins);
			for (const m of run.receipt.marks) expect(at(run, m.at).sockets.some((s) => s.interlock)).toBe(false);
		}
	});
});

describe('Reply sources', () => {
	const shift = kitShifts.find((s) => s.key === 'kits/celebrity/2')!;
	const signals = (frame: ModuleFrame) => frame.sockets.flatMap((s, i) => (s.signal ? [i] : []));

	it('separates CPU preparation and packing from the much longer lookup on both readers', () => {
		const play = new Playback(shift, [2, 1, 2, 0, 1, 1]);
		const inputs = play.receipt.marks.filter((m) => m.readerWork && m.at === 804);
		expect(inputs).toHaveLength(8);
		for (const i of [1, 6]) {
			expect(at(play, 804).sockets[i]).toMatchObject({ readerStage: 'prep', queued: 7 });
			expect(at(play, 807.5).sockets[i]).toMatchObject({ readerStage: 'prep', queued: 0 });
			expect(at(play, 810).sockets[i].readerStage).toBeUndefined();
			expect(at(play, 834).sockets[i].readerStage).toBe('pack');
		}
		expect(at(play, 807.9).hosts[1].working).toBe(true);
		expect(at(play, 808).hosts[1].working).toBe(false);
		expect(at(play, 816).hosts[1]).toMatchObject({ working: false, readerPhase: 0 });
		expect(working(at(play, 816))).toEqual([1, 6]);
		expect(at(play, 834.5).hosts[1]).toMatchObject({ working: false, returning: true });
		expect(at(play, 804).sockets[1].queued).toBe(7);
		const outgoing = play.flights.legs.filter((f) => f.mark.from === 1 && f.mark.pad === 4 && f.mark.readVia);
		expect(outgoing.slice(0, 2).map((f) => [f.start, f.end])).toEqual([[804.5, 808.5], [805, 809]]);
	});

	it('keeps the newest ticket on top as both readers draw from below, including a warm revisit', () => {
		const play = new Playback(shift, [2, 1, 2, 2, 1, 1, 0, 0, 0]);
		for (const start of [804, 1704, 804]) {
			const keys = play.receipt.marks.filter((m) => m.at === start && m.readerWork).map((m) => m.key % 3);
			expect(keys).toHaveLength(8);
			for (const i of [1, 6]) {
				const bay = (t: number) => at(play, t).sockets[i];
				expect(bay(start - 0.001).inlet).toBeUndefined();
				for (let k = 0; k < keys.length; k++) {
					const t = start + k / 2;
					expect(bay(t).inlet).toEqual({
						count: keys.length - k,
						columns: keys.slice(k),
						arrived: play.pace.screenAt(start),
						feed: { start: play.pace.screenAt(t), end: play.pace.screenAt(t + 0.5) },
					});
				}
				expect(bay(start + 4).inlet).toBeUndefined();
				expect(bay(start + 10).inlet).toBeUndefined();
			}
		}
	});

	it('uses the shared joint even when a selector hands off at the exact arrival instant', () => {
		const play = new Playback(shift, [2, 1, 4, 2, 1, 1, 0, 0, 2]);
		const arrival = at(play, 804);
		expect(arrival.sockets[6].transfer).toMatchObject({ column: 0, waiting: true });
		expect(arrival.sockets[1]).toMatchObject({ readerStage: 'prep', queued: 7, parcels: [] });
		for (const t of [804, 805, 807.5, 809, 804]) {
			const { sockets } = at(play, t);
			expect(sockets[1].inlet).toBeUndefined();
			expect(sockets[6].inlet).toBeUndefined();
		}
	});

	it('ends the first reader reservation on the seam and skips both phases of a bypassed reader', () => {
		const filterFirst = new Playback(shift, [2, 1, 2, 0, 1, 1, 0, 0, 2]);
		const first = filterFirst.receipt.marks.find((m) => m.readerWork)!;
		expect(first.readerWork!.map(({ source, phase, start, end }) => [source, phase, start, end])).toEqual([
			['filter', 'prep', 804, 804.5], ['filter', 'pack', 824, 824.5],
			['clone', 'prep', 824.5, 825], ['clone', 'pack', 904, 904.5],
		]);
		expect(at(filterFirst, 824.5).sockets[1].readerStage).toBe('prep');
		expect(at(filterFirst, 824.5).sockets[6].readerStage).toBeUndefined();
		expect(filterFirst.pace.simulatedAt(filterFirst.pace.screenAt(1790))).toBe(1790);
		const cloneFirst = new Playback(shift, [2, 1, 2, 0, 1, 1, 0, 2, 0]);
		const full = cloneFirst.receipt.marks.find((m) => m.handoff?.full)!;
		const input = cloneFirst.receipt.marks.find((m) => m.key === full.key && m.readerWork && m.at === full.request!.at + 4)!;
		expect(input.readerWork!.map((v) => v.source)).toEqual(['clone', 'clone']);
	});

	it('keeps a partial tray on the receiving stack until that crew gets the database', () => {
		const p = new Playback(shift, [2, 1, 2, 0, 1, 1, 0, 0, 2]);
		const filter = (time: number) => at(p, time).sockets[6];
		const clone = (time: number) => at(p, time).sockets[1];
		expect(filter(810).cargo).toMatchObject({ from: -0.5, column: 0 });
		expect(filter(823).cargo).toMatchObject({ from: 0, to: 0, column: 0 });
		// The next crew can start while this one's tray is in flight.
		expect(filter(824.5).cargo?.column).toBe(1);
		expect(filter(824.5).transfer).toMatchObject({ column: 0, waiting: true });
		expect(clone(828).parcels).toEqual([]);
		expect(clone(829.5).parcels).toEqual([0]);
		expect(clone(889).parcels).toEqual([0, 1, 2]);
		expect(clone(889).cargo).toBeUndefined();
		expect(clone(890).cargo).toMatchObject({ from: -0.5, column: 0 });
		expect(clone(890).parcels).toEqual([1, 2, 0]);
		expect(clone(903).cargo).toMatchObject({ to: 0.5, column: 3 });
		expect(clone(904.5).cargo?.column).toBe(1);
		expect(at(p, 904.5).hosts[1].returning).toBe(true);
		expect(clone(829.5).parcels).toEqual([0]);
	});

	it('holds a burst behind the moving tray until it reaches the next reader', () => {
		for (const [pins, filter, clone] of [
			[[2, 1, 2, 0, 1, 1, 0, 0, 2], 6, 1],
			[[2, 2, 2, 0, 1, 1, 2, 2, 0], 1, 6],
		] as const) {
			const play = new Playback(shift, pins);
			// In the second wave six more handoffs fit inside the first crossing.
			const flight = at(play, 1725).sockets[filter].transfer!;
			expect(flight).toMatchObject({ column: 0, waiting: true });
			expect(flight.end).toBeCloseTo(play.pace.screenAt(1790));
			for (const t of [1735, 1745, 1789]) {
				const bays = at(play, t).sockets;
				expect(bays[filter].transfer).toBe(flight);
				expect(bays[clone].parcels).toEqual([]);
				expect(bays[clone].cargo).toBeUndefined();
			}
			const arrived = at(play, 1790).sockets;
			expect(arrived[filter].transfer).toBeUndefined();
			expect(arrived[clone].cargo).toMatchObject({ fromStack: true, column: 0 });
			expect(arrived[clone].parcels).toEqual([1, 2, 0]);
			expect(at(play, 1745).sockets[clone].parcels).toEqual([]);
		}
	});

	it('ejects a full tray at Clone before the return flight and leaves the skipped Filter idle', () => {
		for (const [pins, clone, filter] of [
			[[2, 1, 2, 0, 1, 1, 0, 2, 0], 1, 6],
			[[2, 2, 2, 0, 1, 1, 2, 0, 2], 6, 1],
		] as const) {
			const p = new Playback(shift, pins);
			const first = p.receipt.marks.find((m) => m.handoff?.full)!;
			const by = first.handoff!.by;
			expect([first.at, by]).toEqual([4424.5, 4428.5]);
			const exit = at(p, first.at - 1).sockets[clone].cargo!;
			expect(exit).toMatchObject({ from: 0, to: 0.5, column: 3 });
			expect(exit.end).toBeCloseTo(p.pace.screenAt(first.at));
			expect(exit.end - exit.start).toBeGreaterThanOrEqual(350);
			expect(p.pace.screenAt(by) - exit.end).toBeGreaterThanOrEqual(300);
			// The first returned tray remains on the dock until Crew 2
			// starts its own reply. Leave time to see the missing receipt.
			expect(p.pace.screenAt(4434.5) - p.pace.screenAt(by)).toBeGreaterThanOrEqual(400);
			expect(p.pace.length).toBeLessThanOrEqual(24000.01);
			for (let t = first.at; t < by; t += 0.5) {
				const frame = at(p, t);
				expect(frame.sockets[clone].transfer).toBeUndefined();
				expect(frame.sockets[filter]).toMatchObject({ phase: 0, parcels: [] });
				expect(frame.sockets[filter].cargo).toBeUndefined();
				expect(signals(frame)).toEqual([clone]);
				expect(frame.hosts[1].returning).toBe(true);
			}
			expect(signals(at(p, by))).toEqual([]);
			expect(at(p, first.at - 1).sockets[clone].cargo).toEqual(exit);
		}
	});

	it('stacks an unfinished lookup until closing without ever emitting that parcel', () => {
		const p = new Playback(shift, [4, 1, 2, 0, 1, 0, 0, 0, 2]);
		const replies = new Set(p.receipt.marks.filter((m) => m.slip).map((m) => m.request));
		const pending = p.receipt.marks.filter((m) => m.handoff && !replies.has(m.request));
		expect(pending.length).toBeGreaterThan(0);
		const justBefore = at(p, p.receipt.duration - 0.01);
		expect(justBefore.sockets[1].parcels.length).toBeGreaterThan(0);
		expect(justBefore.sockets[1].cargo).toBeUndefined();
		expect(justBefore.hosts[1].returning).toBe(false);
	});

	it('tracks a combined query and pulses its two leads only for the measured return trip', () => {
		const play = new Playback(shift, [2, 1, 2, 0, 1, 1]);
		expect(working(at(play, 809))).toEqual([]);
		expect(working(at(play, 810))).toEqual([1, 6]);
		for (const i of [1, 6]) {
			expect(at(play, 810).sockets[i].cargo).toMatchObject({ column: 0, from: -0.5 });
			expect(at(play, 829).sockets[i].cargo).toMatchObject({ column: 3, to: 0.5 });
			expect(at(play, 829).sockets[i].transfer).toBeUndefined();
		}
		expect(signals(at(play, 833))).toEqual([]);
		expect(signals(at(play, 834.5))).toEqual([1, 6]);
		expect(at(play, 834.5).hosts[1].returning).toBe(true);
		expect(signals(at(play, 838.5))).toEqual([]);
		// The next request has its own DB reservation during the reply.
		expect(working(at(play, 838.5))).toEqual([1, 6]);
		expect(working(at(play, 970))).toEqual([]);
		// In a compressed wave the two independent beds still move together.
		const wave = at(play, 1745).sockets;
		expect(wave[1].cargo).toBeDefined();
		expect(wave[6].cargo).toEqual(wave[1].cargo);
		for (const i of [1, 6]) {
			expect(wave[i].transfer).toBeUndefined();
			expect(wave[i].parcels).toEqual([]);
		}
	});

	it('shows the saved rows read by Clone even when the merge removes every duplicate', () => {
		const pins = [2, 1, 0, 0, 1, 1, 0, 0, 0];
		const p = new Playback(shift, pins);
		const first = p.receipt.marks.find((m) => m.slip)!;
		const query = p.receipt.marks.find((m) => m.request === first.request && m.op === 'read')!;
		expect(query.readVia).toBe('both');
		expect(first.input?.order.actual).toHaveLength(9);
		expect(first.order?.actual).toHaveLength(10);
		expect(first.order?.actual.every((piece) => piece.via === 'primary')).toBe(true);
		const output = at(p, query.until! - 1).sockets;
		expect(output[1].cargo).toMatchObject({ column: 3, to: 0.5 });
		expect(output[6].cargo).toMatchObject({ column: 3, to: 0.5 });

		// Inspection still exposes the saved rows when the source is unplugged.
		pins[7] = 1;
		const skipped = new Playback(shift, pins);
		const direct = skipped.receipt.marks.find((m) => m.slip)!;
		expect(direct.input?.order.actual).toHaveLength(9);
		expect(direct.readVia).toBe('filter');
		expect(at(skipped, query.at + 1).sockets[1].cargo).toBeUndefined();
	});

	it('shows Filter on a Redis probe and only Clone in PostgreSQL on a cache hit', () => {
		for (const [pins, filter, clone] of [
			[[2, 1, 2, 2, 1, 1, 0, 0, 0], 6, 1],
			[[2, 2, 2, 2, 1, 1, 2, 0, 0], 1, 6],
		] as const) {
			const play = new Playback(shift, pins);
			expect(working(at(play, 808.5))).toEqual([filter]);
			// All eight saved reads enter SQL before Filter's misses.
			expect(working(at(play, 810))).toEqual([1, 6]);
			expect(at(play, 810).sockets[filter].cargo?.column).toBe(0);
			expect(working(at(play, 814))).toEqual([clone]);
			expect(working(at(play, 889))).toEqual([clone]);
			expect(working(at(play, 890))).toEqual([filter]);
			expect(working(at(play, 969))).toEqual([filter]);
			expect(working(at(play, 970))).toEqual([]);
			expect(working(at(play, 1709))).toEqual([filter]);
			expect(at(play, 1709).sockets[filter].cargo).toBeDefined();
			expect(working(at(play, 1720))).toEqual([clone]);
			expect(signals(at(play, 1724.5))).toEqual([1, 6]);
			expect(at(play, 1725).sockets[filter].cargo).toBeUndefined();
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
			expect(signals(at(play, 824.5))).toEqual([live]);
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
	it('separates the lower copy’s queued parcels, service, and receipt from the roof', () => {
		const p = new Playback(lab, [1, 0, 2, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
		const rush = at(p, 8);
		expect(rush.sockets[2]).toMatchObject({ phase: 1, cargo: { column: 2 }, queued: 1, parcels: [1] });
		expect(rush.sockets[2].lower).toMatchObject({ phase: 1, cargo: { column: 0 }, queued: 1, parcels: [2] });
		expect(rush.sockets[3].lower?.phase).toBe(0);
		expect(rush.sockets[4].lower).toBeUndefined();
		const next = at(p, 40).sockets[2];
		expect(next).toMatchObject({ queued: 0, parcels: [], cargo: { column: 1 } });
		expect(next.lower).toMatchObject({ queued: 0, parcels: [], cargo: { column: 2 } });
		for (const key of [2, 3, 4, 5]) {
			const job = p.receipt.marks.filter((m) => m.key === key && m.stage !== 'Incoming');
			expect(job.every((m) => p.moduleTrace!.worker(m) === 2)).toBe(true);
			expect(job.every((m) => p.moduleTrace!.isLower(m) === (key % 2 === 1))).toBe(true);
		}
		expect(at(p, 328).hosts[2].offline).toBe(true);
		expect(at(p, 328).sockets[2].lower?.phase).toBe(0);
		expect(at(p, 628).sockets[2].phase).toBe(1);
		expect(at(p, 628).sockets[2].lower?.cargo).toBeUndefined();
		expect(at(p, 8)).toEqual(rush);
	});

	it('shows independent queues alongside parallel work and a return alongside the next job', () => {
		const play = new Playback(lab, vertical);
		const rush = at(play, 8);
		expect(working(rush)).toEqual([2, 3, 4]);
		expect(rush.sockets.slice(2, 6).map((s) => s.queued)).toEqual([1, 1, 1, 0]);
		expect(rush.sockets.slice(2, 6).map((s) => s.parcels)).toEqual([[1], [2], [1], []]);
		expect(rush.sockets.slice(2, 6).map((s) => s.cargo?.column)).toEqual([2, 0, 0, undefined]);
		expect(play.stations[2].intake.waiting.map((s) => Number(s.key) - 1)).toEqual(
			rush.sockets.slice(2, 4).flatMap((s) => s.parcels),
		);
		expect(rush.hosts.map((s) => s.working)).toEqual([undefined, false, true, true]);
		expect(rush.hosts[2].returning).toBe(false);
		const next = at(play, 40);
		expect(working(next)).toEqual([2, 3, 4]);
		expect(next.sockets.every((s) => !s.queued)).toBe(true);
		expect(next.sockets.slice(2, 6).map((s) => s.cargo?.column)).toEqual([1, 2, 1, undefined]);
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
		expect(trace.at(39).sockets.slice(2, 4).map((s) => s.cargo?.column)).toEqual([3, 4]);
	});

	it('never fills a box from a missing master or prints for interrupted work', () => {
		const visit = platform.visits[2];
		const bare = { ...platform, visits: [visit], masters: [] };
		const result = runModules(bare, vertical, 7143);
		const empty = new ModuleTrace(bare, result, vertical, new ReplayPace(result));
		expect(empty.at(39).sockets[2].cargo).toMatchObject({ column: 0, to: 0.5 });
		expect(empty.at(40).hosts[2].returning).toBe(true);
		expect(result.marks.find((m) => m.slip)?.slip?.complete).toBe(false);

		const outage = {
			...platform,
			visits: [visit, visit, visit],
			outages: [{ pad: 2, start: 39, end: 49 }] as const,
		};
		const drop = runModules(outage, vertical, 7143);
		const blocked = new ModuleTrace(outage, drop, vertical, new ReplayPace(drop));
		expect(blocked.at(38).sockets[2]).toMatchObject({ cargo: { column: 0, to: 0 }, parcels: [2] });
		expect(blocked.at(39).hosts[2]).toMatchObject({ offline: true, returning: false });
		expect(blocked.at(39).sockets[2].cargo).toBeUndefined();
		expect(blocked.at(39).sockets[2].parcels).toEqual([]);
		expect(blocked.at(41).hosts[2].returning).toBe(false);
	});

	it('keeps the empty first socket, follows each surviving host and restores the rush on rewind', () => {
		const play = new Playback(lab, split);
		const dispatch = at(play, 4);
		expect(dispatch.sockets[0].destinations).toEqual([3, 3]);
		expect(dispatch.sockets[1].destinations).toEqual([2, 3, 2, 3]);
		expect(dispatch.sockets[0].parcels).toEqual([0, 1]);
		expect(dispatch.sockets[1].parcels).toEqual([2, 0, 1, 2]);
		const rush = at(play, 8);
		expect(rush.sockets[0].parcels).toEqual([]);
		expect(rush.sockets[1].parcels).toEqual([]);
		expect(working(rush)).toEqual([3, 4, 5]);
		expect(rush.sockets[2].queued).toBe(0);
		expect(at(play, 43.99).hosts[1].relay).toBeUndefined();
		expect(at(play, 44).hosts[1].relay).toEqual({
			start: play.pace.screenAt(44), end: play.pace.screenAt(48), blocked: false,
		});
		expect(at(play, 48).hosts[1].relay).toBeUndefined();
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
		expect(at(blocked, 326).hosts[1].relay?.blocked).toBe(true);
		expect(at(blocked, 328).hosts.every((h) => !h.refused)).toBe(true);
		const refused = new Playback(lab, [1, 2, 2, 2, 1, 0]);
		expect(at(refused, 324).sockets[1]).toMatchObject({ blocked: false, destinations: [3] });
		expect(at(refused, 326).hosts[1].relay).toBeUndefined();
		expect(at(refused, 332).hosts[1].relay?.blocked).toBe(true);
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

	it('seals a carton under the ram before the return stroke, even after a queued or compressed handoff', () => {
		for (const mode of [1, 2]) {
			const play = new Playback(third, [0, mode, ...linked.slice(2), 0, 0]);
			const seen = new Set<number>();
			for (const mark of play.receipt.marks) {
				if (mark.stage !== 'Processing' || mark.pad !== 2 || play.moduleTrace!.worker(mark) !== 3) continue;
				const start = play.pace.screenAt(mark.at);
				const end = play.pace.screenAt(mark.until!);
				const contact = (start + end) / 2;
				const bed = (time: number) => at(play, play.pace.simulatedAt(time)).sockets[3];
				const column = mark.key % 3 + 3;
				expect(bed(contact - 1).cargo).toMatchObject({ column, packing: true, end: contact });
				expect(bed(contact + 1).cargo).toMatchObject({ column, packing: false, from: 0 });
				expect(bed(contact + 1).motor).toEqual({ start, end });
				seen.add(mark.at);
			}
			expect(seen.has(40)).toBe(true);
			if (mode === 2) expect(seen.has(72)).toBe(true);
		}
	});

	it('animates simultaneous handoffs on their original floor through the final receipt', () => {
		const p = new Playback(third, [...linked, 1, 0]);
		const both = at(p, 40).sockets;
		expect(both[2].transfer?.column).toBe(0);
		expect(both[2].lower?.transfer?.column).toBe(1);
		expect(both[3].cargo).toBeUndefined();
		expect(both[3].lower?.cargo).toBeUndefined();
		const packed = at(p, 71).sockets[3];
		expect(packed.cargo?.column).toBe(3);
		expect(packed.lower?.cargo?.column).toBe(4);
		const result = p.receipt.marks.find((m) => m.key === 1 && m.slip)!;
		expect(p.moduleTrace!.worker(result)).toBe(3);
		expect(p.moduleTrace!.isLower(result)).toBe(true);
		expect(result.text).toContain('Lower · CPU 2');
		const lone = at(p, 660).sockets;
		expect(lone[2].transfer?.column).toBe(0);
		expect(lone[2].lower?.transfer).toBeUndefined();
		expect(lone[3].lower?.phase).toBe(0);
	});

	it('shows one handoff on entry to the queue and attributes both stages to the correct machines', () => {
		const p = new Playback(third, linked);
		const job = p.receipt.marks.filter((m) => m.key === 0 && m.request);
		expect(job.map((m) => p.moduleTrace!.worker(m))).toEqual([undefined, 2, 3, 3, 3, 3]);
		expect(at(p, 39).sockets[2].signal).toBe(0);
		const handoff = at(p, 40);
		expect(handoff.sockets[2].signal).toBe(1);
		expect(handoff.sockets[3].queued).toBe(1);
		expect(handoff.sockets[2].transfer).toMatchObject({ column: 0, waiting: true });
		expect(handoff.sockets[3].parcels).toEqual([]);
		const done = p.pace.simulatedAt(handoff.sockets[2].transfer!.end);
		expect(at(p, done).sockets[2].transfer).toBeUndefined();
		expect(at(p, done).sockets[3].parcels).toEqual([0]);
		// The receiving stack starts on the same bed as the handoff.
		// It never disappears into a second inlet lift.
		const receiver = at(p, done).sockets[3];
		expect(inletRise(receiver, 0, 0, p.pace.screenAt(done))).toBe(0);
		expect(at(p, 72).sockets[2].transfer?.column).toBe(1);
		expect(at(p, 72).sockets[3].cargo).toMatchObject({ column: 0, from: -0.5 });
		expect(at(p, 103).sockets[3].cargo).toMatchObject({ column: 3, to: 0.5 });
		expect(handoff.hosts[2].returning).toBe(true); // a direct package finishes concurrently
		expect(at(p, 72).sockets[3].queued).toBe(1);
		expect(at(p, 40)).toEqual(handoff);
		const dedicated = new Playback(third, [0, 1, ...linked.slice(2)]);
		const parallel = at(dedicated, 40);
		expect(parallel.hosts[2].returning).toBe(false);
		expect(parallel.sockets[2].signal).toBe(1);
		expect(parallel.sockets[3].queued).toBe(0);
		expect(working(parallel)).toEqual([2, 3, 4]);
		expect(parallel.sockets[3].cargo).toBeUndefined();
		expect(parallel.sockets[2].cargo?.column).toBe(1);
		const transfer = parallel.sockets[2].transfer!;
		expect(transfer.waiting).toBeUndefined();
		expect(cargoPosition(transfer, (transfer.start + transfer.end) / 2)).toBe(0.5);
		const arrived = dedicated.pace.simulatedAt(transfer.end);
		expect(at(dedicated, arrived).sockets[3].cargo).toMatchObject({ column: 0, from: 0, to: 0 });
		expect(at(dedicated, 71).sockets[3].cargo).toMatchObject({ column: 3, to: 0.5 });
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
		expect(at(p, 39).sockets[2].cargo).toMatchObject({ column: 0, to: 0 });
		expect(at(p, 39).sockets[3].cargo).toBeUndefined();
		expect(at(p, 8).sockets[2].blocked).toBe(false);
	});
});
