import { describe, expect, it } from 'vitest';
import { campaign } from '../course';
import { extras, cronLab } from '../catalog';
import { lessons, type Bench } from '../tutorial';
import { hasCampaign, record, resume } from '../progress';
import { passes } from '../playback';
import { platformsFor, routePin } from '../platform';
import { placeTool, type Tile } from '../placement';
import { moveCores } from '../cores';
import { foundations } from '../construction';

const initial: Bench = {
	pins: [],
	selected: -1,
	slot: -1,
	lead: -1,
	ran: false,
	attempted: false,
};

describe('guided workshop', () => {
	it('borrows each working board and the original simulation without extra campaign credit', () => {
		const boards = [...campaign, ...extras.values(), ...cronLab];
		expect(new Set(lessons.map((l) => l.key)).size).toBe(lessons.length);
		for (const lesson of lessons) {
			const original = boards.find((b) => b.key === lesson.key);
			expect(lesson.card).toBe(original?.card);
			expect(lesson.measure).toBe(original?.measure);
			expect(lesson.measure(lesson.card.start).checks.every(passes), lesson.topic).toBe(false);
			expect(lesson.guide({ ...initial, pins: lesson.card.start }).target, lesson.topic).toBeTruthy();
		}
	});
	it('guides an empty Echo back to the reader directly on the floor', () => {
		const [first] = lessons;
		const pins = [1, 1, 1, 0, 1];
		const result = first.measure(pins);
		expect(result.checks[0].value).toBe(1);
		const receipts = result.marks.filter((m) => m.stage === 'Save receipt');
		expect(receipts.map((m) => m.at)).toEqual([49, 53]);
		expect(first.watch(receipts[0])).toContain('return strand');
		expect(first.watch(receipts[1])).toContain('Rae has a receipt');
		const failed = { ...initial, pins, ran: true };
		expect(first.guide(failed).target).toContain('Clone');
		expect(first.guide({ ...failed, stock: false }).target).toBe('[data-pad="1"]');
		const loss = first.measure([1, 0, 1, 1, 1]).marks.find((m) => m.loss);
		expect(first.watch(loss)).toContain('fiber');
		expect(first.guide({ ...failed, selection: 'Clone' }).target).toContain('data-tile="1"');
		expect(first.guide({ ...failed, pins: [1, 1, 1, 1, 0] }).target).toBe('[data-reply]');
		expect(first.measure([1, 1, 1, 1, 1]).checks.every(passes)).toBe(true);
	});
	it('reopens the module tray before pointing to a closed reply gate', () => {
		const [first] = lessons;
		const pins = [1, 1, 1, 1, 0];
		for (const ran of [false, true]) {
			const closed = { ...initial, pins, ran };
			expect(first.guide({ ...closed, stock: false }).target).toBe('[data-pad="1"]');
			expect(first.guide({ ...closed, stock: true }).target).toBe('[data-reply]');
		}
		expect(first.guide({ ...initial, pins: [1, 1, 1, 1, 1] }).target).toBe('.transport .play');
	});
	it('distinguishes replica updates and serving cables before the first run', () => {
		const lesson = lessons.find((l) => l.key === 'kits/morning-edition/2')!;
		for (const [pins, from] of [[[0, 1, 1], 2], [[1, 0, 1], 1]] as const) {
			const bench = { ...initial, pins };
			expect(lesson.guide(bench).target).toBe('[data-fiber]');
			expect(lesson.guide({ ...bench, tool: 'fiber', lead: from }).target).toBe('[data-pad="3"]');
			expect(lesson.guide({ ...bench, tool: 'fiber', lead: 3 }).target).toBe('[data-pad="' + from + '"]');
		}
	});
	it('guides local contention through the actual seat and respects parallel builds', () => {
		const lesson = lessons.find((l) => l.key === 'kits/render-farm/2/extra')!;
		const { card } = lesson;
		const guide = (pins: readonly number[], state: Partial<Bench> = {}) =>
			lesson.guide({ ...initial, pins, layout: foundations(card, pins), ...state });
		const scores = (pins: number[]) => lesson.measure(pins).checks.map((c) => c.value);
		const after = { ran: true, attempted: true };
		const single = card.start;
		const fast = [1, 0, 0, 0, 2];
		const parallel = [1, 2, 0, 0, 0];
		const wired = [0, 0, 2, 1, 0];
		expect(guide(single).target).toBe('.transport .play');
		expect(guide(single, after).target).toBe('[data-increase="4"]');
		expect(guide(fast).target).toBe('.transport .finish');
		expect(guide(fast, after).target).toBe('[data-pad="0"]');
		expect(guide(fast, { selected: 0 })).toMatchObject({ fitting: true, target: '[data-local-part="blender"]' });
		expect(guide(fast, { selected: 0, aiming: true })).toMatchObject({ fitting: true, target: '[data-local-seat="0"]' });
		expect(guide([0, 0, 0, 0, 2]).target).toBe('[data-build="2"]');
		expect(guide([0, 0, 1, 0, 0]).target).toBe('[data-fiber]');
		expect(guide([0, 0, 1, 1, 0], after).target).toBe('[data-increase="2"]');
		// Rent and wiring alone still leave the CPU doing every preview.
		const both = [1, 0, 2, 1, 0];
		expect(scores(both)).toEqual([1, 2, 20]);
		expect(guide(both, after).target).toBe('[data-pad="0"]');
		expect(guide([1, 1, 0, 0, 2]).target).toBe('[data-decrease="4"]');
		expect(guide([1, 1, 0, 0, 0]).target).toBe('[data-increase="1"]');
		expect(guide(parallel).target).toBe('.transport .play');
		expect(guide(wired).target).toBe('.transport .play');
		expect(scores(fast)).toEqual([0, 4, 24]);
		expect(scores(parallel)).toEqual([4, 4, 24]);
		expect(scores(wired)).toEqual([4, 4, 20]);
	});
	it('offers removal as an optional correction before the first cable', () => {
		const [first] = lessons;
		const board = { ...initial, pins: first.card.start };
		expect(first.guide(board).target).toBe('[data-fiber]');
		expect(first.guide(board).text).toContain('Remove');
		expect(first.guide({ ...board, tool: 'remove' }).target).toBe('[data-remove]');
		expect(first.guide({ ...board, tool: 'fiber' }).target).toBe('[data-pad="0"]');
	});
	it('uses the live host crosses to survive an outage without renting another worker', () => {
		const lesson = lessons.find((l) => l.key === 'kits/app-outages/1')!;
		const guide = (pins: readonly number[], ran = false, core = -1) =>
			lesson.guide({ ...initial, pins, ran, core }).target;
		const costs = (pins: readonly number[]) => lesson.measure(pins).checks.map((c) => c.value);
		const { start, sockets } = lesson.card;
		expect(guide(start)).toBe('[data-core-pad="1"][data-core-tile="1"]');
		expect(costs(start)).toEqual([0, 5]);
		const paired = [2, 0, 0, 0];
		expect(guide(paired)).toBe('.transport .finish');
		expect(costs(paired)).toEqual([0, 7]);
		expect(guide(paired, true)).toBe('[data-core-pad="1"][data-core-tile="1"]');
		expect(guide(paired, true, 0)).toBe('[data-core-pad="3"][data-core-tile="0"]');
		for (const host of [1, 2]) {
			const spread = moveCores(sockets, paired, 0, host)!;
			expect(guide(spread)).toBe('.transport .play');
			expect(costs(spread)).toEqual([5, 7]);
			expect(lesson.measure(spread).checks.every(passes)).toBe(true);
		}
		// Recover a misplaced stack, a premature move and excess rental in place.
		expect(guide([0, 3, 0, 0])).toBe('[data-core-pad="3"][data-core-tile="2"]');
		expect(guide([0, 1, 0, 0], false, 1)).toBe('[data-core-pad="3"][data-core-tile="0"]');
		expect(guide([1, 1, 1, 0])).toBe('[data-decrease="2"]');
		expect(guide([1, 1, 0, 1])).toBe('[data-decrease="3"]');
	});
	it('keeps a real campaign and tutorial on the same board entirely independent', () => {
		const data = new Map<string, string>();
		const storage = {
			getItem: (key: string) => data.get(key) ?? null,
			setItem: (key: string, value: string) => {
				data.set(key, value);
			},
		};
		const [first] = lessons;
		const clear = [1, 1, 1, 1, 1];
		record(storage, first, clear, [first.key], lessons, true);
		expect(hasCampaign(storage)).toBe(false);
		expect(resume(storage, campaign).completed).toEqual([]);
		record(storage, campaign[0], campaign[0].card.start, [], campaign);
		const saved = resume(storage, lessons, true);
		expect(saved.builds.get(first.key)).toEqual(clear);
		expect(saved.completed).toEqual([first.key]);
		expect(resume(storage, campaign).builds.get(first.key)).toEqual(campaign[0].card.start);
	});

	it('moves the late pickup earlier when the right ratio still misses a deadline', () => {
		const broker = lessons.find((lesson) => lesson.card.id === 'dispatch')!;
		for (const pins of [
			[0, 1, 1],
			[1, 0, 1],
			[1, 1, 1],
		]) {
			expect(broker.measure(pins).checks.every(passes)).toBe(false);
			expect(broker.guide({ ...initial, ran: true, pins }).target).toBe('[data-turn="2"]');
		}
		expect(broker.measure([1, 1, 0]).checks.every(passes)).toBe(true);
	});

	it.each([0, 10])('reopens the tray for the next stamp when the write mask is %i', (write) => {
		const owners = lessons.find((l) => l.card.id === 'sharding')!;
		const b = { ...initial, pins: [1, write, 0, 1, 1, 1], ran: !!write };
		expect(owners.guide({ ...b, stock: false }).target).toBe('[data-pad="1"]');
		expect(owners.guide({ ...b, stock: true }).target).toBe('[data-stamp="' + (write ? 2 : 1) + '-2"]');
	});

	it.each([1, 2])('recovers every stamp pair with the Filter in rear bay %i', (orientation) => {
		const owners = lessons.find((l) => l.card.id === 'sharding')!;
		const wins = new Set<number>();
		for (let write = 0; write < 16; write++) {
			for (let read = 0; read < 16; read++) {
				const pins = [1, write, read, orientation, orientation, orientation];
				const clear = () => owners.measure(pins).checks.every(passes);
				// Follow the actual highlighted switches after a failed attempt.
				// Two write edits and four matching read edits suffice.
				let ran = true;
				if (!clear()) {
					for (let i = 0; i < 6; i++) {
						const { target } = owners.guide({ ...initial, pins, attempted: true, ran });
						const stamp = target?.match(/^\[data-stamp="([12])-([1248])"\]$/);
						if (!stamp) break;
						pins[Number(stamp[1])] ^= Number(stamp[2]);
						ran = false;
					}
					expect(owners.guide({ ...initial, pins, attempted: true, ran }).target).toBe('.transport .finish');
					expect(clear(), 'Starting stamps ' + write + '/' + read).toBe(true);
				}
				wins.add(pins[1]);
			}
		}
		expect(wins).toEqual(new Set([3, 5, 6, 9, 10, 12]));
	});

	it('repairs the missing blueprint route without moving the workers or package route', () => {
		const lesson = lessons.find((l) => l.key === 'kits/night/1/extra')!;
		const pins = [3, 2, 2, 0, 1, 2, 0, 0, 0, 0, 0, 0];
		const guide = (selection?: string) => lesson.guide({ ...initial, pins, selection }).target;
		expect(lesson.measure(pins).checks.every(passes)).toBe(false);
		expect(guide()).toBe('[data-module-part="Router"]');
		expect(guide('Router')).toBe('[data-module-pad="1"][data-tile="0"]');
		pins[0] = 4; // A replacement Router has no attached fibers.
		expect(guide()).toBe('[data-module-pad="1"][data-tile="0"]');
		expect(guide('1/0')).toBe('[data-pad="3"]');
		pins[0] = routePin(pins[0], 1);
		expect(guide()).toBe('.transport .finish');
		expect(lesson.measure(pins).checks.every(passes)).toBe(true);
	});

	it.each([0, 1] as const)('repairs a front Filter with the Assembler in tile %i', (tile) => {
		const lesson = lessons.find((l) => l.key === 'kits/night/3/extra')!;
		const host = platformsFor(lesson.card).find((h) => h.pad === 2)!;
		const start = lesson.card.start;
		const parallel = tile === 1 ? start : placeTool(start, host, 0, { host, tile: 1 })!;
		const reversed = placeTool(parallel, host, 2, { host, tile: tile === 1 ? 0 : 1 })!;
		const failed = { ...initial, pins: reversed, ran: true };
		expect(lesson.measure(reversed).checks.every(passes)).toBe(false);
		expect(lesson.guide(failed).target).toBe('[data-module-pad="2"][data-tile="2"]');
		expect(lesson.guide({ ...failed, selection: '2/2' }).target).toBe(
			'[data-module-pad="2"][data-tile="' + tile + '"]',
		);
		const fixed = placeTool(reversed, host, tile, { host, tile: 2 })!;
		expect(lesson.guide({ ...initial, pins: fixed }).target).toBe('.transport .finish');
		fixed[1] = routePin(fixed[1], 0);
		expect(lesson.guide({ ...initial, pins: fixed }).target).toBe('.transport .play');
		expect(lesson.measure(fixed).checks.every(passes)).toBe(true);
	});

	it('guides missing, swapped and parallel access tools without clearing the data path', () => {
		const lesson = lessons.find((l) => l.card.id === 'knowledge-assistant')!;
		const host = platformsFor(lesson.card)[0];
		const bare = [1, 2, 2, 1, 1, 1, 1, 0, 0];
		const tiles = [undefined, 0, 1, 2] as const;
		for (const clone of tiles) {
			for (const filter of tiles) {
				if (clone !== undefined && clone === filter) continue;
				let pins = [...bare];
				if (clone !== undefined) pins = placeTool(pins, host, clone, 'clone')!;
				if (filter !== undefined) pins = placeTool(pins, host, filter, 'filter')!;
				let selection: string | undefined;
				let ran = false;
				let cleared = false;
				for (let i = 0; i < 10 && !cleared; i++) {
					const { target } = lesson.guide({ ...initial, pins, selection, ran });
					if (target === '.transport .finish' || target === '.transport .play') {
						ran = true;
						cleared = lesson.measure(pins).checks.every(passes);
						continue;
					}
					const part = target?.match(/data-module-part="(Clone|Filter)"/);
					if (part) {
						selection = part[1];
						continue;
					}
					const tile = target?.match(/data-tile="([012])"/);
					if (!tile) throw new Error('Unexpected access cue ' + target);
					if (!selection) {
						selection = '1/' + tile[1];
						continue;
					}
					const source =
						selection === 'Clone'
							? 'clone'
							: selection === 'Filter'
								? 'filter'
								: { host, tile: Number(selection[2]) as Tile };
					pins = placeTool(pins, host, Number(tile[1]) as Tile, source)!;
					selection = undefined;
					ran = false;
				}
				expect(cleared, 'Clone ' + clone + ' and Filter ' + filter).toBe(true);
				expect(pins.slice(2, 7)).toEqual(bare.slice(2, 7));
			}
		}
	});

	it.each([
		['morning-edition', [0, 1, 0], '[data-fiber]'],
		['morning-edition', [1, 0, 0], '[data-fiber]'],
		['edge-cdn', [0, 1, 0], '[data-fiber]'],
		['edge-cdn', [1, 1, 1], '[data-pad="2"]'],
		['receipts', [1, 2, 0, 1, 0], '[data-pad="2"]'],
		['receipts', [1, 2, 2, 1, 0], '[data-pad="2"]'],
		['receipts', [1, 2, 1, 0, 0], '[data-pad="1"]'],
		['indexes', [1, 1, 0], '[data-pad="1"]'],
		['overnight-farm', [1, 1, 1, 2, 2, 0, 0], '[data-pad="3"]'],
		['capacity-plan', [2, 0, 3, 3, 0, 0, 0], '[data-pad="2"]'],
		['capacity-plan', [2, 1, 3, 3, 0, 0, 0], '[data-pad="2"]'],
	] as const)('offers an edit after an unexpected failure in %s with %j', (id, pins, target) => {
		const lesson = lessons.find((l) => l.card.id === id)!;
		expect(lesson.measure(pins).checks.every(passes)).toBe(false);
		expect(lesson.guide({ ...initial, pins, ran: true, attempted: true }).target).toBe(target);
	});
});
