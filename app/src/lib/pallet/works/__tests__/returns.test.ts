import { expect, it } from 'vitest';
import { extras, shifts, urlFor } from '../catalog';
import { line } from '../line';
import { growth } from '../line-feed';
import { Playback } from '../playback';
import { packPage } from '../../../game/resources/packing-slip';
const get = (key: string) => shifts.find((c) => c.key === key)!;
const page = (pins: number[], key = 'celebrity/2') => new Playback(get(key), pins);
it('a stale replacement and a duplicate cannot fill vacant positions', () => {
	const mismatch = packPage([3, 2, 1], [1, 1, 0], () => 'primary', 200, 200);
	expect(mismatch.matched).toBe(1);
	expect(mismatch.extras).toEqual([1, 0]);
	expect(mismatch.complete).toBe(false);
	expect(mismatch.late).toBe(false);
	expect(packPage([1, 2], [2, 1], () => 'primary', 201, 200)).toMatchObject({
		matched: 2,
		complete: false,
		late: true,
	});
});
it('each request has its own slip even with simultaneous replies', () => {
	const c = page([0, 0, 4, 0]);
	const replies = c.receipt.marks.filter((m) => m.slip);
	expect(replies.length).toBe(48);
	expect(replies.every((m) => m.slip?.matched === 0 && m.op === 'reply')).toBe(true);
	for (const m of replies.slice(0, 8)) {
		c.seek(m.at, c.receipt.marks.indexOf(m));
		expect(c.chosen?.key).toBe(m.key);
		expect(c.stations[0].reject).toBeUndefined();
	}
});
it('keeps late, stale and incomplete returns on the receiving crane', () => {
	const cases: [number[], string, number, boolean][] = [
		[[0, 0, 0, 0], 'late', 10, true],
		[[2, 1, 4, 0], 'No copy or author lookup', 9, false],
		[[2, 1, 2, 1], 'Redis still holds #9', 9, false],
		[[4, 1, 4, 0], 'Copy not ready', 9, false],
	];
	for (const [pins, clue, matched, late] of cases) {
		const play = page(pins);
		const mark = play.receipt.marks.find((m) => m.slip && m.text.includes(clue))!;
		expect(mark, clue).toBeDefined();
		expect(mark.slip?.late).toBe(late);
		expect(mark.slip?.matched).toBe(matched);
		play.seek(mark.at);
		expect(play.stations[0].reject).toBeUndefined();
		expect(play.stations[0].last?.op).toBe('reply');
	}
	const good = page([2, 1, 2, 0]);
	const got = good.receipt.marks[good.inspect].slip!;
	expect(got.bays.filter((b) => b.via === 'secondary')).toHaveLength(9);
	expect(got.bays.filter((b) => b.via === 'primary')).toHaveLength(1);
	expect(good.problem).toBe(-1);
});
it('the same crane accepts events from two time partitions', () => {
	const split = page([2, 1, 0], 'history-store/3');
	const mark = split.receipt.marks[split.problem];
	expect(mark.slip?.matched).toBe(5);
	expect(mark.text).toContain('day 360');
	const both = page([2, 1, 1], 'history-store/3');
	expect(both.passed).toBe(true);
	expect(both.receipt.marks[both.inspect].slip?.matched).toBe(10);
});

it('reuses the installed filter, read sources and cache across a change in audience', () => {
	const base = get('celebrity/2'),
		shift = extras.get(base)!;
	expect(shift.card.sockets).toBe(base.card.sockets);
	expect(urlFor(shift)).toContain('&extra=1');
	const results = (pins: number[]) => shift.measure(pins).checks.map((c) => c.value);
	expect(results([2, 1, 2, 0])).toEqual([85.71, 16, 330, 0]);
	expect(results([2, 1, 2, 1])).toEqual([28.57, 16, 330, 0]);
	// The last three deliveries are still pending when the wave reaches
	// the app at 4404. A copy committed at 4410 cannot change its order.
	const early = shift.measure([3, 1, 3, 0]);
	expect(early.checks.map((c) => c.value)).toEqual([92.86, 48, 650, 0]);
	expect(early.marks.filter((m) => m.slip && !m.slip.complete).map((m) => m.key)).toEqual([0, 1, 2]);
	expect(results([2, 1, 2, 2])).toEqual([95.24, 16, 330, 0]);
	const valid: number[][] = [];
	for (let send = 0; send < 5; send++)
		for (let include = 0; include < 2; include++)
			for (let read = 0; read < 5; read++)
				for (let cache = 0; cache < 3; cache++) {
					const pins = [send, include, read, cache];
					const play = new Playback(shift, pins);
					const pages = play.receipt.marks.filter((m) => m.slip);
					const pending = play.receipt.marks.filter(
						(m) => m.op === 'wait' && m.pad === 1 && m.at === play.receipt.duration,
					);
					expect(pages.length + pending.length).toBe(42);
					const served = pages.filter((m) => m.slip?.complete && !m.slip.late).length;
					expect(play.receipt.checks[0].value).toBe(Math.round((10000 * served) / 42) / 100);
					if (play.passed) valid.push(pins);
				}
	expect(valid).toEqual([[2, 1, 2, 2]]);
});

it('keeps the bonus workload independent of presentation, frame rate and targets', () => {
	const pins = [2, 1, 2, 2];
	const result = line.run(growth, pins, 7143);
	expect(
		line.run(
			{
				...growth,
				id: 'other',
				title: 'other',
				brief: 'other',
				goal: 97,
				pads: growth.pads.map((p) => ({ ...p, name: 'other' })),
				sockets: growth.sockets.map((s) => ({ ...s, title: 'other', options: s.options.map(() => '?') })),
			},
			pins,
			7143,
		),
	).toEqual(result);
	expect(line.run(growth, pins, 4919)).toEqual(result);
	expect(line.run({ ...growth, goals: [] }, pins, 7143).marks).toEqual(result.marks);
	const play = new Playback(extras.get(get('celebrity/2'))!, pins);
	for (let ms = 0; ms <= 6000; ms += 10) play.seek(ms);
	const trace = play.stations.map((s) => [s.last, s.line.depth]);
	play.seek(0);
	play.seek(6000);
	expect(play.stations.map((s) => [s.last, s.line.depth])).toEqual(trace);
});
