import { expect, it } from 'vitest';
import type { Mark } from '../../../game/packet-mark';
import { campaign } from '../course';
import { Playback, StationView } from '../playback';
import { builds } from './course-fixture';

it('puts the new edition on the shelf once, without sending it back through the lift on commit', () => {
	const run = new Playback(campaign[0], builds['first-server/1']);
	const store = run.stations[2];
	for (const at of [13, 44]) {
		run.seek(at);
		expect(store.work?.mark).toMatchObject({ op: 'write', at: 13, until: 45, version: 2 });
		expect(store.shelf).toEqual([{ key: 0, version: 1 }]);
	}
	for (const at of [45, 49]) {
		run.seek(at);
		expect(store.last).toMatchObject({ op: 'write', at: 45, completesService: true });
		expect(store.shelf).toEqual([{ key: 0, version: 2 }]);
		expect(store.work).toBeUndefined();
	}
	expect(run.stations[1].work?.mark).toMatchObject({ at: 49, op: 'reply' });
	run.seek(88);
	expect(store.work?.mark).toMatchObject({ op: 'read', until: 120, version: 2 });
	run.seek(44);
	expect(store.shelf).toEqual([{ key: 0, version: 1 }]);
	expect(store.work?.mark.at).toBe(13);
	run.seek(49);
	expect(store.work).toBeUndefined();
	expect(store.shelf).toEqual([{ key: 0, version: 2 }]);
});

it('keeps standalone writes and reads visible even when an earlier commit changes the exposed rows', () => {
	const marks: Mark[] = [
		{ at: 1, pad: 0, op: 'write', key: 0, text: '' },
		{ at: 15, pad: 0, op: 'write', key: 1, text: '' },
		{ at: 30, pad: 0, op: 'read', key: 0, text: '' },
		{ at: 32, pad: 0, op: 'write', key: 2, text: '', completesService: true },
	];
	const store = new StationView('store', 0, 12, marks);
	store.seek(1);
	expect(store.work?.mark).toBe(marks[0]);
	store.seek(32);
	expect(store.shelf.map((row) => row.key)).toEqual([1, 2]);
	expect(store.work?.mark).toBe(marks[2]);
});

it('releases the actual old record, keeps its lookalike and reconstructs expiry between requests', () => {
	const marks: Mark[] = [
		{ at: 0, pad: 0, op: 'copy', key: 1, stockKey: 61, version: 2, text: '' },
		{
			at: 10,
			pad: 0,
			op: 'copy',
			key: 2,
			stockKey: 64,
			text: '',
			shelf: [
				{ key: 61, version: 2 },
				{ key: 64, version: 1, expires: 85 },
			],
		},
		{ at: 50, pad: 0, op: 'write', key: 3, stockKey: 61, purge: true, text: '' },
		{ at: 95, pad: 0, op: 'copy', key: 4, stockKey: 64, purge: true, text: '' },
	];
	const cache = new StationView('cache', 0, 20, marks);
	for (const at of [50, 60, 85, 95, 50, 84.999, 85, 95]) {
		cache.seek(at);
		if (at < 70) {
			expect(cache.work?.removed).toEqual({ slot: 0, item: { key: 61, version: 2 } });
			expect(cache.cacheProgress).toBeCloseTo((at - 50) / 20);
		}
		if (at < 85) expect(cache.shelf.map((r) => r.key)).toEqual([64]);
		else expect(cache.shelf).toEqual([]);
		if (at === 95) expect(cache.work?.removed).toBeUndefined();
	}
});

it('plays the release over the same 720 screen ms when a slow inspection gives way to a fast stretch', () => {
	const key = 'viral-link/2';
	const run = new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		builds[key],
	);
	const start = run.pace.screenAt(1444);
	const cache = run.stations[3];
	for (const offset of [0, 180, 360, 540, 721, 360, 0]) {
		run.seek(run.pace.simulatedAt(start + offset));
		if (offset > 720) expect(cache.work).toBeUndefined();
		else {
			expect(cache.work?.removed).toMatchObject({ slot: 0, item: { key: 61, version: 1 } });
			expect(cache.cacheProgress).toBeCloseTo(offset / 720);
		}
		expect(cache.shelf).toEqual([]);
	}
});
