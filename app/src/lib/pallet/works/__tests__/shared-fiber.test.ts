import { expect, it } from 'vitest';
import { hasJack, sharedFiber, wirePairs, wireSlot, type Layout } from '../construction';
import { kitPath } from '../kit-path';
import { measurePath, type PathCard } from '../path';

// Reuse the short save and read workload with one lease shared by two hosts.
const base = kitPath.cards.find((s) => s.id === 'guestbook')!;
const board: PathCard = {
	...base,
	pads: [...base.pads, { kind: 'app', name: 'Second host', routesFrom: 1 }],
	sockets: [base.sockets[0], {
		...base.sockets[1], jack: 1,
		options: ['Released', 'One', 'Two'],
		parts: [{ db: false }, { db: true }, { db: true, disks: 2 }],
	}],
	fixed: { apps: 2, api: 2 },
	load: { ...base.load, double: 3 },
	check: [{ metric: 'budget', target: 11, max: true }],
};
const layout: Layout = board.pads.map(() => ({ x: 0, y: 0 }));

it('accepts the same installed socket from either active host and names both branches on either cut', () => {
	for (const pin of [0, 1]) {
		const { fitted } = measurePath(board, [0, pin], 7143);
		expect(wirePairs(board, 1, fitted)).toEqual([[1, 2], [2, 3]]);
		for (const host of [1, 3]) {
			expect(hasJack(board, fitted, host, layout)).toBe(true);
			expect(hasJack(board, fitted, host, layout.with(2, null))).toBe(false);
			expect(wireSlot(board, host, 2, fitted)).toBe(1);
			expect(wireSlot(board, 2, host, fitted)).toBe(1);
			expect(sharedFiber(board, wireSlot(board, host, 2, fitted), fitted)).toEqual({
				members: new Set([1, 2, 3]),
				label: 'Node.js + Second host → PostgreSQL',
			});
		}
	}
});

it('keeps an inactive host out of the preview, cut and drag targets', () => {
	const { fitted } = measurePath({ ...board, fixed: { apps: 1 } }, [0, 1], 7143);
	expect(hasJack(board, fitted, 3)).toBe(false);
	expect(wireSlot(board, 3, 2, fitted)).toBe(-1);
	expect(wirePairs(board, 1, fitted)).toEqual([[1, 2]]);
	expect(sharedFiber(board, 1, fitted)).toBeUndefined();
});

it('releases the disk bill on disconnect but still charges for rented, idle lanes', () => {
	const cost = (lane: number, local = 0) => measurePath(board, [local, lane], 7143).checks[0];
	expect([1, 0, 1].map((lane) => cost(lane).value)).toEqual([11, 8, 11]);
	expect(cost(0).bill?.text).not.toContain('Disk');
	expect(cost(2, 1)).toMatchObject({ value: 14, bill: { text: 'App 8 · Disk 6 cr' } });
});
