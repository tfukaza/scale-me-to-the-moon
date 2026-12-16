import { expect, it } from 'vitest';
import { accessLayout } from '../access-layout';
import { campaign } from '../course';
import { modulePins } from '../modules';
import { placeTool } from '../placement';
import { platformsFor } from '../platform';
import { Playback } from '../playback';

const shift = campaign.find((s) => s.key === 'kits/knowledge-assistant/2')!;
const host = platformsFor(shift.card)[0];
const bare = [1, 0, 2, 1, 1, 1, 1, 0, 0];
const safe = [1, 1, 2, 1, 1, 1, 1, 1, 1];
const mirrored = [1, 0, 2, 1, 1, 1, 1, 2, 2];
const unsafe = [1, 0, 2, 1, 1, 1, 1, 2, 1];
const parallel = [1, 0, 2, 1, 1, 1, 1, 2, 0];
const play = (pins: readonly number[]) => new Playback(shift, pins);

it('allows physical reversal and competing branches without an implicit access check', () => {
	expect(placeTool(bare, host, 2, 'filter')).toEqual(unsafe);
	expect(placeTool(unsafe, host, 0, { host, tile: 2 })).toEqual(safe);
	expect(placeTool(unsafe, host, 1, { host, tile: 2 })).toEqual(parallel);
	expect(placeTool(bare, host, 1, 'clone')).toBeUndefined();
	expect(accessLayout(host, parallel).chain).toBeUndefined();
	for (const pins of [unsafe, parallel]) {
		const p = play(pins);
		expect(p.receipt.checks[0].value).toEqual(10);
		expect(p.receipt.marks.find((m) => m.key === 6 && m.accessPath)?.accessPath).toMatchObject({
			first: 'clone',
			restricted: true,
			refused: false,
		});
		expect(p.receipt.marks.find((m) => m.key === 6 && m.accessPath)?.accessPath?.next).toBeUndefined();
		expect(p.passed).toBe(false);
	}
	for (const pins of [safe, mirrored, [1, 1, 1, 1, 1, 1, 1, 1, 1]]) {
		const p = play(pins);
		expect(p.passed).toBe(true);
		expect(p.flights.legs.some((f) => f.mark.key === 6 && f.mark.pad === 3)).toBe(false);
	}
	const direct = play(placeTool(safe, host, 2, 'empty')!);
	expect(direct.receipt.checks[2].value).toBe(4000);
	expect(direct.passed).toBe(false);
});

it('restores whole legacy saves and rejects malformed or truncated ones', () => {
	const restore = (pins: number[]) => modulePins(shift.card.sockets, pins);
	expect(restore(safe.slice(0, 7))).toEqual(safe);
	expect(restore(unsafe.slice(0, 7))).toEqual(unsafe);
	expect(restore([0, 0, ...bare.slice(2, 7)])).toEqual(bare);
	for (const pins of [safe.slice(0, 8), [1, 2, ...safe.slice(2, 7)]]) expect(restore(pins)).toEqual(pins);
});

it('puts the actual lookup between the two tools only for a Clone-led miss', () => {
	const p = play(safe);
	const legs = p.flights.legs
		.filter((f) => f.mark.key === 1)
		.map((f) => [f.start, f.end, f.mark.from, f.mark.pad]);
	expect(legs.slice(0, 5)).toEqual([
		[100, 104, 0, 1],
		[144, 148, 1, 3],
		[152, 156, 3, 1],
		[156, 160, 1, 5],
		[472, 476, 5, 1],
	]);
	expect(legs.slice(5).sort()).toEqual([
		[476, 480, 1, 0],
		[476, 480, 1, 3],
	]);
	expect(p.pace.screenAt(104) - p.pace.screenAt(100)).toBeGreaterThanOrEqual(250);
	const reversed = play(unsafe);
	expect(reversed.receipt.marks.find((m) => m.key === 1 && m.accessPath)?.accessPath).toMatchObject({
		first: 'clone',
		next: 'filter',
		probe: { depart: 124, returned: 136 },
	});
	expect(reversed.receipt.checks[1].value).toEqual(p.receipt.checks[1].value);
	expect(
		play([1, 1, 2, 1, 1, 1, 0, 1, 1]).flights.legs.some((f) => f.mark.from === 4 && f.mark.pad === 5),
	).toBe(false);
});

it('charges the specific chambers visited on a warm hit, a cold miss and a stopped lookup', () => {
	const draft = (pins: readonly number[]) => play(pins).receipt.marks.filter((m) => m.key === 6);
	const intervals = (rows: ReturnType<typeof draft>) => rows.flatMap((m) => m.localWork ?? []);
	const access = draft(safe);
	expect(intervals(access)).toEqual([{ start: 3219, end: 3239 }]);
	expect(access.some((m) => m.pad === 3)).toBe(false);
	expect(access.at(-1)).toMatchObject({ at: 3243, stage: 'Refused' });
	for (const pins of [unsafe, parallel]) {
		const hit = draft(pins);
		expect(intervals(hit)).toEqual([{ start: 3219, end: 3239 }]);
		expect(hit.at(-1)).toMatchObject({ at: 3255, diagnosis: { summary: expect.stringMatching(/Redis hit skipped Filter/) } });
		const cold = [...pins];
		cold[2] = 0;
		const miss = draft(cold);
		expect(intervals(miss)).toEqual([{ start: 3219, end: 3239 }, { start: 3251, end: 3271 }]);
		expect(miss.find((m) => m.pad === 3)).toMatchObject({ at: 3243, until: 3247 });
		expect(miss.find((m) => m.from === 3)?.at).toBe(3251);
		expect(miss.find((m) => m.stage === 'Refused')).toMatchObject({ at: 3275, slip: { complete: true } });
		expect(miss.some((m) => m.pad === 5)).toBe(false);
	}
});
