import { describe, expect, it } from 'vitest';
import { accessScenarios, type AccessSettings } from '../access-scenarios';
import { AccessSession } from '../access-session';
import { cityMap } from '../city/map-view';
import { packBays } from '../city/bay-layout';
import { fitScenarioDeck, ScenarioDeck } from '../city/scenario-deck';
import { CityWorld } from '../city/world';

const [market, members, night] = accessScenarios;

function finish(scenario: (typeof accessScenarios)[number], overrides: Partial<AccessSettings> = {}) {
	const session = new AccessSession(scenario, { ...scenario.defaults, ...overrides });
	session.finish();
	return session.snapshot();
}

describe('Access scenarios', () => {
	it('protects the other store’s listing without blocking public reads or the owner’s edit', () => {
		const mistake = finish(market, { write: 'merchant' });
		expect(mistake.passed).toBe(false);
		expect(mistake.unwantedWrites).toBe(2);
		expect(mistake.resources.find((resource) => resource.id === 'tea')?.value).toBe(99);
		expect(mistake.monitor.history).toContainEqual(expect.objectContaining({ critical: true }));
		const fixed = finish(market, { write: 'owner' });
		expect(fixed.passed).toBe(true);
		expect(fixed.traces[3]).toMatchObject({ decision: 'forbidden', before: 15, after: 15 });
		expect(fixed.traces[3].output).toBeUndefined();
		expect(finish(market, { read: 'owner', write: 'owner' }).passed).toBe(false);
	});

	it('prevents shared cache hits from releasing a preview before authorization', () => {
		const bypass = finish(members, { read: 'member', cacheOrder: 'after-miss' });
		expect(bypass.passed).toBe(false);
		expect(bypass.releases).toBe(6);
		expect(bypass.traces[1]).toMatchObject({ decision: 'allowed', source: 'cache' });
		expect(bypass.traces[1].output).toBe(members.resources[0].value);
		const protectedCache = finish(members, { read: 'member', cacheOrder: 'before-cache' });
		expect(protectedCache.passed).toBe(true);
		const [, guest, member, expired, signedInNonMember, renewed] = protectedCache.traces;
		expect(guest).toMatchObject({ decision: 'sign-in-required', source: 'policy', checks: ['Policy checked'] });
		expect(guest.output).toBe(members.resources[0].releasePage);
		expect(guest.output).not.toBe(members.resources[0].value);
		expect(member).toMatchObject({ decision: 'allowed', source: 'cache', checks: ['Policy checked', 'Cache hit'] });
		expect(expired.decision).toBe('reauthentication-required');
		expect(signedInNonMember.decision).toBe('forbidden');
		expect(renewed.output).toBe(member.output);
		expect(finish(members, { read: 'authenticated' }).passed).toBe(false);
	});

	it('lets the reporting identity read totals while a merchant can change their own price', () => {
		const defaults = finish(night);
		expect(defaults.unwantedWrites).toBe(2);
		expect(defaults.releases).toBe(4);
		expect(finish(night, { read: 'report-worker', write: 'owner' }).passed).toBe(false);
		const fixed = finish(night, { read: 'report-worker-resource', write: 'owner' });
		expect(fixed.passed).toBe(true);
		expect(fixed.traces[1]).toMatchObject({ decision: 'forbidden', before: 16, after: 16 });
		expect(fixed.traces[3]).toMatchObject({ decision: 'allowed', output: 18, before: 16, after: 18 });
		expect(finish(night, { read: 'report-worker', write: 'deny' }).passed).toBe(false);
	});

	it('retains the failed receipt and records genuine recovery after a live policy change', () => {
		const session = new AccessSession(market);
		for (let i = 0; i < 4; i++) session.tick();
		expect(session.snapshot().monitor.bulletin).toMatchObject({ target: 'receipt:4', critical: true });
		session.changePolicy({ write: 'owner' });
		session.finish();
		const frame = session.snapshot();
		expect(frame.traces.find((trace) => trace.request.at === 4)?.after).toBe(99);
		expect(frame.traces.find((trace) => trace.request.at === 14)).toMatchObject({
			decision: 'forbidden', before: 15, after: 15,
		});
		expect(frame.unwantedWrites).toBe(1);
		expect(frame.qualification?.passed).toBe(true);
		expect(frame.passed).toBe(false);
		expect(frame.monitor.history).toContainEqual(expect.objectContaining({
			resolved: true, opened: 14, target: 'receipt:14',
		}));
	});

	const pulsedTrials: { scenario: typeof market; policyAt: (second: number) => Partial<AccessSettings>; fixedScore: number }[] = [
		{
			scenario: market,
			policyAt: (second) => ({ write: [4, 14].includes(second) ? 'owner' : 'any' }),
			fixedScore: 5,
		},
		{
			scenario: members,
			policyAt: (second) => [2, 4, 5, 13, 14, 15].includes(second)
				? { read: 'member', cacheOrder: 'before-cache' }
				: { read: 'any', cacheOrder: 'after-miss' },
			fixedScore: 4,
		},
		{
			scenario: night,
			policyAt: (second) => ({
				read: [3, 6, 7, 15].includes(second) ? 'report-worker-resource' : 'any',
				write: [2, 14].includes(second) ? 'owner' : 'any',
			}),
			fixedScore: 5,
		},
	];
	it.each(pulsedTrials)('checks the installed policy independently of timed changes in $scenario.name', ({ scenario, policyAt, fixedScore }) => {
		const session = new AccessSession(scenario);
		while (!session.done) {
			session.changePolicy(policyAt(session.time + 1));
			session.tick();
		}
		const result = session.snapshot();
		expect(result.trialPassed).toBe(true);
		expect(result.correct).toBe(result.offered);
		expect(result.qualification).toEqual({ correct: fixedScore, passed: false });
		expect(result.passed).toBe(false);
		session.changePolicy({ read: 'deny' });
		expect(session.snapshot().policy).toEqual(result.policy);
	});

	it('uses the same replay and policy in a scenario bay', () => {
		const bay = new ScenarioDeck().byId.get(members.id)!;
		expect(bay.apply({ at: 0, node: '', label: 'Read rule', value: 'member' })).toBe(true);
		expect(bay.apply({ at: 0, node: '', label: 'Check authorization', value: 'before-cache' })).toBe(true);
		while (!bay.trial.done) bay.tick();
		expect(bay.trial.results?.()).toEqual([
			{ label: 'Correct requests', value: '10/10' },
			{ label: 'Protected releases', value: 0 },
			{ label: 'Unauthorized writes', value: 0 },
		]);
	});

	it('keeps packed bay and relay positions when extending an existing grouping', () => {
		const capacities = [7, 3, 3, 4];
		const original = packBays(capacities);
		const extended = packBays([...capacities, 3, 4, 3], capacities.length);
		expect(extended.bays.slice(0, capacities.length)).toEqual(original.bays);
		expect(extended.relays.slice(0, original.relays.length)).toEqual(original.relays);
		expect(extended.relays).toHaveLength(original.relays.length + 1);
	});

	it.each([2, 4])('extends a compact v%s save without moving old machines or restoring a cut cable', (version) => {
		const world = new CityWorld();
		const deck = new ScenarioDeck();
		fitScenarioDeck(world, deck);
		const accessIds = new Set(accessScenarios.map((scenario) => scenario.id));
		const formerBays = deck.racks.filter((rack) => !accessIds.has(rack.spec.id));
		const newRelay = deck.byId.get(market.id)!.relay;
		const previousCable = world.s.layout.cables.find((cable) => cable.from === 'floor-relay-0')!;
		world.removeCable(previousCable.id);
		world.s.layout.cables = world.s.layout.cables.filter((cable) => cable.from !== newRelay);
		world.s.layout.units = world.s.layout.units.filter((node) => node.id !== newRelay);
		const site = world.s.layout.sites[0];
		site.bayLayoutVersion = version;
		delete site.bayCount;
		site.height = site.bayStart! + Math.max(...formerBays.map((rack) => rack.origin.y + rack.layout.height));
		const oldUnits = structuredClone(world.s.layout.units);
		const loaded = fitScenarioDeck(CityWorld.load(world.save()), deck);
		expect(loaded.s.layout.sites[0]).toMatchObject({
			bayStart: site.bayStart, bayLayoutVersion: 4, bayCount: deck.racks.length,
		});
		expect(loaded.s.layout.units.slice(0, oldUnits.length)).toEqual(oldUnits);
		expect(loaded.net.cables.has(previousCable.id)).toBe(false);
		expect(loaded.net.units.has(newRelay)).toBe(true);
		const map = cityMap(loaded, deck).board;
		const platform = map.platforms![0];
		const accessNodes = map.nodes.filter((node) => accessIds.has(node.id.split('/')[0]));
		expect(accessNodes).toHaveLength(10);
		for (const node of accessNodes) expect(node.y).toBeLessThan(platform.y + platform.height);
		const saved = loaded.save();
		expect(fitScenarioDeck(loaded, deck).save()).toBe(saved);
	});
});

describe('the access session clock', () => {
	it('answers each second’s requests as that second closes, in plain milliseconds', () => {
		const session = new AccessSession(market);
		expect(session.time).toBe(0);
		session.tick();
		expect(session.time).toBe(1);
		expect(session.traffic.now).toBe(1000);
		// The first request is authored for second 1 and is answered when that second closes.
		expect(session.snapshot().traces).toHaveLength(1);
		const first = session.traffic.legs[0];
		expect(first.t0).toBeGreaterThanOrEqual(1000);
		expect(first.t0).toBeLessThan(2000);
	});

	it('stops at the end of the script and then replays the final policy once', () => {
		const session = new AccessSession(market, { ...market.defaults, write: 'owner' });
		for (let n = 0; n < 60; n++) session.tick();
		expect(session.done).toBe(true);
		expect(session.time).toBe(session.duration);
		expect(session.snapshot().qualification).toEqual({ correct: market.requests.length, passed: true });
	});

	it('applies a policy change to the requests that arrive after it', () => {
		const session = new AccessSession(market, { ...market.defaults, write: 'merchant' });
		session.tick(); session.tick();
		session.changePolicy({ write: 'owner' });
		session.finish();
		const end = session.snapshot();
		expect(end.policyChanges).toEqual([{ at: 2, policy: { ...market.defaults, write: 'owner' } }]);
		// The run changed its rules midway, so the fixed-policy replay passes even if the live run did not.
		expect(end.qualification?.passed).toBe(true);
	});
});
