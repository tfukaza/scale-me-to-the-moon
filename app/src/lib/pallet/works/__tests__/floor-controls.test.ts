import { expect, it } from 'vitest';
import { juniorLine } from '../junior-line';
import { kitLine } from '../kit-line';
import { passes } from '../playback';
import type { OrderCard } from '../types';

function filter(card: OrderCard, slot: number) {
	const control = card.controls?.[slot];
	if (control?.kind !== 'filter') throw Error('Missing filter');
	return control;
}

function flip(card: OrderCard, pins: readonly number[], slot: number, bit: number) {
	const { masks } = filter(card, slot);
	const next = [...pins];
	next[slot] = masks.indexOf(masks[pins[slot]] ^ bit);
	return next;
}

it('each installed switch has a valid next position, including every old save', () => {
	const all = [kitLine, juniorLine].flatMap((line) => [...line.cards, ...line.extra!.values()]);
	const boards = all.filter((c) => c.controls);
	expect(boards).toHaveLength(6);
	for (const card of boards) {
		expect(card.controls).toHaveLength(card.sockets.length);
		for (const [i, control] of card.controls!.entries()) {
			const socket = card.sockets[i];
			if (control.kind === 'module') {
				expect(socket.module?.input === 'read-cpu' || socket.patch?.peerPin === 2).toBe(true);
				continue;
			}
			if (control.kind === 'switch') {
				if (control.settings) expect(control.settings).toHaveLength(socket.options.length);
				continue;
			}
			expect(control.masks).toHaveLength(socket.options.length);
			for (const mask of control.masks)
				for (const key of control.keys) expect(control.masks).toContain(mask ^ key.bit);
		}
	}
});

it('a single part can move to the read path, or be skipped or paid for twice', () => {
	const rush = kitLine.cards.find((c) => c.id === 'reading-list' && c.goal === 2)!;
	const limited = kitLine.extra!.get(rush)!;
	const nose = filter(limited, 0).keys.find((k) => k.part === 0)!.bit;
	const gap = flip(limited, limited.start, 0, nose);
	const both = flip(limited, limited.start, 2, nose);
	const routed = flip(limited, gap, 2, nose);
	const result = (pins: number[]) => kitLine.run(limited, pins, 7143);
	expect(result(gap).marks.some((m) => m.text.includes('Nose cone missing'))).toBe(true);
	expect(result(both).review?.note).toContain('duplicates merged');
	expect(result(both).checks.every(passes)).toBe(false);
	expect(result(routed).checks.every(passes)).toBe(true);
	expect(result(routed).review?.note).toContain('32 box updates');
});

it('keeps the same two interchangeable read bays and independent Reply leads across launch workloads', () => {
	const [first, landing] = juniorLine.cards.filter((c) => c.id === 'celebrity');
	for (const card of [first, landing, juniorLine.extra!.get(landing)!]) {
		expect(card.start.slice(6)).toEqual([0, 0, 0]);
		expect(card.sockets).toBe(first.sockets);
		expect(card.controls!.map((c) => c.kind)).toEqual([
			'filter',
			'module',
			'filter',
			'switch',
			'switch',
			'switch',
			'module',
			'module',
			'module',
		]);
		expect(card.sockets[1].module?.tools).toEqual(['empty', 'clone', 'filter']);
		expect(card.sockets[6].module?.tools).toEqual(['filter', 'empty', 'clone']);
		expect(card.sockets.slice(7).map((s) => s.patch)).toEqual(
			[1, 6].map((from) => ({ from, to: from === 1 ? 6 : 1, peerPin: 2 })),
		);
	}
});

it('a high-reach workshop can be packed alone, or read directly with a gap-free indexed box', () => {
	const card = juniorLine.cards.find((c) => c.id === 'celebrity' && c.goal === 2)!;
	const [small, giant] = filter(card, 0).keys;
	expect([small.size, giant.size]).toEqual([16, 256]);
	const reverse = flip(card, card.start, 0, giant.bit);
	const pins = flip(card, flip(card, card.start, 0, small.bit), 2, small.bit);
	pins[1] = pins[5] = 1;
	for (const seed of [7143, 4919]) {
		const overloaded = juniorLine.run(card, reverse, seed);
		expect(overloaded.checks.every(passes)).toBe(false);
		expect(overloaded.marks.some((m) => m.text.endsWith('256 copies'))).toBe(true);
		expect(overloaded.marks.some((m) => m.text.endsWith('16 copies'))).toBe(false);
		const indexed = juniorLine.run(card, pins, seed);
		expect(indexed.checks.every(passes)).toBe(true);
		expect(indexed).toEqual(juniorLine.run(card, [2, 1, 2, 0, 1, 1], seed));
		const surge = juniorLine.extra!.get(card)!;
		expect(filter(surge, 2).keys.map((k) => k.size)).toEqual([16, 32, 256]);
		expect(juniorLine.run(surge, pins, seed).checks.every(passes)).toBe(false);
		expect(juniorLine.run(surge, [2, 1, 2, 2, 1, 1], seed).checks.every(passes)).toBe(true);
	}
});
