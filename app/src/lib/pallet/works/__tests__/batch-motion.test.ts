import { it, expect } from 'vitest';
import { kitShifts } from '../catalog';
import { Playback } from '../playback';

for (const [key, pin, count] of [['byline/1', 1, 74], ['product-catalog/3', 33, 101]] as const) {
	const shift = kitShifts.find((s) => s.key === 'kits/' + key)!;
	it(key + ' keeps one stable load over adjacent writes and yields the drive on an intervening read', () => {
		const play = new Playback(shift, [pin, 1, 0]);
		const db = play.stations[2];
		const until = play.pace.screenAt(count * 3);
		let trips = 0;
		let last = 0;
		for (let i = 1; i * 1000 / 30 < until; i++) {
			const now = play.pace.simulatedAt(i * 1000 / 30);
			play.seek(now);
			expect(db.work?.mark.batch?.index).toBe(Math.floor(now / 3));
			expect(db.work?.tray.order).toMatchObject({ key: 1, version: 2 });
			const phase = db.batchPhase!;
			expect(phase).toBeGreaterThanOrEqual(0);
			if (phase < last) trips++;
			expect((phase - last + 1) % 1).toBeLessThan(0.05);
			last = phase;
		}
		expect(trips + 1).toBe(Math.round(until / 800));
		play.seek(15);
		const first = db.batchPhase;
		play.seek(count * 3);
		expect(db.batchPhase).toBeUndefined();
		play.seek(15);
		expect(db.batchPhase).toBe(first);

		const deferred = new Playback(shift, [pin, 2, 0]);
		const read = deferred.receipt.marks.find((m) => m.op === 'read' && m.pad === 2)!;
		deferred.seek(read.at);
		expect(deferred.stations[2].batchPhase).toBeUndefined();
		expect(deferred.stations[2].work?.mark).toBe(read);
	});
}
