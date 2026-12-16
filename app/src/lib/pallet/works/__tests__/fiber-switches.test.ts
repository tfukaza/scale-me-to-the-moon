import { expect, it } from 'vitest';
import { cableKey } from '../cable-key';
import { foundations, sitePlan, validLayout, type Layout } from '../construction';
import { relayLab } from '../eclipse-relay';
import { branchWires, switchSites, toggleSwitch } from '../fiber-switches';
import { geometry } from '../floor';
import { loom } from '../loom';
import { Playback } from '../playback';
import { record, resume } from '../progress';
import { buildingTiles } from '../workshop-deck';

const [shift] = relayLab;
const { card } = shift;

function broadcast() {
	const play = new Playback(shift, card.start);
	const base = geometry(1360, 810, 1.25, card.pads.length, false, true, false, undefined, false, [], false, 0, card.site);
	const initial = foundations(card, play.pins);
	const floor = sitePlan(base, initial);
	const sites = (layout: Layout) => switchSites(play, layout, floor.positions);
	function fit(layout: Layout, bay: number) {
		const socket = sites(layout).choices.find((s) => s.owner === 0 && s.bay === bay);
		expect(socket).toBeDefined();
		return toggleSwitch(layout, socket!);
	}
	const one = fit(initial, 0);
	const two = fit(one, 2);
	const { installed } = sites(two);
	return { play, floor, initial, one, two, sites, installed };
}

it('bundles seven outputs on two trunks and restores the same logical fibers when removed', () => {
	const { play, floor, installed, initial, one, two, sites } = broadcast();
	const before = structuredClone(play.wires);
	const leads = (pairs: readonly [number, number][]) => pairs.filter((pair) => pair.includes(0));
	expect(leads(before)).toHaveLength(7);
	expect(installed.map((s) => s.bay)).toEqual([0, 2]);
	expect(installed.map((s) => s.peers.length)).toEqual([5, 2]);
	expect(sites(two).choices.some((s) => s.owner === 0)).toBe(false);

	const { pairs, trunk } = branchWires(floor.positions, play.wires, installed);
	expect(leads(pairs)).toHaveLength(2);
	expect(trunk.size).toBe(7);
	expect(pairs).toHaveLength(before.length + 2);
	const reversed = branchWires(floor.positions, before.map(([i, j]) => [j, i]), installed);
	for (const [index, [i, j]] of before.entries()) {
		const t = trunk.get(cableKey(i, j));
		const [a, b] = pairs[index];
		expect(reversed.pairs[index]).toEqual([b, a]);
		if (t === undefined) expect([a, b]).toEqual([i, j]);
		else {
			const [owner, box] = pairs[t];
			expect([owner, b]).toEqual([i, j]);
			expect(a).toBe(box);
		}
	}
	expect(play.wires).toEqual(before);
	expect(toggleSwitch(two, installed[1])).toEqual(one);
	for (const removed of installed) {
		const remaining = sites(toggleSwitch(two, removed)).installed;
		expect(remaining.map((s) => s.peers.length)).toEqual([5]);
		expect(leads(branchWires(floor.positions, play.wires, remaining).pairs)).toHaveLength(3);
	}
	const removed = toggleSwitch(one, installed[0]);
	expect(removed).toEqual(initial);
	expect(branchWires(floor.positions, play.wires, sites(removed).installed).pairs).toEqual(before);
});

it('seats six distinct half-grid jacks around the rim of a loaded one-tile switch', () => {
	const { play, floor, installed } = broadcast();
	const { positions, b, camera } = floor;
	const { coords, pairs } = branchWires(positions, play.wires, installed);
	const tasks = new Set<number>();
	for (const [i, pad] of card.pads.entries()) if (buildingTiles(pad) === 2) tasks.add(i);
	const runs = loom(b.w, b.h, coords, pairs, undefined, undefined, tasks, camera, installed);
	const jacks = new Set<string>();
	const switchJacks = installed.map(() => new Set<string>());
	for (const [index, pair] of pairs.entries()) {
		for (const [end, pad] of pair.entries()) {
			const point = end ? runs[index].at(-1)! : runs[index][0];
			const { u, v } = camera.onPlane(point, 0);
			expect(Number.isInteger(2 * u) && Number.isInteger(2 * v)).toBe(true);
			jacks.add([point.x, point.y].join());
			if (pad < positions.length) continue;
			const center = camera.feet(coords[pad]);
			const du = 2 * (u - center.u), dv = 2 * (v - center.v);
			const box = pad - positions.length;
			// Trunks keep a wall midpoint even when branches reach the corners.
			if (pair[1 - end] === installed[box].owner) expect(Math.abs(du) + Math.abs(dv)).toBe(1);
			switchJacks[box].add([du, dv].join());
		}
	}
	expect(jacks.size).toBe(pairs.length * 2);
	const walls = ['1,0', '-1,0', '0,1', '0,-1'];
	expect(switchJacks[0]).toEqual(new Set([...walls, '1,-1', '-1,1']));
	expect(switchJacks[1].size).toBe(3);
	for (const tip of switchJacks[1]) expect(walls).toContain(tip);
});

it('restores both switch locations on a fixed broker without new hops, rent or changed outcomes', () => {
	const { play, floor, two, installed } = broadcast();
	const values = new Map<string, string>();
	const storage = {
		getItem: (k: string) => values.get(k) ?? null,
		setItem: (k: string, value: string) => { values.set(k, value); },
	};
	record(storage, shift, play.pins, [], relayLab, 'lab', two);
	const restored = resume(storage, relayLab, 'lab');
	const replay = new Playback(shift, restored.builds.get(shift.key)!);
	const layout = foundations(card, replay.pins, restored.layouts.get(shift.key));
	expect(layout).toEqual(two);
	expect(switchSites(replay, layout, floor.positions).installed).toEqual(installed);
	expect(replay.wires).toEqual(play.wires);
	const timings = (p: Playback) => p.flights.legs.map((f) => [f.cable, f.mark.key, f.start, f.end]);
	expect(timings(replay)).toEqual(timings(play));
	expect(replay.receipt.checks).toEqual(play.receipt.checks);
	expect(replay.receipt.connected).toBe(play.receipt.connected);
});

it('rejects malformed switch lists while retaining valid pins and older unswitched layouts', () => {
	const { initial } = broadcast();
	expect(validLayout(initial, card.pads.length)).toBe(true);
	for (const switches of [[0, 0], [-1], [4], [0.5], ['1'], [0, 1, 2, 3, 4], null, 2]) {
		const broken = [{ ...initial[0], switches }, ...initial.slice(1)];
		expect(validLayout(broken, card.pads.length)).toBe(false);
		const saved = JSON.stringify({
			last: shift.key, completed: [], builds: { [shift.key]: card.start }, layouts: { [shift.key]: broken },
		});
		const restored = resume({ getItem: () => saved }, relayLab, 'lab');
		expect(restored.layouts.has(shift.key)).toBe(false);
		expect(restored.builds.get(shift.key)).toEqual(card.start);
	}
});
