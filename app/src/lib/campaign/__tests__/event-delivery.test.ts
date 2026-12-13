import { describe, expect, it } from 'vitest';
import { chapterLocation } from '../chapters';
import { EventDelivery, streams } from '../event-delivery';
import { starterInstallation } from '../workshop-design';
import { solve } from './lab-solutions';

const boardFor = (id: string) => starterInstallation(chapterLocation(id)!.chapter, id);
const readings = (model: EventDelivery) => JSON.stringify([model.metrics(), model.evidence()]);

describe('EventDelivery', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const id of Object.keys(streams)) {
			const solved = boardFor(id);
			solve(id, solved);
			for (const board of [boardFor(id), solved]) {
				const end = streams[id].end * 1000;
				const stepped = new EventDelivery(board, streams[id]);
				for (let ms = 1000; ms <= end + 1000; ms += 1000) stepped.advanceTo(ms);
				const once = new EventDelivery(board, streams[id]);
				once.advanceTo(end + 1000);
				expect(readings(once), id).toBe(readings(stepped));
			}
		}
	});

	it('has a second\'s publications in the broker before that second\'s poll', () => {
		const board = boardFor('late-audit');
		solve('late-audit', board);
		const model = new EventDelivery(board, streams['late-audit']);
		model.advanceTo(1000);
		// Two events are published at 0 s and the live reader's first poll takes both.
		expect(model.metrics()['Live records delivered']).toBe(2);
	});

	it('stops polling when the stream closes', () => {
		const board = boardFor('late-audit');
		solve('late-audit', board);
		const model = new EventDelivery(board, streams['late-audit']);
		model.advanceTo(streams['late-audit'].end * 1000 + 61_000);
		const last = model.evidence()[0].rows.at(-1)!;
		expect(Number(last[0])).toBeLessThanOrEqual(streams['late-audit'].end);
	});
});
