import { expect, it } from 'vitest';
import { Engine } from '../../engine/engine';
import { InfrastructureRuntime, type InfrastructureEvent } from '../runtime';
import { host, workload, type Infrastructure } from '../plan';

it('mounts infrastructure beside unrelated events on a single scenario clock', () => {
	const plan: Infrastructure = {
		regions: [{ id: 'West', weight: 1, managed: 0, control: { x: 3, y: 3 } }],
		workloads: [workload('api', 'West', 'nodejs')],
		hosts: [host('h', 'West', { x: 7, y: 0, width: 3, height: 3 })],
		links: [],
		routing: 'weighted',
		ttl: 1,
	};
	let floor: InfrastructureRuntime;
	let observed = 0;
	const engine = new Engine<InfrastructureEvent | { kind: 'read-meter' }>(
		{
			open(second) {
				floor.open(second);
				return undefined;
			},
			close() {
				floor.close();
				engine.traffic.roll();
			},
			handle(at, event) {
				if (event.kind === 'read-meter') observed = floor.snapshot().served;
				else floor.handle(at, event);
			},
		},
		7143,
	);
	floor = new InfrastructureRuntime(
		plan,
		{ duration: 4, requests: [{ at: 1, until: 3, service: 'web', rate: 50, deadline: 200 }] },
		engine,
	);
	engine.schedule(2000, { kind: 'read-meter' });
	engine.advanceTo(3500);
	expect(observed).toBe(50);
	expect(floor.now).toBe(engine.now);
	expect(floor.snapshot().served).toBe(100);
	expect(floor.traffic).toBe(engine.traffic);
	expect(engine.traffic.replyFlow.get('fiber-West>h')).toBe(50);
});
