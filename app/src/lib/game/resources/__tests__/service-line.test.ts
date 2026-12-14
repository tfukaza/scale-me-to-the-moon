import { expect, it } from 'vitest';
import { ServiceFlow, type ServiceDemand, type ServiceCapacity } from '../service-line';

const demand: ServiceDemand = {
	output: 'records',
	workerShare: 0.5,
	cacheable: 0,
	deadline: 1,
	pause: { first: 1, last: 1, hours: 2 },
};
const plan: ServiceCapacity = {
	api: true,
	workerFraction: 0.5,
	publish: true,
	throughput: 1,
	offload: 0,
	daily: 1,
	buffer: 4,
};

it('expires old work before admitting new work and drains in arrival order', () => {
	const flow = new ServiceFlow(demand, plan);
	flow.step(0, 3, 5);
	flow.step(1, 3, 5);
	expect(flow.report()).toMatchObject({ pending: 4, rejected: 2, peak: 4 });
	flow.step(2, 5, 5);
	expect(flow.report()).toMatchObject({ expired: 3, rejected: 2, processed: 5, pending: 1, published: 5 });
	flow.step(3, 0, 1);
	expect(flow.report()).toMatchObject({ expired: 3, rejected: 2, processed: 6, pending: 0, published: 6 });
});

it('distinguishes an API response from processing and durable publication', () => {
	const flow = new ServiceFlow(demand, { ...plan, publish: false, buffer: 0 });
	expect(flow.step(0, 8, 10)).toBe(8);
	flow.step(2, 8, 10);
	expect(flow.report()).toMatchObject({ rejected: 8, processed: 8, published: 0, delivered: 0 });
});
