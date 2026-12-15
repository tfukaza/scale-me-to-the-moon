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
