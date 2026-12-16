import { expect, it } from 'vitest';
import { extras, juniorKits } from '../catalog';
import { juniorLine } from '../junior-line';
import { Playback, evidence } from '../playback';
import { readFilter, platformsFor } from '../platform';

const landing = juniorKits.find((s) => s.key === 'kits/celebrity/2')!;
const growth = extras.get(landing)!;
const indexed = [2, 1, 2, 0, 1, 1, 0]; // slot 1 is Clone, slot 6 is Filter
const directFirst = [...indexed, 0, 2];
const boxFirst = [...indexed, 2, 0];
const board = juniorLine.cards.find((c) => c.id === landing.card.id && c.goal === 2)!;

it('shows the actual intermediate tray, including the wait before the next reader gets the database', () => {
	const run = new Playback(landing, directFirst);
	const stops = run.receipt.stops!.map((i) => run.receipt.marks[i]);
	const first = stops.find((m) => m.handoff)!;
	expect(first.at).toBe(824.5);
	expect(first.order?.actual.map((p) => [p.key, p.via])).toEqual([[9, 'primary']]);
	expect(first.request?.order.actual).toEqual([]);
	const result = stops.find((m) => m.slip)!;
	expect(result.request).toBe(first.request);
	expect(result.at).toBe(908.5);
	expect(result.order?.actual.slice(0, 2).map((p) => p.key)).toEqual([10, 9]);
	expect(result.readVia).toBe('clone');
	const db = run.receipt.marks.filter((m) => m.pad === 4 && m.op === 'read' && m.key === 0 && m.at < result.at);
	expect(db.every((m) => m.request === first.request)).toBe(true);
	expect(db.map((m) => [m.at, m.until, m.readVia])).toEqual([
		[810, 820, 'filter'],
		[890, 900, 'clone'],
	]);
	run.seek(first.at);
	expect(run.box).toBe(first);
	expect(run.liftReply).toBeUndefined();
	expect(run.modules?.sockets[6].transfer?.column).toBe(0);
	expect(run.modules?.sockets[1].phase).toBe(0);
	run.seek(905);
	expect(run.modules?.sockets[1].signal).toBeGreaterThan(0);
	expect(run.modules?.sockets[6].signal).toBe(0);
	run.seek(result.at);
	expect(run.liftReply).toBe(result);
	run.seek(first.at);
	expect(run.box).toBe(first);
	expect(run.liftReply).toBeUndefined();
	expect(run.passed).toBe(true);
});

it('lets a full tray bypass a source without inspecting the expected IDs', () => {
	const run = new Playback(landing, boxFirst);
	const r = run.receipt;
	expect(r.checks[0].value).toBe(66.67);
	expect(r.review?.note).toContain('80 DB lookups');
	const full = r.marks.filter((m) => m.handoff?.full);
	expect(full).toHaveLength(16);
	expect(full[0].order?.actual).toHaveLength(10);
	expect(full[0].order?.actual.map((p) => p.key)).not.toContain(11);
	expect(full[0].text).toBe('Crew 1 · Clone → Reply · full tray');
	expect(r.marks[run.problem].readVia).toBe('clone');
	expect(r.marks.filter((m) => m.slip && !m.slip.complete)).toHaveLength(16);
	expect(evidence(r.marks[run.problem])).toBe('Crew 1 · Missing #11 · Full tray skipped Filter');
	expect(r.marks[run.problem].text.match(/full tray skipped/gi)).toHaveLength(1);
	const flip = [2, 2, 2, 0, 1, 1, 2, 0, 2];
	expect(landing.measure(flip)).toEqual(r);
	const changed = {
		...board,
		id: 'repair-log',
		title: 'Shift report',
		sockets: board.sockets.map((s) => ({ ...s, title: '?' })),
	};
	expect(juniorLine.run(changed, boxFirst, 7143)).toEqual(juniorLine.run(board, boxFirst, 7143));
});

it('lights only the skipped reader at Finish and Trace, including a mirrored build', () => {
	for (const [pins, filter] of [
		[boxFirst, 6],
		[[2, 2, 2, 0, 1, 1, 2, 0, 2], 1],
	] as const) {
		const play = new Playback(landing, pins);
		const failure = play.receipt.marks[play.problem];
		expect(failure.at).toBe(4428.5);
		expect(failure.routeFault).toEqual({ kind: 'skipped', pad: 1, source: 'filter' });
		const lit = () => play.modules!.sockets.flatMap((s, i) => (s.blocked ? [i] : []));
		play.seek(play.receipt.duration);
		expect(lit()).toEqual([filter]);
		play.seek(failure.at, play.problem);
		expect(lit()).toEqual([filter]);
		// Scrubbing to the same instant shows concurrent work, not a selected fault.
		play.seek(failure.at);
		expect(lit()).toEqual([]);
	}
});

it('marks a skipped Clone only when its saved box held the missing launch', () => {
	if (board.load.mode !== 'projection') throw Error();
	// Nine direct workshops fill the first tray. The next wave also
	// needs a new launch from the one small workshop saved on write.
	const load = { ...board.load.load, audiences: [16, ...Array(9).fill(256)], writers: [1, 0, 1], burst: 1 };
	const card = { ...board, load: { ...board.load, load } };
	const { marks } = juniorLine.run(card, directFirst, 7143);
	const deliveries = marks.filter((m) => m.slip);
	const full = marks.filter((m) => m.handoff?.full);
	expect(full).toHaveLength(6);
	for (const tray of full) {
		expect(tray.text).toContain('Filter → Reply');
		expect(deliveries.find((m) => m.request === tray.request)?.readVia).toBe('filter');
	}
	expect(deliveries.filter((m) => m.slip?.complete)).toHaveLength(2);
	for (const m of deliveries) {
		if (m.slip?.complete) expect(m.routeFault).toBeUndefined();
		else {
			expect(m.routeFault).toEqual({ kind: 'skipped', pad: 1, source: 'clone' });
			expect(evidence(m)).toContain('Missing #12 · Full tray skipped Clone');
		}
	}
});

it('does not blame a bypassed Filter that was configured to read no workshops', () => {
	const { marks } = landing.measure([2, 1, 4, 0, 1, 1, 0, 2, 0]);
	const full = marks.find((m) => m.handoff?.full)!;
	const reply = marks.find((m) => m.slip && m.request === full.request)!;
	expect(reply.text).toContain('No copy or workshop lookup');
	expect(reply.routeFault).toBeUndefined();
	expect(evidence(reply)).not.toContain('skipped');
});

it('keeps a loop, an empty destination and a loose return from running lookups', () => {
	for (const [pins, reason] of [
		[[...indexed, 2, 2], 'Loop'],
		[[...indexed, 2, 1], 'disconnected'],
		[[...indexed.slice(0, 6), 1, 2, 0], 'empty bay'],
	] as const) {
		const play = new Playback(landing, pins);
		expect(play.passed).toBe(false);
		const failure = play.receipt.marks[play.problem];
		expect(evidence(failure)).toContain(reason);
		expect(play.receipt.review?.note).toContain('0 DB lookups');
		expect(play.receipt.marks.some((m) => m.handoff || m.readVia)).toBe(false);
		expect(play.receipt.marks.filter((m) => m.slip)).toHaveLength(48);
		play.seek(play.receipt.duration);
		expect(play.modules!.sockets[failure.routeFault!.output!].blocked).toBe(true);
	}
	const [host] = platformsFor(landing.card);
	expect(readFilter(host, directFirst)).toBe('ready');
	expect(readFilter(host, [...indexed, 2, 2])).toBe('unwired');
});

it('coalesces identical tools at the returning socket without fabricating a transfer', () => {
	for (const [cables, slot] of [
		[[2, 0], 6],
		[[0, 2], 1],
	] as const) {
		const run = new Playback(landing, [2, 2, 2, 0, 1, 1, 0, ...cables]);
		expect(run.receipt.review?.note).toContain('48 DB lookups');
		expect(run.receipt.marks.some((m) => m.handoff)).toBe(false);
		run.seek(810);
		expect(run.modules!.sockets[slot].phase).toBeGreaterThan(0);
	}
});

it('keeps every opening handoff visible and never swaps a sampled parcel in mid-flight', () => {
	const run = new Playback(landing, directFirst);
	const { pace, moduleTrace } = run;
	const drops = run.receipt.marks.filter((m) => m.handoff);
	expect(drops).toHaveLength(48);
	expect(pace.length).toBeLessThanOrEqual(24000.01);
	let seen = 0;
	for (const [n, mark] of drops.entries()) {
		const start = pace.screenAt(mark.at);
		const parcel = moduleTrace!.at(mark.at).sockets[6].transfer;
		if (n < 8) {
			expect(parcel?.start).toBeCloseTo(start);
			expect(parcel!.end - parcel!.start).toBeCloseTo(400);
		}
		if (!parcel || parcel.start !== start) continue;
		seen++;
		for (let t = parcel.start + 20; t < parcel.end; t += 25) {
			expect(moduleTrace!.at(pace.simulatedAt(t)).sockets[6].transfer).toBe(parcel);
		}
	}
	expect(seen).toBeGreaterThan(8);
});

it('gives each cold reader and the first warm tray visible time without stretching the whole queue', () => {
	const { pace } = new Playback(landing, [2, 1, 2, 2, 1, 1, 0, 0, 0]);
	const time = (a: number, b: number) => pace.screenAt(b) - pace.screenAt(a);
	for (const at of [810, 890, 1704, 1710]) expect(time(at, at + 10)).toBeGreaterThan(500);
	expect(time(820, 890)).toBeLessThan(time(810, 820));
	expect(pace.length).toBeLessThanOrEqual(24000.00001);
});

it('counts only the last parallel branch toward the delay and never invents a hit query', () => {
	const { marks } = growth.measure([2, 1, 2, 2, 1, 1, 0, 0, 0]);
	const late = marks.find((m) => m.slip?.late)!;
	expect(late.diagnosis).toEqual({ pad: 4, summary: 'Crew 6 · DB wait 159 ms · 8.5 ms late' });
	const queries = marks.filter((m) => m.request === late.request && m.pad === 4);
	expect(queries.map((m) => [m.readVia, m.text])).toEqual([
		['clone', 'Crew 6 · DB read 10 ms · Wait 49 ms'],
		['filter', 'Crew 6 · DB read 20 ms · Wait 159 ms'],
	]);
	const warm = marks.find((m) => m.slip && m.request?.at === 1700)!;
	expect(warm).toMatchObject({ at: 1728.5, readProbe: { depart: 1704.5, returned: 1714.5 } });
	expect(marks.filter((m) => m.request === warm.request && m.pad === 4).map((m) => m.readVia)).toEqual(['clone']);
});

it('retains a meaningful choice between the two orders as the workload grows', () => {
	const purge = (pins: number[]) => pins.map((pin, i) => (i === 3 ? 2 : pin));
	expect(growth.measure(purge(directFirst)).checks[0].value).toBe(90.48);
	expect(growth.measure(purge(boxFirst)).checks[0].value).toBe(95.24);
});

it('keeps measured first-stage work when a scan holds the second lookup past closing', () => {
	const run = new Playback(landing, [4, 1, 2, 0, 1, 0, 0, 0, 2]);
	const marks = run.receipt.marks;
	expect(marks.some((m) => m.pad === 4 && m.op === 'read' && !m.readVia)).toBe(false);
	const returned = new Set(marks.filter((m) => m.slip).map((m) => m.request));
	const partial = marks.filter((m) => m.handoff && !returned.has(m.request));
	expect(partial.length).toBeGreaterThan(0);
	const lookups = new Set(marks.filter((m) => m.pad === 4 && m.readVia === 'filter').map((m) => m.request));
	expect(partial.every((m) => m.request && lookups.has(m.request))).toBe(true);
	expect(partial.every((m) => m.at <= run.receipt.duration && m.handoff?.source === 'filter')).toBe(true);
	expect(run.boxes.length).toBe(returned.size);
	expect(run.passed).toBe(false);
});

it('keeps one identity per crew visit through a shared query and separates later visits', () => {
	const { marks } = landing.measure([...indexed, 0, 0]);
	const db = marks.filter((m) => m.pad === 4 && m.readVia === 'both');
	expect(db).toHaveLength(48);
	const deliveries = new Set(marks.filter((m) => m.slip).map((m) => m.request));
	expect(new Set(db.map((m) => m.request)).size).toBe(deliveries.size);
	expect(db.every((m) => m.request && deliveries.has(m.request))).toBe(true);
});

it('distinguishes a running scan from its queued peer when the parallel visit never returns', () => {
	const run = new Playback(landing, [4, 1, 2, 2, 1, 0, 0, 0, 0]);
	const { marks, checks, duration } = run.receipt;
	expect(checks.map((c) => c.value)).toEqual([0, 288, 2570, 0]);
	expect(run.boxes).toHaveLength(8);
	const sql = marks.filter((m) => m.pad === 4 && (m.op === 'read' || m.op === 'wait'));
	expect(sql.every((m) => !!m.readVia && !!m.request)).toBe(true);
	const pending = marks.filter((m) => m.at === duration && m.stage === 'Held');
	expect(pending).toHaveLength(40);
	const scan = pending.find((m) => m.key === 4 && m.request?.at === 1700)!;
	expect(scan.diagnosis).toEqual({ pad: 4, summary: 'Crew 5 · Clone reading · Filter queued' });
	const visit = sql.filter((m) => m.request === scan.request);
	expect(visit.map((m) => [m.op, m.readVia, m.at, m.until])).toEqual([
		['wait', 'clone', 1710.5, 5690],
		['wait', 'filter', 1720.5, 6000],
		['read', 'clone', 5690, 6000],
	]);
	expect(run.flights.legs.filter((f) => f.mark.request === scan.request).map((f) => [f.start, f.end])).toEqual([
		[1706.5, 1710.5], [1716.5, 1720.5],
	]);
	const first = pending.find((m) => m.key === 0 && m.request?.at === 1700)!;
	expect(sql.find((m) => m.request === first.request && m.op === 'read')).toMatchObject({
		at: 4090, until: 4490, readVia: 'clone',
	});
	expect(pending.every((m) => !m.slip && !m.order)).toBe(true);
	run.seek(5999);
	expect(run.modules!.sockets[1].phase).toBeGreaterThan(0);
	expect(run.modules!.sockets[1].cargo).toMatchObject({ column: 1, to: 0 });
	expect(run.modules!.sockets[6].cargo).toBeUndefined();
	expect(run.modules!.sockets[6].phase).toBe(0);
	expect(run.stations[4].waiting.filter((m) => m.request === scan.request)).toEqual([visit[1]]);
	const beforeClose = run.modules!.sockets[1];
	run.seek(duration);
	expect(run.modules!.sockets[1]).toMatchObject({ phase: 5, motor: beforeClose.motor, signal: 0 });
	expect(run.modules!.sockets[1].cargo).toMatchObject({ column: 1, from: 0, to: 0 });
	expect(run.modules!.sockets[6].cargo).toBeUndefined();
	expect(run.modules!.hosts[1].returning).toBe(false);

	// If the same scan frees its lane at close it must leave the
	// reader, even when there is still no time for a reply.
	const finished = new Playback({
		...landing,
		measure: () => ({
			...run.receipt,
			marks: marks.map((m) => m === visit[2] ? { ...m, stage: undefined } : m),
		}),
	}, run.pins);
	finished.seek(duration - 0.01);
	expect(finished.modules!.sockets[1].cargo).toMatchObject({ column: 1, to: 0 });
	finished.seek(duration);
	expect(finished.modules!.sockets[1].cargo).toBeUndefined();
	expect(finished.modules!.sockets[1].phase).toBe(0);
	run.seek(5689);
	expect(run.stations[4].waiting.filter((m) => m.request === scan.request)).toEqual(visit.slice(0, 2));
});

it('can explain an overload before the first delivery without making a shipping slip', () => {
	if (board.load.mode !== 'projection') throw Error();
	const earlyClose = { ...board, load: { ...board.load, duration: 1000 } };
	const run = juniorLine.run(earlyClose, [4, 1, 2, 2, 1, 0, 0, 0, 0], 7143);
	expect(run.marks.some((m) => m.slip)).toBe(false);
	expect(run.checks[0].value).toBe(0);
	expect(run.marks[run.checks[0].focus!]).toMatchObject({
		at: 1000,
		stage: 'Held',
		request: { at: 800, recipient: 'Crew 1' },
		diagnosis: { pad: 4, summary: 'Crew 1 · Clone reading · Filter queued' },
	});
});
