import { chapterLocation } from '../chapters';
import { node, policy } from '../lesson-design';
import { attach, install } from '../equipment';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { measure } from '../runtime';

import { describe, expect, it } from 'vitest';
import { uploadIntake, uploadTick } from '../depth-transfer-upload';

const readings = (model: ReturnType<typeof uploadIntake>) =>
	JSON.stringify([model.metrics(), model.evidence?.(), model.visuals?.()]);

describe('uploadIntake', () => {
	it('ends with the same readings however finely its clock is advanced', () => {
		for (const batch of ['small', 'large'])
			for (const mode of ['Inline', 'Before handoff', 'Buffered'])
				for (const transport of ['Whole body', 'Stream chunks'])
					for (const connectedWorkers of ['1', '2']) {
						const dials = { batch, mode, transport, cleanup: 'Discard staged chunks', connectedWorkers };
						const stepped = uploadIntake(dials);
						for (let ms = uploadTick; ms <= 7000; ms += uploadTick) stepped.advanceTo(ms);
						const once = uploadIntake(dials);
						once.advanceTo(7000);
						expect(readings(once), JSON.stringify(dials)).toBe(readings(stepped));
					}
	});

	it('hands complete files to the workers in the order their last byte arrived', () => {
		const model = uploadIntake({
			batch: 'large',
			mode: 'Buffered',
			transport: 'Stream chunks',
			cleanup: 'Discard staged chunks',
			connectedWorkers: '1',
		});
		model.advanceTo(7000);
		const ready = Object.fromEntries(model.evidence!()[0].rows.map((row) => [row[0], row[5]]));
		// Opening.mov (12 MiB) is complete at 1.25 s and Keynote.mov (16 MiB) at 1.75 s; one worker takes 1.25 s per file.
		expect(ready['Opening.mov']).toBe('2514 ms');
		expect(ready['Keynote.mov']).toBe('3764 ms');
		expect(ready['Trailer.mov']).toBe('5014 ms');
	});
});

describe('status polls and upload admission', () => {
	const id = 'upload-status';
	function design(poll: string, backoff = false, capacity = 1) {
		const board = starterInstallation(chapterLocation(id)!.chapter, id);
		const db = install(board, 'db', 460, 370);
		const app = node(board, 'app');
		app.level = capacity;
		attach(board, app, db);
		attach(board, node(board, 'worker'), db);
		policy(board, id, 'fiber', 'poll', poll);
		policy(board, id, 'fiber', 'backoff', backoff ? 'Back off' : 'Keep interval');
		return board;
	}
	const run = (board: ReturnType<typeof design>) => measure(installedMission(id, board), {}, 7143);
	it('rejects a second-wave POST during overload and recovers as clients stop', () => {
		const result = run(design('100'));
		expect(result.passed).toBe(false);
		expect(result.metrics['Rejected uploads']).toBeGreaterThan(0);
		const [timeline, traffic] = result.evidence!;
		expect(timeline.rows[0][0]).toMatch(/Mika|Sol/);
		expect(timeline.rows[0].slice(3, 6)).toEqual(['—', '503', '—']);
		expect(Number(traffic.rows[1][1])).toBeGreaterThan(88);
		expect(traffic.rows.at(-1)?.slice(1, 6)).toEqual(['0', '0', '0', '0', '0']);
	});
	it('distinguishes slower polls, backoff and additional CPU', () => {
		const slow = run(design('1000'));
		expect(slow.metrics['Valid acks within 500 ms']).toBe(8);
		expect(slow.metrics['Worst polling delay (ms)']).toBeGreaterThan(600);
		expect(slow.passed).toBe(false);
		const moderate = run(design('500')),
			backed = run(design('250', true)),
			scaled = run(design('100', false, 4));
		for (const result of [moderate, backed, scaled]) expect(result.passed).toBe(true);
		expect(backed.metrics['Status requests']).toBeLessThan(moderate.metrics['Status requests']);
		expect(scaled.metrics['Worst polling delay (ms)']).toBeLessThan(moderate.metrics['Worst polling delay (ms)']);
	});
	it('cannot observe results written to a different database', () => {
		const board = design('500');
		const worker = node(board, 'worker');
		board.links = board.links.filter(([from]) => from !== worker.id);
		attach(board, worker, install(board, 'db', 680, 370));
		const result = run(board);
		expect(result.metrics['Jobs completed by deadline']).toBe(8);
		expect(result.metrics['All dashboards updated within 600 ms (jobs)']).toBe(0);
		expect(result.evidence?.[0].issue).toContain('same PostgreSQL');
	});
	it('replays in-flight polls identically with a different clock step', () => {
		const mission = installedMission(id, design('250', true));
		const a = mission.start({}, 7143),
			b = mission.start({}, 7143);
		a.advanceTo(1250);
		while (!a.done) a.step();
		b.finish();
		expect(a.evidence()).toEqual(b.evidence());
		expect(a.snapshot()).toEqual(b.snapshot());
	});
});
