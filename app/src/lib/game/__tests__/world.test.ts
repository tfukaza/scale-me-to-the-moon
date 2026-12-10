import { describe, expect, it } from 'vitest';
import { createWorld, type Phase } from '../world';

type Event = { name: string; follow?: string };
type State = { log: { name: string; id: number; draw: number; at: number }[] };
function session() {
	return createWorld<State, Event, State>({
		initial: () => ({ log: [] }),
		handle(state, event, world) {
			state.log.push({ name: event.name, id: world.allocateId(), draw: world.random(), at: world.timeMs });
			if (event.follow) world.schedule(world.timeMs, { name: event.follow });
		},
		view: state => state,
	}, 19);
}
describe('simulation world', () => {
	it('settles commands, FIFO deliveries, deadlines and observations at the same timestamp', () => {
		const world = session();
		world.schedule(20, { name: 'sample' }, 'sample');
		world.schedule(20, { name: 'timeout' }, 'deadline');
		world.schedule(20, { name: 'arrive', follow: 'reply' });
		world.schedule(20, { name: 'other arrival' });
		world.advanceBefore(20);
		world.apply({ name: 'cut' });
		world.advanceTo(20);
		expect(world.snapshot().log.map(event => event.name)).toEqual(['cut', 'arrive', 'other arrival', 'reply', 'timeout', 'sample']);
		expect(world.pendingEvents()).toHaveLength(0);
	});
	it('replays in-flight work, ids and random draws identically across a JSON save and different advances', () => {
		const live = session();
		for (let i = 1; i < 6; i++) live.schedule(i * 10, { name: String(i), follow: 'reply ' + i });
		live.advanceBefore(30);
		const saved = JSON.parse(JSON.stringify(live.checkpoint()));
		const replay = session();
		replay.restore(saved);
		saved.events[0].value.name = 'modified';
		replay.snapshot().log.length = 0;
		replay.advanceTo(30);
		replay.advanceBefore(49);
		replay.advanceTo(80);
		live.advanceTo(80);
		expect(replay.checkpoint()).toEqual(live.checkpoint());
	});
	it('rejects invalid saved order and backwards time without installing a partial checkpoint', () => {
		const world = session();
		world.advanceBefore(2);
		const before = world.checkpoint();
		for (const phase of ['command', 'impossible' as Phase] as const) {
			expect(() => world.restore({ ...before, events: [
				{ at: 3, value: { name: 'sample' }, phase: 'sample' }, { at: 3, value: { name: 'invalid' }, phase },
			] })).toThrow();
		}
		expect(() => world.advanceTo(1)).toThrow();
		expect(() => world.schedule(1, { name: 'old' })).toThrow();
		expect(world.checkpoint()).toEqual(before);
	});
});
