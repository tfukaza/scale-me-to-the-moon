import { describe, expect, it } from 'vitest';
import { duration, initialPolicy, ScalingTrial, type Contract } from '../scaling';

function run(trial: ScalingTrial, until = duration) {
	while (trial.time < until) trial.tick();
	return trial.snapshot();
}
function appTrial(contract: Contract, minimum: number, committed = 0) {
	const policy = initialPolicy(contract);
	Object.assign(policy.app, { columns: 3, rows: 2, minimum, maximum: 6, auto: true });
	policy.committed = committed;
	return new ScalingTrial(contract, policy);
}

describe('scaling contracts', () => {
	it('expands the live footprint without resetting the clock or admitting excess copies', () => {
		const trial = new ScalingTrial('feature', initialPolicy('feature'));
		run(trial, 14);
		trial.expandGroup('app', 2, 1);
		trial.addCopy();
		trial.expandGroup('app', 1, 1);
		trial.expandGroup('app', 7, 1);
		trial.addCopy();
		expect(trial.snapshot()).toMatchObject({
			time: 14,
			apps: [{ phase: 'ready' }, { phase: 'starting' }],
		});
	});
	it('warms a manual copy before sharing the existing traffic', () => {
		const p = initialPolicy('feature');
		Object.assign(p.app, { columns: 2, maximum: 2 });
		const trial = new ScalingTrial('feature', p);
		trial.addCopy();
		trial.addCopy();
		expect(run(trial, 4).apps[1]).toMatchObject({ phase: 'starting', remaining: 1, requests: 0 });
		expect(run(trial, 5).apps[1].phase).toBe('ready');
		expect(run(trial, 6).apps.map((c) => c.requests)).toEqual([21, 21]);
	});
	it('replays the same crowd, rewarding warm capacity and draining during the lull', () => {
		const cold = run(appTrial('feature', 1));
		const warm = appTrial('feature', 2);
		let drained = false;
		while (warm.time < duration) {
			warm.tick();
			drained ||= warm.snapshot().apps.some((c) => c.phase === 'draining');
		}
		const result = warm.snapshot();
		expect(drained).toBe(true);
		expect(result.total).toBe(cold.total);
		expect(result.passed).toBe(true);
		expect(cold.passed).toBe(false);
		expect(run(appTrial('feature', 2))).toEqual(result);
		warm.tick();
		expect(warm.snapshot()).toEqual(result);
	});
	it('separates the full-term commitment from readiness and burst rental', () => {
		const make = (reserved: number) => {
			const p = initialPolicy('lease');
			Object.assign(p.app, { columns: 1, rows: 3, minimum: 2, maximum: 3, auto: true });
			p.committed = reserved;
			return new ScalingTrial('lease', p);
		};
		const rented = run(make(0));
		const committed = run(make(2));
		expect(committed.onTime).toBe(rented.onTime);
		expect(committed.cost).toBeCloseTo(rented.cost - 12);
		expect(committed.passed).toBe(true);
		expect(rented.passed).toBe(false);
		const empty = appTrial('lease', 1, 3);
		expect(run(empty, 5)).toMatchObject({ unused: 1, commitment: 18, burst: 0 });
	});
	it('enforces replica readiness, read-after-write consistency and primary write capacity', () => {
		function database(contract: Contract, route: 'public' | 'all') {
			const p = initialPolicy(contract);
			Object.assign(p.replica, { columns: 2, rows: 2, minimum: 4, maximum: 4 });
			p.readRoute = route;
			return new ScalingTrial(contract, p);
		}
		const publicReads = database('readers', 'public');
		expect(run(publicReads, 6).replicas.every((c) => c.requests === 0 && c.phase === 'starting')).toBe(
			true,
		);
		expect(run(publicReads).passed).toBe(true);
		const stale = run(database('readers', 'all'));
		expect(stale.percent).toBe(100);
		expect(stale.passed).toBe(false);
		expect(stale.authorTrace).toContain('Launch planned');
		expect(run(database('editors', 'public')).passed).toBe(false);
		const p = initialPolicy('editors');
		p.primaryLevel = 4;
		expect(run(new ScalingTrial('editors', p)).passed).toBe(true);
	});
});

it('replaces a crashed minimum copy and reports no ready targets while it boots', () => {
	const trial = new ScalingTrial('feature', initialPolicy('feature'));
	trial.tick();
	trial.crashApp();
	expect(trial.snapshot().apps[0].phase).toBe('starting');
	expect(run(trial,3).trace).toContain('503');
	expect(run(trial,7).apps[0]).toMatchObject({phase:'ready',requests:42});
});

it('retunes the lease to permit autoscaling and a prewarmed third copy while rejecting the static reservation', () => {
	const p = initialPolicy('lease');
	Object.assign(p.app, { columns: 1, rows: 3, minimum: 3, maximum: 3 });
	p.committed = 3;
	expect(run(new ScalingTrial('lease', p))).toMatchObject({ cost: 18, percent: 100, passed: false });

	Object.assign(p.app, { minimum: 2, auto: true });
	p.committed = 2;
	const automatic = run(new ScalingTrial('lease', structuredClone(p)));
	expect(automatic).toMatchObject({ cost: 16.4, passed: true });
	const prewarm = new ScalingTrial('lease', p);
	run(prewarm, 8);
	prewarm.addCopy();
	expect(run(prewarm)).toMatchObject({ cost: 17.6, passed: true });
	expect(prewarm.snapshot().percent).toBeGreaterThan(automatic.percent);
});

it('bills graceful drainage until completion and marks injected crashes as practice', () => {
	function play(profile: 'drain' | 'crash') {
		const p = initialPolicy('lease');
		Object.assign(p.app, { columns: 1, rows: 3, minimum: 1, maximum: 3 });
		p.committed = 2;
		const trial = new ScalingTrial('lease', p);
		const remove = () => profile === 'drain' ? trial.drainApp() : trial.crashApp();
		run(trial, 7);
		trial.addCopy();
		trial.addCopy();
		run(trial, 30);
		remove();
		remove();
		const phases = trial.snapshot().apps.map(copy => copy.phase);
		run(trial, 37);
		trial.addCopy();
		run(trial, 52);
		remove();
		return { phases, result: run(trial) };
	}
	const graceful = play('drain');
	expect(graceful.phases).toEqual(['ready', 'draining', 'draining']);
	expect(graceful.result).toMatchObject({ cost: 16.8, percent: 100, practice: false, passed: true });
	expect(play('crash').result).toMatchObject({ cost: 16.6, practice: true, metTerms: true, passed: false });
});

it('locks the reservation from the start of traffic until the close', () => {
	const p = initialPolicy('lease');
	p.committed = 1;
	const trial = new ScalingTrial('lease', p);
	run(trial, 59);
	p.committed = 0;
	expect(run(trial)).toMatchObject({ cost: 6, commitment: 6, reserved: 1, burst: 0 });
});
