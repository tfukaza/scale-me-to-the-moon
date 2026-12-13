import { describe, expect, it } from 'vitest';
import type { Incident } from '../../../factory/incidents';
import { Faults, type SiteOutage } from '../faults';

const outage: Incident = { kind: 'app-outage', seed: 1, start: 10, end: 22, target: 'app1', label: 'App server 01' };
const compaction: Incident = { kind: 'disk-pressure', seed: 1, start: 10, end: 25, target: 'db1', label: 'Primary database' };

describe('Faults', () => {
	it('takes only the outage target down, and only inside its window', () => {
		const faults = new Faults(() => outage);
		expect(faults.down('app1', 9_999)).toBe(false);
		expect(faults.down('app1', 10_000)).toBe(true);
		expect(faults.down('app1', 21_999)).toBe(true);
		expect(faults.down('app1', 22_000)).toBe(false);
		expect(faults.down('app2', 15_000)).toBe(false);
		expect(faults.strikes('app1')).toBe(true);
		expect(faults.strikes('app2')).toBe(false);
	});

	it('reads the incident live, so one scheduled later applies at once', () => {
		let incident: Incident | null = null;
		const faults = new Faults(() => incident);
		expect(faults.down('app1', 15_000)).toBe(false);
		incident = outage;
		expect(faults.down('app1', 15_000)).toBe(true);
	});

	it('counts a machine cut off for another reason as down', () => {
		const faults = new Faults(() => null, (id, at) => id === 'fiber1' && at < 5_000);
		expect(faults.down('fiber1', 4_000)).toBe(true);
		expect(faults.down('fiber1', 5_000)).toBe(false);
	});

	it('slows the compacting machine without taking it down', () => {
		const faults = new Faults(() => compaction);
		expect(faults.throttled('db1', 12_000)).toBe(true);
		expect(faults.throttled('db1', 25_000)).toBe(false);
		expect(faults.down('db1', 12_000)).toBe(false);
		expect(faults.lostAt('db1', 9_000, 12_000)).toBeUndefined();
	});

	it('loses work that is held when the power goes, at that moment', () => {
		const faults = new Faults(() => outage);
		expect(faults.lostAt('app1', 9_900, 10_050)).toBe(10_000);
		// Work that finishes exactly as the power goes is complete.
		expect(faults.lostAt('app1', 9_900, 10_000)).toBeUndefined();
		expect(faults.lostAt('app1', 9_000, 9_500)).toBeUndefined();
	});

	it('loses work that arrives with the power off as it arrives', () => {
		const faults = new Faults(() => outage);
		expect(faults.lostAt('app1', 15_000, 15_011)).toBe(15_000);
		expect(faults.lostAt('app1', 22_000, 22_011)).toBeUndefined();
		expect(faults.lostAt('app2', 15_000, 15_011)).toBeUndefined();
	});

	it('routes around the target a moment after the outage starts and ends', () => {
		const faults = new Faults(() => outage);
		expect(faults.rerouted(10_000)).toBe(false);
		expect(faults.rerouted(10_025)).toBe(true);
		expect(faults.rerouted(22_024)).toBe(true);
		expect(faults.rerouted(22_025)).toBe(false);
		expect(new Faults(() => null).rerouted(15_000)).toBe(false);
	});
});

const siteA: SiteOutage = { site: 'Site A', machines: new Set(['app-a', 'db-a']), start: 6000, end: 12000 };

describe('Faults site outages', () => {
	const faults = new Faults(() => null, () => false, () => [siteA]);
	it('takes every machine of the site down for the outage only', () => {
		expect(faults.down('app-a', 5999)).toBe(false);
		expect(faults.down('app-a', 6000)).toBe(true);
		expect(faults.down('db-a', 11999)).toBe(true);
		expect(faults.down('app-a', 12000)).toBe(false);
		expect(faults.down('app-b', 8000)).toBe(false);
	});
	it('drops work under way when the power goes, and work that arrives while it is off', () => {
		expect(faults.lostAt('app-a', 5900, 6100)).toBe(6000);
		expect(faults.lostAt('app-a', 7000, 7050)).toBe(7000);
		expect(faults.lostAt('app-a', 5000, 5900)).toBeUndefined();
		expect(faults.lostAt('app-b', 5900, 6100)).toBeUndefined();
	});
	it('routes around the site only once routing has noticed, and until it has noticed the end', () => {
		expect(faults.outageAt(6000)).toBeUndefined();
		expect(faults.outageAt(6100)).toBe(siteA);
		expect(faults.outageAt(12010)).toBe(siteA);
		expect(faults.outageAt(12100)).toBeUndefined();
	});
});
