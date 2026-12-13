import { describe, expect, it } from 'vitest';
import { CityWorld } from '../city/world';

/** What the floor and the panels read, and the plain state behind them. */
const seen = (city: CityWorld) => JSON.parse(JSON.stringify([city.metrics(), city.scorecard(), JSON.parse(city.save())]));

describe('the Everything Floor on the engine clock', () => {
	it('plays the same in slices of any size as in whole seconds', () => {
		for (const step of [50, 7, 1000 / 3]) {
			const whole = new CityWorld(), sliced = new CityWorld();
			for (let second = 0; second < 40; second++) {
				whole.tick();
				for (let at = second * 1000 + step; at < (second + 1) * 1000; at += step) sliced.advanceTo(at);
				sliced.advanceTo((second + 1) * 1000);
				expect(sliced.s.time).toBe(second + 1);
				expect(sliced.metrics(), step + ' ms, second ' + second).toEqual(whole.metrics());
			}
			expect(sliced.now).toBe(40_000);
			expect(seen(sliced)).toEqual(seen(whole));
		}
	});

	it('moves requests while the second is under way, and scores them when it closes', () => {
		const city = new CityWorld();
		city.advanceTo(300);
		expect(city).toMatchObject({ now: 300, s: { time: 0 } });
		expect(city.s.offered).toBeGreaterThan(0);
		expect(city.packets.legs.length).toBeGreaterThan(0);
		expect(city.s.score.elapsed).toBe(0);
		city.advanceTo(1000);
		expect(city.s).toMatchObject({ time: 1, score: { elapsed: 1 } });
		expect(city.s.cost).toBeGreaterThan(0);
	});

	it('reopens a save taken at any moment and goes on as if it had never stopped', () => {
		const control = new CityWorld();
		let city = new CityWorld();
		for (const at of [730, 4_512.5, 12_345, 13_000, 13_001, 20_999, 27_640]) {
			city.advanceTo(at);
			const saved = JSON.parse(city.save());
			expect(city.now).toBe(at);
			expect(saved).toMatchObject({ time: Math.floor(at / 1000), events: [], clock: { now: at } });
			// Inside a second the save carries what the second has used; between two seconds there is nothing to carry.
			expect(!!saved.second).toBe(at % 1000 !== 0);
			city = CityWorld.load(JSON.stringify(saved));
			expect(city.now).toBe(at);
		}
		for (const each of [city, control]) each.advanceTo(45_000);
		expect(seen(city)).toEqual(seen(control));
		expect(city.s.served).toBeGreaterThan(0);
	});

	it('reopens a save from before the engine, which kept its requests in flight beside the state', () => {
		const city = new CityWorld(), control = new CityWorld();
		for (let second = 0; second < 9; second++) city.tick();
		const { clock, ...state } = JSON.parse(city.save());
		const legacy = { ...state, events: clock.events.filter((event: { value: object }) => !('clock' in event.value)) };
		expect(legacy.events.length).toBeGreaterThan(0);
		const reopened = CityWorld.load(JSON.stringify(legacy));
		for (const each of [reopened, control]) each.advanceTo(30_000);
		expect(seen(reopened)).toEqual(seen(control));
	});

	it('sends a hand-made request at the moment it is made', () => {
		const city = new CityWorld();
		city.advanceTo(5_400);
		const before = city.s.offered;
		city.act('read');
		expect(city.s.offered).toBe(before + 1);
		city.advanceTo(6_000);
		expect(city.s.lastManual).toMatchObject({ operation: 'read' });
		expect(city.s.lastManual!.ms).toBeLessThan(600);
		// A practice run on a copy of the floor leaves the floor itself where it was.
		const state = JSON.stringify(city.s);
		city.advanceTo(6_250);
		const mid = JSON.stringify(city.s), offered = city.s.offered;
		expect(city.testTraffic('Reader', 5)).toHaveLength(5);
		expect(JSON.stringify(city.s)).toBe(mid);
		expect(city).toMatchObject({ now: 6_250, s: { offered } });
		expect(mid).not.toBe(state);
	});

	it('ends a drill by putting the tripped equipment back in service', () => {
		const city = new CityWorld();
		city.advanceTo(3_000);
		const target = city.s.layout.units.find(unit => unit.role === 'app')!;
		expect(city.tripTarget(target.id)).toBe(true);
		expect(target.online).toBe(false);
		const end = city.s.drillWindow!.end;
		city.advanceTo(end * 1000 - 500);
		expect(target.online).toBe(false);
		city.advanceTo(end * 1000);
		expect(target.online).toBe(true);
	});
});
