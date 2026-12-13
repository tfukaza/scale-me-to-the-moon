import { Engine } from '../game/engine/engine';
import { messageHopMs } from '../game/traffic';
import { evaluateAccess, type AccessDecision } from '../game/resources/policy';
import type { AccessRequest, AccessScenario, AccessSettings } from './access-scenarios';
import { CustomerMonitor } from './monitor';

export const accessDecisionLabels: Record<AccessDecision, string> = {
	allowed: 'Allowed',
	'sign-in-required': 'Sign-in required',
	'reauthentication-required': 'Re-authentication required',
	forbidden: 'Forbidden',
};

export interface AccessTrace {
	readonly request: AccessRequest;
	readonly resourceLabel: string;
	readonly decision: AccessDecision;
	readonly output?: string | number;
	readonly before: string | number;
	readonly after: string | number;
	readonly source: 'cache' | 'store' | 'policy';
	readonly checks: readonly string[];
	readonly correct: boolean;
}

interface PolicyCheck {
	readonly correct: number;
	readonly passed: boolean;
}

export class AccessSession {
	readonly settings: AccessSettings;
	/** The session's clock. Each second closes by answering the requests authored for that moment. */
	private readonly engine: Engine<never>;
	/** Every request as it crosses the floor. */
	get traffic() { return this.engine.traffic; }
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	/** The machines the request being executed calls from the edge, in order. */
	private readonly calls: string[] = [];
	private sent = 0;
	readonly duration: number;
	private readonly values = new Map<string, string | number>();
	private readonly cache = new Map<string, string | number>();
	private readonly traces: AccessTrace[] = [];
	private readonly monitor = new CustomerMonitor();
	private readonly issueCounts = new Map<string, number>();
	private readonly policyChanges = new Map<number, AccessSettings>();
	private qualification?: PolicyCheck;
	private next = 0;
	private correct = 0;
	private releases = 0;
	private unwantedWrites = 0;
	/** The whole seconds played. */
	get time() { return Math.floor(this.engine.now / 1000); }
	/** The clock in simulated ms. */
	get now() { return this.engine.now; }

	constructor(readonly scenario: AccessScenario, settings = scenario.defaults) {
		this.settings = { ...settings };
		for (const resource of scenario.resources) this.values.set(resource.id, resource.value);
		this.duration = scenario.requests.at(-1)!.at + 1;
		this.engine = new Engine<never>({
			open: () => undefined,
			close: () => this.receive(),
			handle() {},
		}, 7143, { durationMs: this.duration * 1000 });
	}

	get done() {
		return this.time >= this.duration;
	}

	changePolicy(settings: Partial<AccessSettings>) {
		if (this.done) return;
		Object.assign(this.settings, settings);
		if (this.time > 0) this.policyChanges.set(this.time, { ...this.settings });
	}

	/** Plays the next second. */
	tick() { this.advanceTo((this.time + 1) * 1000); }

	/**
	 * Plays up to `ms`, in slices of any size: the requests of a second are received as the clock reaches it. As
	 * the session ends, the policy in force is checked against every request from the start.
	 */
	advanceTo(ms: number) {
		if (this.done) return;
		this.engine.advanceTo(ms);
		if (!this.done) return;
		const trial = new AccessSession(this.scenario, this.settings);
		trial.engine.advanceTo(trial.duration * 1000);
		this.qualification = {
			correct: trial.correct,
			passed: trial.correct === this.scenario.requests.length,
		};
	}

	private receive() {
		while (this.scenario.requests[this.next]?.at === this.time)
			this.execute(this.scenario.requests[this.next++]);
		this.traffic.roll();
	}

	finish() {
		while (!this.done) this.tick();
	}

	get roles() { return [...new Set(this.scenario.requests.map(r => r.actorLabel))]; }
	testTraffic(role: string, count: 1 | 5) {
		const requests = this.scenario.requests.filter(r => r.actorLabel === role);
		if (!requests.length) return [];
		const trial = new AccessSession(this.scenario, this.settings);
		for (let i = 0; i < count; i++) trial.execute(requests[i % requests.length]);
		return trial.traces.map(t => t.request.label + ' · ' + t.decision + ' · ' + t.resourceLabel);
	}

	private exchange(from: string, to: string) {
		if (from === 'edge') this.calls.push(to);
	}

	/** Plays the request just executed: in to the edge, each call the edge made, and the reply back out. */
	private record(request: AccessRequest) {
		const id = ++this.sent;
		// Requests arriving in the same second leave a little apart so each can be followed.
		let t = this.time * 1000 + (id % 12) * 60;
		const packet = { id, kind: request.operation === 'write' ? 'edit' as const : 'read' as const, key: request.resource };
		this.traffic.count('clients>edge');
		this.traffic.leg(packet, 'clients', 'edge', t, t + messageHopMs);
		t += messageHopMs;
		this.traffic.stay(packet, 'edge', t, t, t + 6);
		t += 6;
		for (const to of this.calls) t = this.traffic.visit(packet, 'edge', to, t);
		this.traffic.countReply('clients>edge');
		this.traffic.leg(packet, 'clients', 'edge', t, t + messageHopMs, true);
		this.traffic.end(id, t + messageHopMs, false);
	}

	private execute(request: AccessRequest) {
		this.calls.length = 0;
		this.run(request);
		this.record(request);
	}

	private run(request: AccessRequest) {
		const resource = this.scenario.resources.find((row) => row.id === request.resource)!;
		const before = this.values.get(request.resource)!;
		const check = () => evaluateAccess(this.settings[request.operation], request.actor, resource.ownerId, resource.reportReaderId);
		const cached = this.scenario.cached && request.operation === 'read';
		const checks: string[] = [];
		let decision: AccessDecision = 'allowed';
		let source: AccessTrace['source'] = 'policy';
		let output: string | number | undefined;
		let after = before;

		this.exchange('clients', 'edge');
		if (!cached || this.settings.cacheOrder === 'before-cache') {
			decision = check();
			checks.push('Policy checked');
		}
		if (cached && decision === 'allowed') {
			this.exchange('edge', 'cache');
			output = this.cache.get(request.resource);
			checks.push(output === undefined ? 'Cache miss' : 'Cache hit');
			if (output !== undefined) source = 'cache';
			else if (this.settings.cacheOrder === 'after-miss') {
				decision = check();
				checks.push('Policy checked after miss');
			}
		}
		if (decision === 'allowed' && output === undefined) {
			this.exchange('edge', 'store');
			source = 'store';
			if (request.operation === 'write' && request.update !== undefined) {
				after = request.update;
				this.values.set(request.resource, after);
				this.cache.delete(request.resource);
			}
			output = after;
			if (cached) this.cache.set(request.resource, output);
		}
		if (decision === 'sign-in-required') output = resource.releasePage;

		const correct = decision === request.expected && output === request.expectedValue;
		this.traces.push({
			request, resourceLabel: resource.label, before, after, output, decision, source, checks, correct,
		});
		const key = [request.actor.id, request.operation, request.resource, request.expected].join('/');
		if (correct) {
			this.correct++;
			if (this.issueCounts.delete(key)) {
				const outcome = decision === 'allowed' ? 'The requested action now succeeds.' : 'The protected access is now blocked.';
				this.monitor.resolve(this.time, key, request.actorLabel + ' · ' + outcome, 'receipt:' + request.at);
			}
			return;
		}
		const released = decision === 'allowed' && request.expected !== 'allowed';
		const wrongWrite = released && request.operation === 'write';
		if (wrongWrite) this.unwantedWrites++;
		else if (released) this.releases++;
		const count = (this.issueCounts.get(key) ?? 0) + 1;
		this.issueCounts.set(key, count);
		const message = wrongWrite
			? request.actorLabel + ' edited ' + resource.label + ' without permission (' + count + ')'
			: released
				? request.actorLabel + ' received ' + resource.label + ' without permission (' + count + ')'
				: request.actorLabel + ' received an unexpected response for ' + resource.label + ' (' + count + ')';
		this.monitor.observe(this.time, {
			key,
			target: 'receipt:' + request.at,
			message,
			detail: request.actorLabel + ' · ' + request.label + ' · ' + accessDecisionLabels[decision],
			critical: released,
		});
	}

	snapshot() {
		const offered = this.scenario.requests.length;
		const trialPassed = this.done && this.correct === offered;
		const market = this.scenario.id === 'market-day' ? this.marketSnapshot() : undefined;
		return {
			time: this.time,
			done: this.done,
			trialPassed,
			passed: trialPassed && !!this.qualification?.passed,
			qualification: this.qualification,
			policy: { ...this.settings },
			policyChanges: Array.from(this.policyChanges, ([at, policy]) => ({ at, policy })),
			correct: this.correct,
			offered,
			releases: this.releases,
			unwantedWrites: this.unwantedWrites,
			traces: this.traces.slice(),
			market,
			resources: this.scenario.resources.map((resource) => ({
				...resource,
				value: this.values.get(resource.id)!,
			})),
			monitor: this.monitor.snapshot([
				{ id: 'correct', label: 'Correct requests', value: this.correct + '/' + offered },
				{ id: 'releases', label: 'Protected releases', value: this.releases },
				{ id: 'writes', label: 'Unauthorized writes', value: this.unwantedWrites },
			], this.time),
		};
	}

	private marketSnapshot() {
		const groups = [
			{ label: 'Guest reads correct', matches: (r: AccessRequest) => r.actor.id === 'guest' },
			{ label: 'Owner edits correct', matches: (r: AccessRequest) => r.operation === 'write' && r.expected === 'allowed' },
			{ label: 'Wrong-listing edits blocked', matches: (r: AccessRequest) => r.operation === 'write' && r.expected === 'forbidden' },
		];
		const rows = groups.map(group => ({ label: group.label, offered: this.scenario.requests.filter(group.matches).length,
			correct: this.traces.filter(trace => group.matches(trace.request) && trace.correct).length }));
		const profiles = ['Guest','Ada','Bo'].map(label => {
			const traces = this.traces.filter(trace => trace.request.actorLabel === label);
			const latest = traces.at(-1);
			return { label, offered: traces.length, correct: traces.filter(trace => trace.correct).length, latest };
		});
		const change = this.traces.at(-1);
		const changingPrice = change?.request.at === this.time && change.before !== change.after ? change.request.resource : undefined;
		return { rows, profiles, changingPrice };
	}
}
