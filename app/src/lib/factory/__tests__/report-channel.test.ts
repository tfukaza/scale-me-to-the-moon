import { describe, expect, it } from 'vitest';
import { ReportChannel, newChannel } from '../report-channel';

const channel = (state = newChannel(2, 2), online = true, second?: 'begin' | 'resume') =>
	new ReportChannel(state, online, 'Reporting store', 'report', second);

describe('ReportChannel', () => {
	it('delivers up to its bandwidth, queues a buffered send and drops the rest', () => {
		const state = newChannel(2, 2), route = channel(state);
		expect([1, 2, 3, 4, 5].map(id => route.send(id, true))).toEqual(['delivered', 'delivered', 'queued', 'queued', 'full']);
		expect(route.send(6, false)).toBe('full');
		expect(route.delivered).toEqual([1, 2]);
		expect(state).toMatchObject({ queue: [3, 4], sent: 2, lastSent: 2, drops: 2, lastDrops: 2 });
	});

	it('refuses everything while it is offline and keeps its queue', () => {
		const state = newChannel(2, 2);
		state.queue.push(7);
		const route = channel(state, false);
		expect(route.send(1, true)).toBe('offline');
		expect(route.delivered).toEqual([]);
		expect(state).toMatchObject({ queue: [7], sent: 0, drops: 0 });
	});

	it('starts each second by sending what waited, within its bandwidth', () => {
		const state = newChannel(2, 4);
		state.queue.push(1, 2, 3);
		state.lastSent = 2;
		state.lastDrops = 1;
		const route = channel(state);
		expect(route.delivered).toEqual([1, 2]);
		expect(state).toMatchObject({ queue: [3], sent: 2, lastSent: 2, lastDrops: 0 });
		// The second's bandwidth is spent by the queue it drained.
		expect(route.send(4, false)).toBe('full');
	});

	it('keeps what a second has delivered in its state only when the second is begun to be resumed', () => {
		const plain = newChannel(2, 2);
		channel(plain).send(1, false);
		expect(plain.delivered).toBeUndefined();
		const kept = newChannel(2, 2), route = channel(kept, true, 'begin');
		route.send(1, false);
		expect(kept.delivered).toEqual([1]);
		expect(JSON.parse(JSON.stringify(kept)).delivered).toEqual([1]);
	});

	it('resumes a second without starting its meters again or sending the queue a second time', () => {
		const state = newChannel(2, 4);
		state.queue.push(1);
		const begun = channel(state, true, 'begin');
		expect(begun.send(2, true)).toBe('delivered');
		expect(begun.send(3, true)).toBe('queued');
		const saved = JSON.parse(JSON.stringify(state));
		const resumed = channel(saved, true, 'resume');
		expect(resumed.delivered).toEqual([1, 2]);
		expect(saved).toMatchObject({ queue: [3], sent: 2, lastSent: 2 });
		// The bandwidth already used this second still counts.
		expect(resumed.send(4, true)).toBe('queued');
		expect(saved.delivered).toEqual([1, 2]);
		// The next second begins afresh.
		const next = channel(saved, true, 'begin');
		expect(next.delivered).toEqual([3, 4]);
		expect(saved.delivered).toEqual([3, 4]);
	});

	it('begins a second when asked to resume a channel that has none under way', () => {
		const state = newChannel(2, 2);
		state.queue.push(1);
		state.lastSent = 2;
		const route = channel(state, true, 'resume');
		expect(route.delivered).toEqual([1]);
		expect(state).toMatchObject({ delivered: [1], lastSent: 1 });
	});
});
