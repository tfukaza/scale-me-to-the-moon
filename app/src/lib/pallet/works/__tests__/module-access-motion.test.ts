import { expect, it } from 'vitest';
import { campaign } from '../course';
import { fittingPose, fittings } from '../module-fittings';
import { cargoPosition, ModuleTrace } from '../module-trace';
import { platformsFor } from '../platform';
import { Playback } from '../playback';
import { departure, ReplayPace } from '../replay-pace';
import type { Mark, Receipt } from '../types';

const shift = campaign.find((s) => s.key === 'kits/knowledge-assistant/2')!;
const [host] = platformsFor(shift.card);
const direct = [1, 1, 2, 1, 1, 1, 1, 1, 1];
const mirrored = [1, 0, 2, 1, 1, 1, 1, 2, 2];
const missOnly = [1, 0, 2, 1, 1, 1, 1, 2, 1];

it('moves just the request between the actual bays in either orientation, then prints the answer', () => {
	for (const pins of [direct, mirrored]) {
		const p = new Playback(shift, pins);
		const trace = p.moduleTrace!;
		const work = p.receipt.marks.find((m) => m.accessPath?.next)!;
		const reply = p.receipt.marks.find((m) => m.key === work.key && m.stage === 'Result')!;
		const [first, second] = pins[8] === 1 ? [1, 7] : [7, 1];
		const start = p.pace.screenAt(work.at);
		const end = p.pace.screenAt(work.until!);
		let last = -0.5;
		let crossing = false;
		for (let step = 0; step < 40; step++) {
			const screen = start + ((end - start) * step) / 40;
			const frame = trace.at(p.pace.simulatedAt(screen));
			const a = frame.sockets[first];
			const b = frame.sockets[second];
			const packets = [a.cargo, a.transfer, b.cargo, b.transfer].filter((x) => !!x);
			expect(packets).toHaveLength(1);
			expect(packets[0].column).toBe(work.stockKey! % 3);
			const position = cargoPosition(packets[0], screen) + Number(!!b.cargo);
			expect(position).toBeGreaterThanOrEqual(last);
			last = position;
			if (a.transfer) {
				crossing = true;
				expect(a.signal).toBeGreaterThan(0);
				expect(b.phase).toBeGreaterThan(0);
			}
			expect(frame.hosts[host.pad].returning).toBe(false);
		}
		expect(crossing).toBe(true);
		expect(last).toBeGreaterThan(1);
		expect(trace.at(work.until!).hosts[host.pad].working).toBe(false);
		expect(trace.at(departure(reply)).hosts[host.pad].returning).toBe(true);
		expect(trace.at(reply.at).hosts[host.pad].returning).toBe(false);
	}
});

it('stops a refused request at the Filter and lets a cached hit skip the same Filter when placed last', () => {
	const safe = new Playback(shift, direct);
	const work = safe.receipt.marks.find((m) => m.accessPath?.refused)!;
	const refusal = safe.receipt.marks.find((m) => m.key === work.key && m.from === host.pad && m.slip)!;
	const trace = safe.moduleTrace!;
	expect(trace.at(work.at).sockets[1].blocked).toBe(false);
	const blocked = trace.at(work.until! - 0.01);
	expect(blocked.sockets[1]).toMatchObject({ blocked: true, cargo: { to: 0 }, signal: 0 });
	expect(blocked.sockets[1].transfer).toBeUndefined();
	expect(blocked.sockets[7]).toMatchObject({ phase: 0, blocked: false });
	expect(trace.at(work.until!).sockets[1].blocked).toBe(false);
	expect(trace.at(departure(refusal)).hosts[host.pad].returning).toBe(true);
	expect(trace.at(work.until! - 0.01)).toEqual(blocked);

	const unsafe = new Playback(shift, missOnly);
	const hit = unsafe.receipt.marks.find((m) => m.key === work.key && m.accessPath)!;
	const bypass = unsafe.moduleTrace!.at(hit.until! - 0.01);
	expect(bypass.sockets[1]).toMatchObject({ blocked: false, cargo: { to: 0.5 }, signal: 0 });
	expect(bypass.sockets[7].phase).toBe(0);
	const leak = unsafe.receipt.marks.find((m) => m.key === work.key && m.slip)!;
	expect(leak.op).toBe('drop');
	expect(unsafe.moduleTrace!.at(departure(leak)).hosts[host.pad].returning).toBe(true);
});

it('shows one allowed handoff after the refusal without shortening the opening or the refusal', () => {
	for (const pins of [direct, mirrored]) {
		const { pace, receipt, moduleTrace } = new Playback(shift, pins);
		const span = (start: number, end: number) => pace.screenAt(end) - pace.screenAt(start);
		expect(span(104, 144)).toBeCloseTo(3200);
		expect(span(3215, 3243)).toBeCloseTo(2240);
		const allowed = receipt.marks.find((m) => m.at === 3311 && m.accessPath?.next)!;
		expect(allowed.accessPath).toMatchObject({ first: 'filter', next: 'clone', refused: false });
		const [scan, lookup] = allowed.localWork!;
		expect(span(departure(allowed), scan.start)).toBeCloseTo(320);
		expect(span(scan.start, scan.end)).toBeCloseTo(1600);
		expect(span(lookup.start, lookup.end)).toBeCloseTo(1600);
		const slot = pins[8] === 1 ? 1 : 7;
		const crossing = pace.simulatedAt(pace.screenAt(scan.end) + 200);
		expect(moduleTrace!.at(crossing).sockets[slot].transfer).toBeDefined();
		expect(pace.compressed(3425)).toBe(true);
		expect(pace.length).toBeLessThanOrEqual(24000.00001);
	}
	// A saved hit skipping the Filter was never refused.
	expect(new Playback(shift, missOnly).pace.compressed(3311)).toBe(true);
});

it('keeps independent lookups in their own chambers and a bare platform idle', () => {
	const split = new Playback(shift, [1, 1, 2, 1, 1, 1, 1, 1, 0]);
	const visited = new Set<string>();
	for (const m of split.receipt.marks) {
		if (!m.accessPath) continue;
		const { first } = m.accessPath;
		visited.add(first);
		const { sockets } = split.moduleTrace!.at(m.until! - 0.01);
		const active = first === 'filter' ? 1 : 7;
		expect(sockets[active].cargo?.column).toBe(m.stockKey! % 3);
		expect(sockets[active].transfer).toBeUndefined();
		expect(sockets[first === 'filter' ? 7 : 1].phase).toBe(0);
	}
	expect(visited).toEqual(new Set(['filter', 'clone']));
	const bare = new Playback(shift, [1, 2, 2, 1, 1, 1, 1, 0, 0]);
	const work = bare.receipt.marks.find((m) => m.op === 'work' && m.pad === host.pad)!;
	expect(work.accessPath).toBeUndefined();
	expect(bare.moduleTrace!.at(work.at + 1).hosts[host.pad].working).toBe(false);
});

it('rejects a miss in the receiving Filter without affecting an immediately following hit', () => {
	const base: Mark = { key: 90, pad: host.pad, op: 'work', at: 4, until: 60, stockKey: 11, text: '' };
	const probe = { depart: 24, returned: 40 };
	const receipt: Receipt = {
		duration: 100,
		checks: [],
		marks: [
			{ ...base, accessPath: { first: 'clone', next: 'filter', refused: true, probe } },
			{ ...base, at: 60, until: 100, key: 91, stockKey: 12, accessPath: { first: 'clone', refused: false } },
		],
	};
	const trace = new ModuleTrace(shift.card, receipt, missOnly, new ReplayPace(receipt));
	expect(trace.at(23.99).sockets[1].phase).toBe(5);
	for (const t of [probe.depart, 32, probe.returned - 0.01]) {
		const frame = trace.at(t);
		expect(frame.sockets[1]).toMatchObject({ phase: 0, signal: 0, cargo: { column: 2, from: 0, to: 0 } });
		expect(frame.sockets[1].transfer).toBeUndefined();
		expect(frame.sockets[7].phase).toBe(0);
	}
	expect(trace.at(probe.returned).sockets[1].transfer?.column).toBe(2);
	expect(trace.at(59).sockets[7]).toMatchObject({ cargo: { column: 2, from: 0, to: 0 }, blocked: true });
	expect(trace.at(60).sockets[7]).toMatchObject({ blocked: false, phase: 0 });
	expect(trace.at(60).sockets[1].cargo?.column).toBe(0);
});

it('fits the access selector to the Filter and gives the Clone a separate saved-hit exit', () => {
	const [clone, filter] = host.bays;
	for (const [pin, mask] of [15, 10, 0].entries()) {
		const pins = [...missOnly];
		pins[0] = pin;
		const plate = fittings(shift.card, host, filter, 'filter', pins, true);
		expect(fittingPose(plate, 0, false)).toBe(mask);
		expect(plate.outputs).toEqual(['reply']);
		const copies = fittings(shift.card, host, clone, 'clone', pins, false);
		expect(copies.outputs).toEqual(['peer', 'reply']);
		expect(fittingPose(copies, 3, true)).not.toBe(fittingPose(copies, 0, true));
	}
});

it('waits for the real miss before activating a separate Filter, with no transfer across the gap', () => {
	const play = new Playback(shift, [1, 0, 0, 1, 1, 1, 1, 2, 0]);
	const trace = play.moduleTrace!;
	expect(trace.at(3238).sockets[1].phase).toBeGreaterThan(0);
	for (const t of [3239, 3248, 3250.999]) {
		const f = trace.at(t);
		expect(f.sockets[1].phase).toBe(0);
		expect(f.sockets[7]).toMatchObject({ phase: 0, blocked: false });
		expect(f.sockets[1].transfer).toBeUndefined();
	}
	expect(trace.at(3251).sockets[7].phase).toBe(1);
	expect(trace.at(3269).sockets[7].blocked).toBe(true);
	expect(trace.at(3271).sockets[7].phase).toBe(0);
	expect(trace.at(3248).sockets[7].blocked).toBe(false);
});

it('hands the tray between adjacent motors on the actual CPU boundary', () => {
	const p = new Playback(shift, direct);
	const motion = p.moduleTrace!;
	for (const t of [3312, 3328, 3330.999]) {
		const frame = motion.at(t);
		expect(frame.sockets[1].phase).toBeGreaterThan(0);
		expect(frame.sockets[7].phase).toBe(0);
	}
	expect(motion.at(3331).sockets[1].transfer).toBeDefined();
	expect(motion.at(3331).sockets[7].phase).toBe(1);
	expect(motion.at(3351).sockets[7].phase).toBe(0);
});
