import { describe, expect, it } from 'vitest';
import { CustomerMonitor } from '../monitor';
import { FieldSession } from '../field-db/session';
import { databaseScenarios } from '../field-db/scenarios';
import { RenderFarm } from '../video';
import { Clickstream, starterPipeline } from '../clickstream';

describe('customer bulletins', () => {
	const slow = { key: 'slow', target: 'app', message: 'Three requests missed their deadline.' };
	it('updates an open bulletin and keeps its original display window', () => {
		const monitor = new CustomerMonitor();
		monitor.observe(2, slow);
		monitor.observe(11, { ...slow, message: 'Four requests missed their deadline.' });
		expect(monitor.snapshot([], 11).history).toHaveLength(1);
		expect(monitor.snapshot([], 12).bulletin).toBeUndefined();
		monitor.resolve(18, 'slow', 'Service recovered.');
		monitor.resolve(19, 'slow', 'Service recovered.');
		expect(monitor.snapshot([]).history).toHaveLength(2);
		expect(monitor.snapshot([]).bulletin?.message).toBe('Service recovered.');
	});
	it('prioritizes disclosures and restores active groups without replaying notifications', () => {
		const monitor = new CustomerMonitor();
		monitor.observe(2, { ...slow, key: 'private', critical: true });
		monitor.observe(3, slow);
		expect(monitor.snapshot([]).bulletin?.key).toBe('private');
		const restored = new CustomerMonitor(JSON.parse(JSON.stringify(monitor.save())));
		restored.observe(4, slow);
		expect(restored.snapshot([]).bulletin).toBeUndefined();
		restored.resolve(6, 'private', 'Preview protected.');
		expect(restored.snapshot([]).bulletin?.message).toBe('Preview protected.');
	});
	it('caps history and protects earlier snapshots from later mutations', () => {
		const monitor = new CustomerMonitor();
		monitor.observe(0, slow);
		const initial = monitor.snapshot([]);
		for (let n = 1; n < 100; n++) monitor.observe(n, { ...slow, key: String(n) });
		expect(monitor.save().history.length).toBeLessThanOrEqual(32);
		expect(initial.history).toHaveLength(1);
	});
	it('ties an incorrect bid to its actual receipt and final record discrepancy', () => {
		const auction = databaseScenarios.find((def) => def.id === 'auction-night')!;
		const sim = new FieldSession(auction);
		sim.tick(1000);
		const { receipts, monitor } = sim.snapshot();
		const receipt = receipts.find((item) => item.input.bidder === 'Bo');
		expect(receipt).toMatchObject({ correct: false, input: { bidder: 'Bo' }, status: 'accepted' });
		const bid = monitor.history.find((item) => item.target === receipt?.id);
		expect(bid?.message).toContain('Bo replaced a higher bid');

		const wrongFinal = new FieldSession({
			...auction,
			waves: [{ ...auction.waves[0], final: [{ auctionId: 'Luna', winner: 'Nobody' }] }],
		});
		while (!wrongFinal.done) wrongFinal.tick();
		const result = wrongFinal.snapshot();
		expect(result.stateErrors).toBe(1);
		expect(result.monitor.history.find((entry) => entry.target === 'result')?.detail).toContain(
			'Nobody',
		);
	});
	it('records missed premieres separately from eventual playback', () => {
		const farm = new RenderFarm(2, 'HD first');
		while (farm.time < 6) farm.step();
		expect(farm.dashboard.bulletin?.message).toContain('8 films missed');
		farm.policy = 'Previews first';
		while (!farm.finished) farm.step();
		expect(farm.openingPolicy).toBe('HD first');
		expect(farm.dashboard.history[0].message).toContain('now playable');
		expect(farm.dashboard.metrics[0].value).toBe('0 / 8');
	});
	it('reports pending acknowledged clicks and resolves after the reporting link returns', () => {
		const sim = new Clickstream({ ...starterPipeline(), mode: 'buffered' }, 7143, 20);
		sim.cutLink();
		sim.tick();
		expect(sim.dashboard.history.find((entry) => entry.key === 'pending')?.message).toContain(
			'4 accepted clicks',
		);
		while (!sim.done) sim.tick();
		expect(
			sim.dashboard.history.some(
				(entry) => entry.message === 'All accepted clicks have been counted.',
			),
		).toBe(true);
	});
});
