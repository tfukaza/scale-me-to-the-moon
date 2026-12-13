import { describe, expect, it } from 'vitest';
import { attach, install, type Installation, type Tool } from '../equipment';
import { chapterLocation } from '../chapters';
import { recoverWrites } from '../depth-transactions/recovery';
import { starterInstallation } from '../workshop-design';
import { prepare } from './lab-solutions';

const boardFor = (id: string) => starterInstallation(chapterLocation(id)!.chapter, id);
const station = (board: Installation, tool: Tool) => board.nodes.find(node => node.tool === tool)!;
const readings = (model: ReturnType<typeof recoverWrites>) => JSON.stringify([model.metrics(), model.evidence?.()]);

describe('recoverWrites', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const [id, quarantine] of [['worker-ack', false], ['dead-letters', true]] as const) {
			const solved = boardFor(id);
			prepare(id, solved);
			for (const board of [boardFor(id), solved]) {
				const stepped = recoverWrites(board, quarantine);
				for (let ms = 1000; ms <= 13_000; ms += 1000) stepped.advanceTo(ms);
				const once = recoverWrites(board, quarantine);
				once.advanceTo(13_000);
				expect(readings(once), id).toBe(readings(stepped));
			}
		}
	});

	it('redelivers at the exact moment the retry spacing ends', () => {
		const board = boardFor('dead-letters');
		prepare('dead-letters', board);
		station(board, 'queue').settings.retrySpacing = '2';
		const model = recoverWrites(board, true);
		model.advanceTo(13_000);
		const rows = model.evidence!()[0].rows.filter(row => row[0] === 'change-1');
		// Delivered at 0 s, the consumer exits at 1 s, and the next delivery starts 2 s after that.
		expect(rows.filter(row => row[5].startsWith('Delivered')).map(row => row[2])).toEqual(['0 s', '3 s']);
	});

	it('shares one consumer between the queues wired to it', () => {
		const board = boardFor('worker-ack');
		const second = install(board, 'queue', 500, 300);
		Object.assign(second.settings, station(board, 'queue').settings);
		attach(board, station(board, 'app'), second);
		attach(board, second, station(board, 'worker'));
		const processes = station(board, 'worker').level;
		const model = recoverWrites(board, false);
		model.advanceTo(1000);
		// Three changes are submitted at once to the two queues; the consumer's processes take one each.
		expect(model.metrics()['Delivery attempts']).toBe(Math.min(3, processes));
	});
});
