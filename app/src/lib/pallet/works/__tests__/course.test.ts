import { expect, it } from 'vitest';
import { campaign } from '../course';
import { extras } from '../catalog';
import { passes, Playback } from '../playback';
import { builds } from './course-fixture';

it('offers each physical goal once, from first server through the Staff capstone', () => {
	expect(campaign[0].card.id).toBe('first-server');
	expect(campaign.map((s) => s.rank)).toEqual(
		['New Grad', 'Junior', 'Senior', 'Staff'].flatMap((rank, i) => Array([36, 52, 15, 13][i]).fill(rank)),
	);
	expect(new Set(campaign.map((s) => s.key))).toEqual(new Set(Object.keys(builds).map((k) => 'kits/' + k)));
});

it('can play and replay a failed starter and a clear on every campaign board', () => {
	for (const board of campaign) {
		const { card, key } = board;
		const pins = builds[card.id + '/' + card.goal];
		expect(board.measure(card.start).checks.every(passes), key).toBe(false);
		const win = new Playback(board, pins);
		expect(win.passed, key).toBe(true);
		expect(win.receipt.checks.length, key).toBeGreaterThan(0);
		expect(
			win.receipt.marks.some((m) => m.order),
			key,
		).toBe(true);
		for (let i = 0; i < card.sockets.length; i++) {
			expect(win.pinsByPad[card.sockets[i].pad], key).toContain(i);
		}
		win.seek(win.receipt.duration);
		win.seek(0);
	}
}, 30000);

it('holds the first request until play and puts an empty tray on the lift for the next read', () => {
	const first = campaign[0];
	const starter = new Playback(first, first.card.start);
	starter.seek(0);
	expect(starter.stations[0].reject).toBeUndefined();
	expect(starter.flights.impacts).toHaveLength(0);
	starter.seek(0, 0);
	// The unplugged dock loses this call at its own jack. No remote
	// machine received it, so it cannot also issue a rejection.
	expect(starter.flights.impacts).toMatchObject([{ at: 0, pad: 0, age: 0 }]);
	expect(starter.stations[0].reject).toBeUndefined();
	starter.seek(0);
	expect(starter.flights.impacts).toHaveLength(0);
	expect(starter.stations[0].reject).toBeUndefined();

	const run = new Playback(first, builds['first-server/1']);
	run.seek(40);
	expect(run.dispatched?.request?.order.actual.map((p) => p.part)).toEqual([0, 2]);
	run.seek(101);
	expect(run.dispatched?.request?.order.actual).toHaveLength(0);
	expect(run.dispatched?.request?.at).toBe(75);
	run.seek(60);
	expect(run.dispatched?.request?.operation).toBe('Update');
});

it('connects each visible module and queue turn to a valid setting', () => {
	for (const s of [...campaign, ...extras.values()]) {
		for (const socket of s.card.sockets) {
			if (socket.jack !== undefined) {
				if (socket.dial) {
					expect(socket.construction).toBe('source');
					expect(socket.options.length).toBeGreaterThan(2);
				} else expect(socket.options).toHaveLength(2);
			}
			if (socket.faces) expect(socket.faces).toHaveLength(socket.options.length);
			if (socket.module) expect(socket.module.sprites).toHaveLength(socket.options.length);
		}
	}
});
