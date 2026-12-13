import { describe, expect, it } from 'vitest';
import { starter } from '../../../factory/topology';
import { makeFloor } from './floor';

describe('Forwarder', () => {
	it('sends requests to its eligible targets in turn', () => {
		const floor = makeFloor(starter('connected'));
		const apps = [floor.request(), floor.request(), floor.request()].map(trace => trace.steps[1].node);
		expect(apps).toEqual(['app1', 'app2', 'app1']);
	});

	it('answers 503 itself when it has no eligible target', () => {
		const board = starter('connected');
		board.links = board.links.filter(([from]) => from !== 'lb1');
		const floor = makeFloor(board);
		const trace = floor.request();
		expect(trace).toMatchObject({ ok: false, status: 503 });
		expect(trace.failure).toContain('No eligible web target at Load balancer.');
		// The refusal still travels back to the caller as a reply.
		expect(trace.replies?.map(reply => reply.lost)).toEqual([false]);
	});
});
