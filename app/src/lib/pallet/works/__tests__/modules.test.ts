import { describe, expect, it } from 'vitest';
import { piece } from '../../../game/resources/order';
import { extras, kitShifts, urlFor } from '../catalog';
import { lateSearch, platform } from '../kit-platform';
import { runModules, type ModuleCard } from '../modules';
import { passes, Playback } from '../playback';

const main = kitShifts.find((s) => s.key === 'kits/night/1')!;
const lab = extras.get(main)!;
const vertical = [1, 0, 2, 2, 1, 0];
const horizontal = [1, 2, 2, 0, 1, 2];
const sample = (pins: number[]) => new Playback(lab, pins);
const totals = (pins: number[]) => lab.measure(pins).checks.map((c) => c.value);
const returns = (pins: number[]) => lab.measure(pins).marks.filter((m) => m.slip);

describe('CPU modules', () => {
	it('keeps the two fixed counters and the optional programmable platform independent', () => {
		expect(urlFor(lab)).toBe('?chapter=night&goal=1&extra=1&mode=kits');
		expect(main.card.sockets).toHaveLength(5);
		expect(lab.card.sockets).toHaveLength(6);
		expect(sample(vertical).passed).toBe(false);
		expect(sample(horizontal).passed).toBe(true);
		for (const seed of [4919, 7143]) {
			const renamed = {
				...platform,
				id: 'other',
				goal: 92,
				title: 'Another warehouse',
				brief: '',
				lesson: '',
				sockets: platform.sockets.map((s) => ({ ...s, title: '', help: '', options: s.options.map(() => '?') })),
				pads: platform.pads.map((p) => ({ ...p, name: '?' })),
			};
			expect(runModules(renamed, horizontal, seed)).toEqual(lab.measure(horizontal, seed));
			const tightened = runModules(
				{ ...platform, goals: [['lease', 'Smaller lease', 2, true]] },
				horizontal,
				seed,
			);
			expect(tightened.marks).toEqual(lab.measure(horizontal, seed).marks);
			expect(tightened.checks.every(passes)).toBe(false);
		}
	});

	it('distinguishes a queued job from an incompatible host and a host outside the route', () => {
		expect(totals([1, 0, 2, 0, 1, 0])).toEqual([4, 1, 2]);
		expect(totals(vertical)).toEqual([6, 1, 3]);
		expect(totals([1, 2, 2, 2, 1, 0])).toEqual([4, 1, 3]);
		expect(totals(horizontal)).toEqual([6, 2, 3]);
		expect(totals([2, 2, 1, 2, 1, 2])).toEqual([6, 2, 4]);
		const response = (pins: number[]) => {
			const p = sample(pins);
			return p.receipt.marks[p.resultBox];
		};
		expect(response([1, 0, 2, 0, 1, 0])).toMatchObject({ at: 112, slip: { complete: true, late: true } });
		expect(response(vertical)).toMatchObject({ at: 328, stage: 'Blocked', request: { at: 320, address: '2' } });
		expect(response([1, 2, 2, 2, 1, 0]).text).toContain('B has no Assembler');
		expect(response([2, 2, 1, 2, 1, 2])).toBeUndefined();
	});

	it('keeps both simultaneous reservations and their queued successors on their actual sockets', () => {
		const { marks } = lab.measure(vertical);
		const rush = marks.filter((m) => m.pad === 2 && m.at < 80);
		expect(rush.map((m) => [m.key, m.stage, m.cpu, m.at, m.until])).toEqual([
			[2, 'Processing', 0, 8, 40],
			[3, 'Processing', 1, 8, 40],
			[4, 'Queued', 0, 8, 40],
			[5, 'Queued', 1, 8, 40],
			[4, 'Processing', 0, 40, 72],
			[5, 'Processing', 1, 40, 72],
		]);
		expect(marks.every((m) => m.cpu === undefined || m.stage === 'Queued' || m.stage === 'Processing')).toBe(true);
	});

	it('preserves empty bays and records the live destination on each side of maintenance', () => {
		const { marks } = lab.measure([1, 2, 0, 2, 1, 2]);
		const a = marks.filter((m) => m.pad === 2 && m.cpu !== undefined);
		expect(a.length).toBeGreaterThan(0);
		expect(a.every((m) => m.cpu === 1)).toBe(true);
		const dispatches = marks.filter((m) => m.stage === 'Incoming' && m.pad === 1);
		expect(dispatches.map((m) => m.routeTo)).toEqual([3, 3, 2, 3, 2, 3, 3, 2]);
		for (const dispatch of dispatches) {
			expect(marks.find((m) => m.key === dispatch.key && m.stage === 'Processing')?.pad).toBe(dispatch.routeTo);
		}
	});

	it('distinguishes no route from a live but incompatible host without inventing CPU work', () => {
		const blocked = lab.measure(vertical).marks.filter((m) => m.key === 6);
		expect(blocked.map((m) => m.stage)).toEqual(['Incoming', 'Blocked']);
		expect(blocked[0].routeTo).toBeUndefined();
		const incompatible = lab.measure([1, 2, 2, 2, 1, 0]).marks.filter((m) => m.key === 6);
		expect(incompatible[0]).toMatchObject({ at: 324, pad: 1, stage: 'Incoming', routeTo: 3 });
		expect(incompatible[1]).toMatchObject({ at: 328, pad: 3, op: 'drop' });
		expect(incompatible.slice(1).every((m) => m.routeTo === undefined)).toBe(true);
		expect([...blocked, ...incompatible].every((m) => m.cpu === undefined)).toBe(true);
	});

	it('moves the same total capacity into separate failure domains', () => {
		const local = returns(vertical);
		const split = returns(horizontal);
		expect(local.map((m) => m.at)).toEqual([48, 48, 48, 80, 80, 80, 328, 668]);
		expect(split.map((m) => m.at)).toEqual([48, 48, 48, 80, 80, 80, 368, 668]);
		expect(split.map((m) => m.request)).toEqual(local.map((m) => m.request));
		expect(split.slice(0, 6).map((m) => m.order?.actual)).toEqual(local.slice(0, 6).map((m) => m.order?.actual));
		expect(split[0].request?.order.actual).toEqual([piece(0, 'X')]);
		expect(split[0].order?.actual).toEqual([piece(3, 1), piece(3, 3)]);
		expect(split[6].request?.order.actual).toEqual([]);
		expect(split[6].input?.order.actual).toEqual([piece(3, 2)]);
		expect(split[6].order?.actual).toEqual([piece(0, 'Y'), piece(4, 'T')]);
		expect(split[6].text).toContain('A down · B');
		expect(split[7].text).toContain('B down · A');
		const v = sample(horizontal);
		for (const i of [...v.boxes].reverse()) {
			const m = v.receipt.marks[i];
			v.seek(m.at, i);
			expect(v.box).toBe(m);
		}
	});

	it('makes every switch consequential and accepts symmetric placements, paid capacity and real handoffs', () => {
		const wins: string[] = [];
		const changes = new Set<number>();
		for (let i = 0; i < 729; i++) {
			const pins = Array.from({ length: 6 }, (_, j) => Math.floor(i / 3 ** j) % 3);
			const initial = lab.measure(pins, 7143);
			expect(lab.measure(pins, 4919).checks).toEqual(initial.checks);
			if (!initial.checks.every(passes)) continue;
			wins.push(pins.join(''));
			expect(initial.marks.filter((m) => m.slip)).toHaveLength(8);
			expect(initial.marks.every((m) => !m.slip || (m.slip.complete && !m.slip.late))).toBe(true);
			for (const [j, part] of pins.entries()) {
				const edit = pins.slice();
				edit[j] = (part + 1) % 3;
				if (!lab.measure(edit).checks.every(passes)) changes.add(j);
			}
		}
		expect(wins).toHaveLength(8);
		expect(new Set(wins.map((w) => w.slice(0, 2)))).toEqual(new Set(['02', '12']));
		expect(changes.size).toBe(6);
	});

	it('filters a directory by team and joins contact cards to office and extension records', () => {
		const team = piece(5, 'Payroll'),
			office = piece(0, 7, 2),
			extension = piece(1, 7),
			other = piece(0, 5);
		const card = piece(4, 'Ann');
		const directory: ModuleCard = {
			...platform,
			masters: [team, office, extension, other],
			rows: [
				{ id: card, refs: [team, office, extension] },
				{ id: piece(4, 'Lee'), refs: [other] },
			],
			visits: [
				{ at: 0, subject: 'Blueprint', stamp: team, expect: [card] },
				{ at: 320, subject: 'Package', key: 'Ann', expect: [team, office, extension] },
			],
			goals: [
				['normal', 'Found', 1],
				['outage', 'Complete', 1],
			],
		};
		const run = (c: ModuleCard) => runModules(c, horizontal, 4919);
		const good = run(directory);
		expect(good.checks.every(passes)).toBe(true);
		expect(good.marks.findLast((m) => m.slip)?.order?.actual).toEqual([team, office, extension]);
		const bad = run({ ...directory, masters: [team, office, other] });
		expect(bad.checks.map((c) => c.value)).toEqual([1, 0]);
		expect(bad.marks.findLast((m) => m.slip)?.order?.actual).toEqual([team, office]);
		const forged = run({ ...directory, visits: directory.visits.map((v) => ({ ...v, expect: [other] })) });
		expect(forged.checks.map((c) => c.value)).toEqual([0, 0]);
		const observed = (r: typeof good) =>
			r.marks.filter((m) => m.slip).map((m) => [m.at, m.request, m.input, m.order?.actual]);
		expect(observed(forged)).toEqual(observed(good));
	});
});

it('shows the current route and queued stamp when stepping within an order', () => {
	const p = sample(horizontal);
	const visit = (at: number, stage: string, token: string) => {
		const i = p.receipt.marks.findIndex((m) => m.at === at && m.stage === stage && m.text.includes(token));
		expect(i).toBeGreaterThanOrEqual(0);
		p.seek(at, i);
		expect(p.box).toBe(p.receipt.marks[i]);
		return p.box!;
	};
	const admission = visit(324, 'Incoming', 'Send to B');
	expect(admission.request).toMatchObject({ address: '2', at: 320 });
	expect(admission.order?.actual).toEqual([]);
	expect(visit(328, 'Processing', 'Assembler').request).toBe(admission.request);
	const handoff = visit(364, 'Result', 'Assembler');
	expect(handoff.order?.actual).toEqual([piece(0, 'Y'), piece(4, 'T')]);
	const waiting = visit(8, 'Queued', 'Filter');
	expect(waiting.order?.actual).toEqual([piece(0, 'Y')]);
	expect(visit(4, 'Incoming', 'Nose cone Y').request).toBe(waiting.request);
	expect(p.boxes).toHaveLength(8);
});

it('a zero-result search must reach a filter and get an answer', () => {
	const c: ModuleCard = {
		...platform,
		visits: [{ at: 0, subject: 'Blueprint', stamp: piece(0, 'absent'), expect: [] }],
		goals: [['normal', 'Answered', 1]],
	};
	for (const [worker, done] of [
		[0, false],
		[2, false],
		[1, true],
	] as const) {
		const r = runModules(c, [0, 0, worker, 0, 0, 0], 7143);
		expect(r.checks.every(passes)).toBe(done);
		const reply = r.marks.find((m) => m.slip)!;
		expect(reply.stage).toBe(done ? undefined : 'Blocked');
		expect(reply.slip?.complete).toBe(done);
		expect(reply.order?.actual).toEqual([]);
	}
});

it('does not carry abandoned CPU reservations into recovery', () => {
	const visit = platform.visits[2];
	const c: ModuleCard = {
		...platform,
		outages: [{ pad: 2, start: 10, end: 20 }],
		visits: [visit, visit, visit, { ...visit, at: 20 }],
	};
	const r = runModules(c, [1, 0, 2, 0, 1, 0], 4919);
	const jobs = r.marks.filter((m) => m.slip);
	expect(jobs.map((m) => m.at)).toEqual([18, 18, 18, 68]);
	expect(jobs.slice(0, 3).every((m) => m.stage === 'Blocked')).toBe(true);
	expect(jobs[3].text).toContain('Wait 0 ms · 48 ms');
	expect(r.marks.filter((m) => m.stage === 'Processing').map((m) => [m.at, m.until])).toEqual([
		[8, 10],
		[28, 60],
	]);
});

it('changing just the final request changes which operation needs redundancy', () => {
	const shifted = lateSearch;
	const next = extras.get(kitShifts.find((s) => s.key === 'kits/night/2')!)!;
	expect(next.card).toBe(shifted);
	expect(next.card.sockets).toBe(platform.sockets);
	expect(urlFor(next)).toBe('?chapter=night&goal=2&extra=1&mode=kits');
	expect(next.measure(shifted.start).checks.every(passes)).toBe(false);
	const solutions = [0, 0];
	const counts = [0, 0];
	for (let i = 0; i < 729; i++) {
		const pins = Array.from({ length: 6 }, (_, j) => Math.floor(i / 3 ** j) % 3);
		for (const [j, c] of [platform, shifted].entries()) {
			if (runModules(c, pins, 7143).checks.every(passes)) solutions[j]++;
			if (runModules({ ...c, limit: 1000 }, pins, 4919).checks.every(passes)) counts[j]++;
		}
	}
	expect(solutions).toEqual([8, 6]);
	expect(counts).toEqual([8, 24]);
	const inspected = next.measure([0, 1, 0, 1, 2, 2]).review!.box;
	expect(inspected.at).toBe(668);
	expect(inspected.input?.text).toContain('1 → X · 2 → Y · 3 → X');
	expect(inspected.request?.order.actual).toEqual([piece(0, 'X')]);
	expect(inspected.order?.actual).toEqual([piece(3, 1), piece(3, 3)]);
	const concentrated = [0, 1, 0, 1, 2, 2];
	const spread = [0, 2, 1, 2, 0, 2];
	for (const pins of [concentrated, spread]) {
		const original = lab.measure(pins);
		const changed = runModules(shifted, pins, 7143);
		expect(changed.marks.filter((m) => m.at < 620)).toEqual(original.marks.filter((m) => m.at < 620));
		expect(changed.checks.every(passes)).toBe(true);
		expect(original.checks.every(passes)).toBe(pins === spread);
	}
	expect(runModules(shifted, horizontal, 7143).checks.map((c) => c.value)).toEqual([6, 1, 3]);
});
