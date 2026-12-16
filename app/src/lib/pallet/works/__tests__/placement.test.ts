import { expect, it } from 'vitest';
import { gradKits, juniorKits } from '../catalog';
import { matchAndAssemble, platform } from '../kit-platform';
import { runModules } from '../modules';
import { deckTiles, placementPlan, placeTool, type Tile } from '../placement';
import { platformsFor, toolAt, type Platform } from '../platform';
import type { PlatformModule } from '../platform-art';
import { passes, Playback } from '../playback';

const owners = gradKits.find((s) => s.key === 'kits/sharding/1')!;
const landing = juniorKits.find((s) => s.key === 'kits/celebrity/2')!;
const [stamps] = platformsFor(owners.card);
const [readers] = platformsFor(landing.card);
const [gateway, a, b] = platformsFor(matchAndAssemble);
const tiles = [0, 1, 2] as const;
const move = (host: Platform, tile: Tile) => ({ host, tile });
const visible = (host: Platform, pins: readonly number[]) =>
	deckTiles(host, pins).map((bay) => (bay ? toolAt(bay, pins[bay.index]) : 'empty'));

it('reads the original physical bays without rewriting manual openings, loops or partial leads', () => {
	const [l, r] = readers.bays;
	const group = [2, 1, 2, 0, 1, 1, 0];
	expect(deckTiles(readers, [...group, 0, 0])).toEqual([l, r, undefined]);
	expect(deckTiles(readers, [...group, 2, 0])).toEqual([l, undefined, r]);
	expect(deckTiles(readers, [...group, 0, 2])).toEqual([undefined, r, l]);
	const open = Object.freeze([...group, 2, 1]);
	expect(deckTiles(readers, open)).toEqual([l, undefined, r]);
	expect(landing.measure(open).checks[0].value).toBe(0);
	const loop = Object.freeze([...group, 2, 2]);
	expect(deckTiles(readers, loop)).toEqual([l, r, undefined]);
	expect(landing.measure(loop).checks[0].value).toBe(0);
	const emptyTail = [...group.slice(0, 6), 1, 2, 0];
	expect(deckTiles(readers, emptyTail)).toEqual([l, r, undefined]);
	expect(deckTiles(stamps, new Playback(owners, [1, 10, 10]).pins)).toEqual([
		stamps.bays[0],
		undefined,
		stamps.bays[1],
	]);
	expect(visible(readers, new Playback(landing, group.slice(0, 6)).pins)).toEqual([
		'clone',
		'filter',
		'empty',
	]);
});

it('reassigns the stamp CPU under the front tool and grades the real direction', () => {
	const start = Object.freeze([1, 10, 10, 1, 0, 0]);
	const linked = placeTool(start, stamps, 2, 'router')!;
	expect(linked).toEqual([1, 10, 10, 1, 1, 1]);
	const mirrored = placeTool(linked, stamps, 1, move(stamps, 0))!;
	expect(mirrored).toEqual([1, 10, 10, 2, 2, 2]);
	expect(owners.measure(mirrored)).toEqual(owners.measure(linked));
	expect(owners.measure(mirrored).checks[0].value).toBe(12);
	const reversed = placeTool(mirrored, stamps, 2, move(stamps, 1))!;
	expect(reversed).toEqual([1, 10, 10, 1, 1, 2]);
	expect(owners.measure(reversed).marks.find((m) => m.slip?.late)?.routeFault?.kind).toBe('reversed');
	const parallel = placeTool(reversed, stamps, 0, move(stamps, 2))!;
	expect(parallel).toEqual([1, 10, 10, 1, 1, 0]);
	expect(owners.measure(parallel).checks[0].value).toBe(2);
	expect(placeTool(linked, stamps, 2, 'empty')).toEqual(start);
});

it('lets the front work alone and accepts a new upstream tool on either side', () => {
	const bare = [2, 0, 2, 0, 1, 1, 1, 0, 0];
	const alone = placeTool(bare, readers, 2, 'clone')!;
	expect(alone).toEqual([2, 0, 2, 0, 1, 1, 2, 2, 0]);
	expect(visible(readers, alone)).toEqual(['empty', 'empty', 'clone']);
	expect(landing.measure(alone).review?.note).toContain('48 DB lookups');
	for (const side of [0, 1] as const) {
		const both = placeTool(alone, readers, side, 'filter')!;
		expect(both.slice(7)).toEqual(side ? [0, 2] : [2, 0]);
		const win = landing.measure(both);
		expect(win.checks.every(passes)).toBe(true);
		expect(win.marks.find((m) => m.handoff)?.handoff?.source).toBe('filter');
		const opposite = placeTool(both, readers, side, move(readers, 2))!;
		const stale = landing.measure(opposite);
		expect(stale.checks[0].value).toBe(66.67);
		expect(stale.marks.filter((m) => m.handoff?.full)).toHaveLength(16);
		expect(placeTool(both, readers, side, 'empty')).toEqual(alone);
		expect(placeTool(both, readers, 2, 'filter')).toBeUndefined();
		expect(placeTool(both, readers, side, 'clone')).toBeUndefined();
	}
	expect(placeTool(alone, readers, 2, 'empty')).toEqual(bare);
	const duplicates = placeTool([2, 0, 2, 0, 1, 1, 0, 0, 0], readers, 0, 'filter')!;
	expect(landing.measure(duplicates).review?.note).toContain('48 DB lookups');
	expect(placeTool(duplicates, readers, 2, move(readers, 0))).toBeUndefined();
});

it('previews both directions and the independent seats from the same pins used for a drop', () => {
	const initial = Object.freeze([2, 0, 2, 0, 1, 1, 0, 0, 0]);
	const separate = placeTool(initial, readers, 0, 'clone')!;
	expect(placementPlan(readers, initial).routes).toEqual([]);
	expect(placementPlan(readers, separate)).toEqual({
		label: 'Clone + Filter',
		routes: ['independent', 'independent'],
	});
	const direct = placeTool(separate, readers, 2, move(readers, 0))!;
	const stale = placeTool(separate, readers, 2, move(readers, 1))!;
	expect(placementPlan(readers, direct)).toEqual({
		label: 'Filter → Clone',
		routes: [undefined, 'to-front-right', 'from-right'],
	});
	expect(placementPlan(readers, stale)).toEqual({
		label: 'Clone → Filter',
		routes: ['to-front-left', undefined, 'from-left'],
	});
	expect(landing.measure(direct).checks.every(passes)).toBe(true);
	expect(landing.measure(stale).checks[0].value).toBe(66.67);
	expect(placementPlan(stamps, [1, 10, 10, 1, 1, 1]).label).toBe('Filter → Router');
});

it('uses the existing local CPU queues and keeps ordinary package orders independent', () => {
	const start = [0, 1, 1, 2, 2, 0, 0, 0, 0, 0];
	const linked = placeTool(start, a, 2, move(a, 1))!;
	expect(linked).toEqual([0, 1, 1, 2, 2, 0, 1, 0, 0, 0]);
	const mirrored = placeTool(linked, a, 1, move(a, 0))!;
	expect(mirrored).toEqual([0, 1, 2, 1, 2, 0, 0, 1, 0, 0]);
	for (const pins of [linked, mirrored]) {
		const result = runModules(matchAndAssemble, pins, 7143);
		expect(result.checks.map((c) => c.value)).toEqual([5, 2, 3]);
		expect(result.marks.filter((m) => m.key === 0 && m.stage === 'Processing').map((m) => m.cpu)).toEqual(
			pins === linked ? [0, 1] : [1, 0],
		);
		expect(result.marks.filter((m) => m.key === 2 && m.stage === 'Processing').map((m) => m.pad)).toEqual([
			3,
		]);
	}
	const wrong = placeTool(linked, a, 0, move(a, 2))!;
	expect(runModules(matchAndAssemble, wrong, 7143).checks.map((c) => c.value)).toEqual([3, 1, 3]);
	expect(placeTool(linked, a, 1, move(a, 2))).toEqual(start);
});

it('moves across hosts without reassigning NGINX or leaving an orphaned lead', () => {
	const split = placeTool(platform.start, b, 1, move(a, 1))!;
	expect(split).toEqual([1, 0, 2, 0, 1, 2, 0, 0, 0, 0, 0, 0]);
	const results = (pins: readonly number[]) => runModules(platform, pins, 7143).checks.map((c) => c.value);
	expect(results(platform.start)).toEqual([6, 1, 3]);
	expect(results([1, 2, ...split.slice(2)])).toEqual([6, 2, 3]);
	const linked = Object.freeze([0, 1, 1, 2, 2, 0, 1, 0, 0, 0]);
	const transferred = placeTool(linked, b, 2, move(a, 2))!;
	expect(transferred).toEqual([0, 1, 1, 0, 2, 2, 0, 0, 1, 0]);
	expect(placeTool(transferred, a, 2, move(b, 2))).toEqual(linked);
	const exchanged = placeTool(linked, b, 0, move(a, 0))!;
	expect(exchanged).toEqual([0, 1, 2, 2, 1, 0, 1, 0, 0, 0]);
	expect(placeTool(exchanged, a, 0, move(b, 0))).toEqual(linked);
	const manual = [...linked.slice(0, 8), 2, 2];
	expect(placeTool(manual, a, 1, move(a, 2))!.slice(8)).toEqual([2, 2]);
});

it('rejects invalid transfers and a third CPU without consuming a tool or changing a route', () => {
	const start = Object.freeze([...matchAndAssemble.start]);
	const [dock] = platformsFor(gradKits[0].card);
	for (const src of [
		'filter',
		'assemble',
		'clone',
		'empty',
		move(b, 0),
		move(b, 1),
		move(gateway, 0),
		move(readers, 1),
	] as const)
		expect(placeTool(start, a, 2, src)).toBeUndefined();
	expect(placeTool(start, a, 0, move(a, 0))).toBeUndefined();
	expect(placeTool(start, a, 0, 'router')).toBeUndefined();
	expect(placeTool(start, a, 0, move(b, 1))).toBeUndefined();
	expect(placeTool(start, gateway, 1, 'filter')).toBeUndefined();
	expect(placeTool(gradKits[0].card.start, dock, 2, 'clone')).toBeUndefined();
	expect(placeTool(start, b, 1, 'assemble')!.slice(0, 2)).toEqual(start.slice(0, 2));
});

// Visit the whole editable state space. Every legal physical arrangement
// has one encoding, independent of the order in which its tools arrived.
it('round-trips every legal placement and local swap on each configurable deck', () => {
	function explore(host: Platform, empty: number[], tools: PlatformModule[], count: number) {
		const layouts = new Map<string, number[]>();
		const visit = (pins: number[]) => {
			const start = visible(host, pins);
			const key = start.join(',');
			if (layouts.has(key)) {
				expect(pins).toEqual(layouts.get(key));
				return;
			}
			layouts.set(key, pins);
			for (const tile of tiles) {
				for (const src of [...tools, 'empty' as const, ...tiles.map((t) => move(host, t))]) {
					const target = [...start];
					const tool = typeof src === 'string' ? src : start[src.tile];
					if (typeof src !== 'string') target[src.tile] = start[tile];
					target[tile] = tool;
					const invalid =
						(typeof src !== 'string' && tool === 'empty') ||
						start[tile] === tool ||
						!target.includes('empty') ||
						(host === readers && target[2] !== 'empty' && target.slice(0, 2).includes(target[2]));
					const next = placeTool(pins, host, tile, src);
					if (invalid) expect(next).toBeUndefined();
					else {
						expect(visible(host, next!)).toEqual(target);
						visit(next!);
					}
				}
			}
		};
		visit(empty);
		expect(layouts.size).toBe(count);
	}
	explore(a, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['filter', 'assemble'], 19);
	explore(stamps, [1, 9, 9, 0, 0, 0], ['filter', 'router'], 19);
	explore(readers, [2, 0, 2, 1, 0, 1, 1, 0, 0], ['filter', 'clone'], 15);
});
