import { describe, expect, it } from 'vitest';
import { FactoryDistrict, networkBoard } from '../floor/factory-districts';
import { leaseFiber, PublicIngress } from '../public-ingress';
import { fiberConnection, link, restoreBoardLayout, starter } from '../topology';
import { advanceSeconds } from '../clock';

describe('public fiber', () => {
	it('keeps one public address per mount and repairs reversed legacy cables independently', () => {
		const board = starter('connected');
		const fiber = leaseFiber(board)!;
		const other = leaseFiber(board)!;
		expect(leaseFiber(board)).toBeNull();
		board.links.push(['app1', fiber.id], [other.id, 'app1']);
		restoreBoardLayout(board);
		expect(new Set(board.nodes.filter(node => node.kind === 'client').map(node => node.y)).size).toBe(3);
		expect(fiberConnection(board, fiber.id).connected).toBe(true);
		const ingress = new PublicIngress();
		ingress.begin(board, node => fiberConnection(board, node.id).connected, 0);
		expect(new Set(ingress.snapshot().map(line => line.ip)).size).toBe(3);
	});

	it('expires cached addresses before switching away from a cut line', () => {
		const board = starter('connected');
		const ingress = new PublicIngress(4);
		ingress.begin(board, node => fiberConnection(board, node.id).connected, 0);
		for (let request = 0; request < 60; request++) expect(ingress.admit(request * 10)?.id).toBe('clients');
		const fiber = leaseFiber(board)!;
		link(board, fiber, board.nodes.find(node => node.id === 'lb1')!);
		ingress.cut('clients', 1);
		ingress.begin(board, node => fiberConnection(board, node.id).connected, 1);
		const restored = new PublicIngress();
		restored.restore(ingress.checkpoint());
		for (let request = 0; request < 60; request++) {
			expect(ingress.admit(1000 + request * 10)).toBeNull();
			expect(restored.admit(1000 + request * 10)).toBeNull();
		}
		ingress.begin(board, node => fiberConnection(board, node.id).connected, 5);
		restored.begin(board, node => fiberConnection(board, node.id).connected, 5);
		expect(ingress.admit(5000)?.id).toBe(fiber.id);
		expect(restored.admit(5000)?.id).toBe(fiber.id);
		expect(restored.snapshot()).toEqual(ingress.snapshot());
		expect(ingress.snapshot()[0].dropped).toBe(60);
	});

	it('keeps unwired IPs out of DNS and uses weights for newly resolved clients', () => {
		const board = starter('connected');
		const fiber = leaseFiber(board)!;
		const ingress = new PublicIngress(2);
		const wired = (node: typeof fiber) => fiberConnection(board, node.id).connected;
		ingress.begin(board, wired, 0);
		expect(ingress.admit(0)?.id).toBe('clients');
		expect(ingress.snapshot()[1].assigned).toBe(0);
		link(board, fiber, board.nodes.find(node => node.id === 'lb1')!);
		ingress.setWeight('clients', 3);
		ingress.begin(board, wired, 3);
		for (let request = 0; request < 60; request++) ingress.admit(3000 + request * 10);
		expect(ingress.snapshot().map(line => line.assigned)).toEqual([46, 15]);
	});

	it('adds throughput with an independent route and exposes a shared downstream bottleneck', () => {
		const single = new FactoryDistrict('fiber');
		advanceSeconds(single, 24);
		expect(single.engine.lastRate).toBe(750);
		expect(single.engine.lastThroughput).toBeGreaterThanOrEqual(495);
		expect(single.engine.lastThroughput).toBeLessThanOrEqual(505);
		expect(single.ingress?.snapshot()[0].peakQueue).toBeGreaterThan(0);
		for (const [router, minimum, maximum] of [['router2', 745, 755], ['router1', 695, 710]] as const) {
			const board = networkBoard();
			link(board, leaseFiber(board)!, board.nodes.find(node => node.id === router)!);
			const trial = new FactoryDistrict('fiber', board);
			advanceSeconds(trial, 24);
			expect(trial.engine.lastThroughput).toBeGreaterThanOrEqual(minimum);
			expect(trial.engine.lastThroughput).toBeLessThanOrEqual(maximum);
		}
	});
});
