import { describe, expect, it } from 'vitest';
import { newRequestLink, RequestLinks } from '../request-links';
import type { Board } from '../topology';

const board: Board = {
	nodes: [{ id: 'a', kind: 'client', label: 'A', x: 0, y: 0, level: 1 }, { id: 'b', kind: 'app', label: 'B', x: 100, y: 0, level: 1 }],
	links: [['a', 'b']], authorPrimary: false, replicaShare: 0,
};
function cable(bandwidth: number, buffer: number) {
	return new RequestLinks(board, { 'a>b': { ...newRequestLink(), bandwidth, buffer } }, 1000);
}

describe('RequestLinks', () => {
	it('sends one message at a time, each for its size of the bandwidth', () => {
		const links = cable(32, 16);
		expect(links.reserve('a', 'b', 0, Infinity, false, 8)).toEqual({ ready: 0, start: 0, end: 250 });
		expect(links.reserve('a', 'b', 0, Infinity, false, 8)).toEqual({ ready: 0, start: 250, end: 500 });
		// A message that arrives while the cable is idle starts at once.
		expect(links.reserve('a', 'b', 600, Infinity, false, 4)).toEqual({ ready: 600, start: 600, end: 725 });
	});

	it('counts one unit of bandwidth for a message sent without a size', () => {
		const links = cable(500, 16);
		expect(links.send('a', 'b', 0)).toBe(2);
		expect(links.send('a', 'b', 0)).toBe(4);
	});

	it('refuses a message when the buffer behind the one being sent is full', () => {
		const links = cable(32, 3);
		const taken = Array.from({ length: 6 }, () => links.reserve('a', 'b', 0, Infinity, false, 8));
		// One on the wire and three waiting behind it.
		expect(taken.map(slot => slot?.end ?? null)).toEqual([250, 500, 750, 1000, null, null]);
		// The first has left by 250 ms, so one more fits.
		expect(links.reserve('a', 'b', 250, Infinity, false, 8)?.end).toBe(1250);
		expect(links.reserve('a', 'b', 250, Infinity, false, 8)).toBeNull();
	});

	it('refuses a message that would finish crossing after its deadline', () => {
		const links = cable(32, 16);
		expect(links.reserve('a', 'b', 0, 250, false, 8)?.end).toBe(250);
		expect(links.reserve('a', 'b', 0, 499, false, 8)).toBeNull();
	});

	it('reports how many messages the send buffer holds, including the one on the wire', () => {
		const links = cable(32, 16);
		for (let i = 0; i < 4; i++) links.reserve('a', 'b', 0, Infinity, false, 8);
		expect([0, 249, 250, 750, 999, 1000].map(at => links.occupancy('a', 'b', at))).toEqual([4, 4, 3, 1, 1, 0]);
		expect(links.occupancy('b', 'a', 0)).toBe(0);
	});

	it('keeps replies on their own lane and lets a message of no size through at once', () => {
		const links = cable(32, 0);
		expect(links.reserve('a', 'b', 0, Infinity, false, 8)?.end).toBe(250);
		expect(links.reserve('a', 'b', 100, Infinity, true, 0)).toEqual({ ready: 100, start: 100, end: 100 });
		expect(links.occupancy('a', 'b', 100)).toBe(1);
	});

	it('forgets finished sends without changing what is still in the buffer', () => {
		const links = cable(32, 16);
		for (let i = 0; i < 4; i++) links.reserve('a', 'b', 0, Infinity, false, 8);
		links.finish(600);
		expect(links.occupancy('a', 'b', 600)).toBe(2);
		expect(links.reserve('a', 'b', 600, Infinity, false, 8)).toEqual({ ready: 600, start: 1000, end: 1250 });
	});
});
