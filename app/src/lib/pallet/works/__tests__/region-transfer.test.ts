import { expect, it } from 'vitest';
import { seniorClusters } from '../advanced-fleet-cluster';
import { runCluster } from '../advanced-fleet-run';
import { passes } from '../playback';

const board = seniorClusters.find((c) => c.id === 'second-region' && c.goal === 2)!;
// Keep both public fiber cuts. Only move the 10–15 s power loss in the test copy.
const reversed = structuredClone(board);
reversed.demand.faults!.find((fault) => fault.kind === 'region')!.target = 'East';

function compare(pins: readonly number[]) {
	return [board, reversed].map((card) => {
		const { checks } = runCluster(card, pins, 7143);
		const [service, lease] = checks;
		return { timely: service.value, cost: lease.value, passed: checks.every(passes) };
	});
}

// 150 reads/s from 2 s up to 19 s. Count all offered reads, including refusals.
const percent = (served: number) => (100 * served) / 2550;

it('needs capacity at the surviving entrance even at the same four-Pod lease', () => {
	// Fresh weighted addresses, direct reads, no edition service or private link.
	const eastHeavy = compare([0, 0, 0, 2, 0, 0, 0]);
	expect(eastHeavy).toEqual([
		{ timely: percent(2436), cost: 2.8, passed: true },
		{ timely: percent(1895), cost: 2.8, passed: false },
	]);
	// The third East Pod adds cost without helping a crew stranded on West.
	expect(compare([0, 0, 0, 1, 0, 0, 0])).toEqual(eastHeavy.map((r) => ({ ...r, cost: 2.1 })));
	const balanced = compare([0, 0, 1, 1, 0, 0, 0]);
	expect(balanced).toEqual([
		{ timely: percent(2547), cost: 2.8, passed: true },
		{ timely: percent(2549), cost: 2.8, passed: true },
	]);
	// Three per side serve the same reads but exceed the four-credit cap.
	expect(compare([0, 0, 2, 2, 0, 0, 0])).toEqual(balanced.map((r) => ({ ...r, cost: 4.2, passed: false })));
});

it('can miss by one read with cached failover addresses even with two Pods per side', () => {
	expect(compare([1, 1, 1, 1, 0, 0, 0])).toEqual([
		{ timely: percent(2396), cost: 2.8, passed: false },
		{ timely: percent(2458), cost: 2.8, passed: true },
	]);
	// Change only DNS routing, keeping the one-second lifetime.
	expect(compare([1, 0, 1, 1, 0, 0, 0])).toEqual([
		{ timely: percent(2473), cost: 2.8, passed: true },
		{ timely: percent(2473), cost: 2.8, passed: true },
	]);
	// Weighted routing with a three-second lifetime meets the 94% boundary exactly.
	expect(compare([2, 0, 1, 1, 0, 0, 0])).toEqual([
		{ timely: percent(2397), cost: 2.8, passed: true },
		{ timely: percent(2397), cost: 2.8, passed: true },
	]);
});
