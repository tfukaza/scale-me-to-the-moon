import { describe, expect, it } from 'vitest';
import { piece } from '../../../game/resources/order';
import { extras, kitShifts, urlFor } from '../catalog';
import { lateSearch, matchAndAssemble, platform } from '../kit-platform';
import { modulePins, runModules, type ModuleCard } from '../modules';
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
		expect(lab.card.sockets).toHaveLength(12);
		expect(lab.card.sockets.slice(6, 10).map((s) => s.patch)).toEqual([
			{ from: 2, to: 3 },
			{ from: 3, to: 2 },
			{ from: 4, to: 5 },
			{ from: 5, to: 4 },
		]);
		expect(lab.card.sockets.slice(10)).toMatchObject([
			{ floorScale: true, pad: 2, legacyPin: 0 },
			{ floorScale: true, pad: 3, legacyPin: 0 },
		]);
		expect(modulePins(platform.sockets, vertical)).toEqual(platform.start);
		expect(lab.measure(platform.start)).toEqual(lab.measure(vertical));
		const wired = [...vertical, 2, 1, 0, 2];
		expect(modulePins(platform.sockets, wired)).toEqual([...wired, 0, 0]);
		expect(lab.measure(wired)).toEqual(lab.measure([...wired, 0, 0]));
		expect(() => lab.measure([...vertical, 1])).toThrow(RangeError);
		expect(() => lab.measure([...wired, 1])).toThrow(RangeError);
		expect(() => lab.measure([...wired, 0, 2])).toThrow(RangeError);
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
				sockets: platform.sockets.map((s) => ({
					...s,
					title: '',
					help: '',
					options: s.options.map(() => '?'),
				})),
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
		expect(response(vertical)).toMatchObject({
			at: 328,
			stage: 'Blocked',
			request: { at: 320, address: '2' },
		});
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

	it('refuses only the affected input at NGINX if its Router or its leads are missing', () => {
		for (const input of [0, 1]) {
			const object = input ? 'Package' : 'Blueprint';
			for (const mode of [3, 4]) {
				const pins = [...horizontal, 0, 0, 0, 0];
				pins[input] = mode;
				const p = sample(pins);
				expect(p.passed).toBe(false);
				const calls = p.receipt.marks.filter((m) => m.slip);
				expect(calls).toHaveLength(8);
				for (const reply of calls) {
					if (reply.request?.object !== object) {
						expect(reply.slip?.complete).toBe(true);
						continue;
					}
					expect(reply.stage).toBe('Blocked');
					expect(reply.at).toBe(reply.request.at + 8);
					expect(reply.text).toContain(mode === 3 ? 'No ' + object + ' Router' : object + ' Router disconnected');
					expect(p.moduleTrace!.rejectedAt(reply)).toBe(1);
					expect(p.moduleTrace!.worker(reply)).toBeUndefined();
				}
				expect(p.moduleTrace!.at(4).sockets[input]).toMatchObject({
					blocked: true,
					phase: 0,
					destinations: [],
				});
			}
		}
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

describe('CPU floors', () => {
	const scaleA = [1, 0, 2, 0, 1, 0, 0, 0, 0, 0, 1, 0];
	const scaleB = [0, 1, 1, 0, 2, 0, 0, 0, 0, 0, 0, 1];
	const chain = [0, 2, 1, 2, 2, 0, 1, 0, 0, 0, 1, 0];

	it('keeps parallel capacity and the shared outage distinct at the same CPU lease', () => {
		expect(totals(scaleA.slice(0, 10))).toEqual([4, 1, 2]);
		expect(totals(scaleA)).toEqual([6, 1, 3]);
		expect(totals(horizontal)).toEqual([6, 2, 3]);
		const doubled = lab.measure(scaleA);
		expect(doubled.marks.filter((m) => m.slip)).toHaveLength(platform.visits.length);
		expect(doubled.marks.filter((m) => m.key === 6).map((m) => m.stage)).toEqual(['Incoming', 'Blocked']);
		expect(doubled.marks.find((m) => m.key === 7 && m.stage === 'Processing')?.cpu).toBe(0);
		// The late search happens on the surviving host. Now either
		// distributing the Assemblers or stacking them on B can work.
		expect(totals(scaleB)).toEqual([6, 1, 3]);
		const late = runModules(lateSearch, scaleB, 7143);
		expect(late.checks.map((c) => c.value)).toEqual([6, 2, 3]);
		expect(late.checks.every(passes)).toBe(true);
		expect(runModules(lateSearch, scaleB.slice(0, 10), 7143).checks[0].value).toBe(4);
	});

	it('copies both stages, keeping each handoff local even with a free worker on the other floor', () => {
		for (const [pins, roof, lower] of [
			[chain, [0, 1], [2, 3]],
			[[0, 2, 2, 1, 2, 0, 0, 1, 0, 0, 1, 0], [1, 0], [3, 2]],
		] as const) {
			const run = runModules(matchAndAssemble, pins, 7143);
			expect(run.checks.map((c) => c.value)).toEqual([5, 2, 5]);
			expect(run.checks.every(passes)).toBe(false);
			const stages = (key: number) =>
				run.marks.filter((m) => m.key === key && m.stage === 'Processing').map((m) => m.cpu);
			expect(stages(0)).toEqual(roof);
			expect(stages(1)).toEqual(lower);
			expect(run.marks.filter((m) => m.slip)).toHaveLength(matchAndAssemble.visits.length);
			const relaxed = runModules(
				{ ...matchAndAssemble, goals: [['lease', 'CPUs', 5, true]] },
				pins,
				7143,
			);
			expect(relaxed.marks).toEqual(run.marks);
			expect(relaxed.checks.every(passes)).toBe(true);
		}
		const busy = {
			...matchAndAssemble,
			visits: [matchAndAssemble.visits[0], { ...matchAndAssemble.visits[2], at: 10 }],
		};
		const run = runModules(busy, chain, 7143);
		expect(run.marks.find((m) => m.stage === 'Queued')).toMatchObject({ cpu: 1, key: 0, at: 40, until: 50 });
		expect(run.marks.every((m) => (m.cpu ?? 0) < 2)).toBe(true);
	});

	it('loses both running and waiting work on both floors and reopens the roof first', () => {
		const [search, , order] = matchAndAssemble.visits;
		const job = { ...order, at: 10 };
		const interrupted: ModuleCard = {
			...matchAndAssemble,
			visits: [search, search, job, job, { ...job, at: 60 }],
			outages: [{ pad: 2, start: 45, end: 55 }],
		};
		const run = runModules(interrupted, [0, 0, ...chain.slice(2)], 4919);
		expect(run.marks.filter((m) => m.slip).map((m) => m.at)).toEqual([53, 53, 53, 53, 108]);
		expect(run.marks.filter((m) => m.stage === 'Queued').map((m) => m.cpu)).toEqual([1, 3]);
		expect(run.marks.filter((m) => m.stage === 'Processing').map((m) => [m.cpu, m.at, m.until])).toEqual([
			[0, 8, 40],
			[2, 8, 40],
			[1, 18, 45],
			[3, 18, 45],
			[1, 68, 100],
		]);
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

describe('local module wiring', () => {
	const third = extras.get(kitShifts.find((s) => s.key === 'kits/night/3')!)!;
	const patched = [0, 2, 1, 2, 2, 0, 1, 0, 0, 0];
	const split = [0, 1, 1, 2, 2, 0, 1, 0, 0, 0];
	const check = (pins: readonly number[]) => third.measure(pins).checks.map((c) => c.value);

	it('returns matching IDs until their output is connected and then contends with direct orders', () => {
		expect(third.card).toBe(matchAndAssemble);
		expect(third.card.sockets).toBe(platform.sockets);
		expect(check(third.card.start)).toEqual([3, 1, 3]);
		const starter = third.measure(third.card.start);
		const ids = [piece(3, 1), piece(3, 3)];
		const wrong = starter.marks.find((m) => m.key === 0 && m.slip)!;
		expect(wrong.order?.actual).toEqual(ids);
		expect(wrong.text).toContain('Filter · 2 blueprints');
		expect(check(patched)).toEqual([4, 2, 3]);
		const overloaded = new Playback(third, patched);
		const late = overloaded.receipt.marks[overloaded.resultBox];
		expect(late).toMatchObject({ key: 1, at: 144, slip: { complete: true, lateByMs: 32 } });
		expect(late.text).toContain('144 ms · 32 ms late');
		const first = overloaded.receipt.marks.filter((m) => m.key === 0 && m.request);
		expect(first.map((m) => [m.stage, m.at, m.from, m.cpu])).toEqual([
			['Incoming', 4, 0, undefined],
			['Processing', 8, 1, 0],
			['Queued', 40, undefined, 1],
			['Processing', 72, undefined, 1],
			['Result', 108, 2, undefined],
			[undefined, 112, 1, undefined],
		]);
		expect(first.every((m) => m.request === first[0].request)).toBe(true);
		expect(first[2].order?.actual).toEqual(ids);
		expect(first[3].order).toBe(first[2].order);
		expect(first[5].input?.order.actual).toEqual(ids);
		expect(first[5].order?.actual).toEqual([piece(0, 'X'), piece(2, 'N'), piece(0, 'X'), piece(4, 'T')]);
	});

	it('accepts either physical direction and attributes simultaneous replies to the final worker', () => {
		for (const pins of [split, [0, 1, 2, 1, 0, 2, 0, 1, 0, 0]]) {
			const p = new Playback(third, pins);
			expect(check(pins)).toEqual([5, 2, 3]);
			const jobs = p.receipt.marks.filter((m) => m.slip);
			expect(jobs.map((m) => m.at)).toEqual([48, 80, 80, 112, 112, 368, 700]);
			expect(jobs.every((m) => m.slip?.complete && !m.slip.late)).toBe(true);
			for (const m of jobs) {
				const final = p.receipt.marks.findLast((w) => w.request === m.request && w.stage === 'Processing')!;
				expect(p.moduleTrace!.worker(m)).toBe(2 + (final.pad - 2) * 2 + final.cpu!);
			}
			expect(
				p.receipt.marks
					.filter((m) => m.request?.at === 620 && m.stage === 'Processing')
					.map((m) => [m.at, m.until, m.pad]),
			).toEqual([
				[628, 660, 2],
				[660, 692, 2],
			]);
		}
		expect(check([0, 2, 1, 2, 2, 2, 1, 0, 0, 0])).toEqual([4, 2, 4]);
		expect(check([0, 1, 1, 2, 2, 2, 1, 0, 0, 0])).toEqual([5, 2, 4]);
	});

	it('rejects breaks, invalid inputs and cycles without a phantom worker or unbounded replay', () => {
		for (const [changes, reason, at] of [
			[[6, 2], 'Output disconnected', 48],
			[[3, 0], 'CPU 2 needs an Assembler', 48],
			[[3, 1], 'CPU 2 needs an Assembler', 48],
			[[7, 1], 'Loop to CPU 1', 80],
			[[7, 2], 'Output disconnected', 80],
		] as const) {
			const pins = split.slice();
			pins[changes[0]] = changes[1];
			const receipt = third.measure(pins);
			expect(receipt.marks.filter((m) => m.slip)).toHaveLength(7);
			const jobs = receipt.marks.filter((m) => m.key === 0 && m.request);
			const blocked = jobs.at(-1)!;
			expect(blocked).toMatchObject({ stage: 'Blocked', at, slip: { complete: false } });
			expect(blocked.text).toContain(reason);
			expect(jobs.filter((m) => m.cpu !== undefined)).toHaveLength(at === 48 ? 1 : 2);
			expect(jobs.find((m) => m.op === 'drop')).toMatchObject({ pad: 2, from: undefined });
		}
		const wrongWay = third.measure([0, 1, 1, 2, 2, 1, 1, 0, 1, 0]);
		expect(wrongWay.marks.find((m) => m.key === 2 && m.slip)?.text).toContain('No module takes assembled parts');
	});

	it('honours failure at either stage and the local FIFO handoff time', () => {
		const visits = [matchAndAssemble.visits[0], { ...matchAndAssemble.visits[2], at: 10 }];
		const test = (start: number) =>
			runModules(
				{
					...matchAndAssemble,
					visits,
					outages: [{ pad: 2, start, end: 90 }],
				},
				[0, 0, 1, 2, 0, 0, 1, 0, 0, 0],
				4919,
			);
		for (const time of [40, 45, 60, 82]) {
			const result = test(time);
			const search = result.marks.find((m) => m.key === 0 && m.slip);
			expect(search).toMatchObject({ stage: 'Blocked', at: time + 8 });
			expect(result.marks.every((m) => m.cpu === undefined || m.until! <= time)).toBe(true);
		}
		const recovered = test(83);
		expect(recovered.marks.filter((m) => m.slip).map((m) => [m.key, m.at])).toEqual([
			[1, 58],
			[0, 90],
		]);
		expect(recovered.marks.find((m) => m.stage === 'Queued')).toMatchObject({ key: 0, at: 40, until: 50 });
	});

	it('joins actual directory matches to contact details without consulting the expected answers', () => {
		const group = piece(5, 'Design');
		const phone = piece(4, '42');
		const office = piece(1, '42');
		const person = piece(3, 'Lee');
		const desk: ModuleCard = {
			...matchAndAssemble,
			id: 'directory',
			sockets: matchAndAssemble.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
			masters: [group, phone, office],
			rows: [
				{ id: person, refs: [group, phone] },
				{ id: piece(3, 'Lee', 2), refs: [office] },
				{ id: piece(3, 'Jo'), refs: [office] },
			],
			visits: [{ at: 0, subject: 'Blueprint', stamp: group, expect: [group, phone] }],
			goals: [['normal', 'Contacts', 1]],
		};
		const actual = runModules(desk, split, 4919);
		expect(actual.checks.every(passes)).toBe(true);
		expect(actual.marks.find((m) => m.slip)?.input?.order.actual).toEqual([person]);
		expect(runModules(desk, split, 4919)).toEqual(actual);
		const renamed = {
			...desk,
			id: 'another-floor',
			title: 'Another floor',
			pads: desk.pads.map((p) => ({ ...p, name: '?' })),
			sockets: matchAndAssemble.sockets,
		};
		expect(runModules(renamed, split, 4919)).toEqual(actual);
		const tightened = runModules({ ...desk, goals: [['normal', 'Contacts', 2]] }, split, 4919);
		expect(tightened.checks.every(passes)).toBe(false);
		expect(tightened.marks).toEqual(actual.marks);
		const forged = runModules(
			{ ...desk, visits: desk.visits.map((v) => ({ ...v, expect: [office] })) },
			split,
			4919,
		);
		expect(forged.checks.every(passes)).toBe(false);
		expect(forged.marks.find((m) => m.slip)?.order?.actual).toEqual([group, phone]);
		const missing = runModules({ ...desk, masters: [group, office] }, split, 4919);
		expect(missing.checks.every(passes)).toBe(false);
		expect(missing.marks.find((m) => m.slip)?.order?.actual).toEqual([group]);
		const simultaneous: ModuleCard = {
			...desk,
			visits: [...desk.visits, ...desk.visits],
			limit: 80,
			goals: [
				['normal', 'Contacts', 2],
				['lease', 'CPUs', 5, true],
			],
		};
		expect(runModules(simultaneous, split, 7143).checks.map((c) => c.value)).toEqual([1, 3]);
		const scales = [...split, 1, 0];
		const doubled = runModules(simultaneous, scales, 7143);
		expect(doubled).toEqual(runModules(simultaneous, scales, 7143));
		expect(doubled.checks.every(passes)).toBe(true);
		expect(doubled.marks.filter((m) => m.slip).map((m) => [m.at, m.order?.actual])).toEqual([
			[80, [group, phone]],
			[80, [group, phone]],
		]);
	});
});
