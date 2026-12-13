import { ReturnDelivery } from '../../game/return-delivery';
import type { Traffic, Packet } from '../../game/traffic';
import type { EventScheduler } from '../../game/world';
import { ConnectionPool, defaultPoolWaitMs, flatQueryMs } from '../connection-pool';
import {
	equipment,
	inFlight,
	transitDelay,
	type Transit,
	type Network,
	type Cable,
	type Unit,
	type Role,
} from './network';
import { append, upload, type Operation, type Request, type StreamKind } from './operations';
import type { CityState, CityEvent, CitySample, CitySecond } from './state';
import { advancePrivateWork, type RenderRecord } from './background';
import { scoreOffer, scoreReply } from './score';
import { cacheIsLive, cacheLookup } from '../cache-policy';
import {
	checkCityAccess,
	cityAccessJobs,
	cityAccessRule,
	cityActors,
	cityDecisionLabels,
	cityListings,
	guestPreview,
	newCatalog,
	privatePreview,
	type CityAccessCheck,
	type CityAccessImpact,
	type CityAccessOutcome,
	type CityAccessResult,
} from './access';

/** The engine that hosts the city's requests: its clock, its event queue, its ids and its traffic record. */
/** How long a rack's health report takes from its machine to the relay beside the bay. */
const reportHopMs = 3;
/** Connections a city writer lends its callers at once. */
const writerConnections = 2;

export interface CityHost extends EventScheduler<CityEvent> {
	readonly now: number;
	readonly traffic: Traffic;
	allocateId(): number;
	/** Visits every event still to come. */
	eachPending(visit: (event: CityEvent) => void): void;
}

/**
 * The requests of the city. Each one is a chain of events on the engine that hosts it: `open` and `close` are the
 * two ends of a second, and `handle` takes each event at its own time.
 */
export class CityTraffic implements RenderRecord {
	private readonly returns: ReturnDelivery<Request, Transit[], 'preview' | 'read' | undefined>;
	private readonly load = new Map<string, number>();
	private readonly gatewayRedirects = new Map<string, number>();
	readonly publicFailures = new Map<Operation, { count: number; target: string; detail: string }>();
	readonly publicSuccesses = new Map<Operation, number>();
	constructor(
		private readonly s: CityState,
		private readonly net: Network,
		private readonly host: CityHost,
		private readonly accessObserved: (result: CityAccessResult) => void,
		private readonly replyObserved?: (sample: CitySample) => void,
	) {
		this.returns = new ReturnDelivery({
			send: (request, wire, at) => {
				const path = this.pathIds(wire);
				if (!path || !this.net.send(path, true)) return null;
				request.trace.push('Reply · ' + path.at(-1)!.to + ' → ' + path.at(-1)!.from);
				return this.travel(request, path, at, true);
			},
			receive: (_, wire) => this.pathIds(wire)?.every(cable => !cable.blocksReply) ?? false,
			schedule: (r, index, due, resume) => this.host.schedule(due,
				{ kind: 'reply', node: '', r, returnIndex: index, resume }),
			consumed: (r, wire, at, resume) => {
				if (!resume) return false;
				r.path.pop();
				const app = this.net.units.get(r.from);
				if (!app) this.fail(r, at, 'Calling app unavailable.');
				else if (resume === 'read') this.hop(r, app, this.readRole(r, app), at);
				else if (r.access?.decision || this.authorize(r, app, at)) this.hop(r, app, 'object', at);
				return true;
			},
			finish: (r, at, delivered) => {
				if (delivered) this.deliver(r, at);
				else this.fail(r, at, r.committed ? 'Acknowledgement lost after commit.' : 'Return path unavailable.');
			},
		});
	}
	get timeMs() { return this.host.now; }
	/** Every request as it crosses the city's cables and waits at its machines. */
	get packets() { return this.host.traffic; }
	/** The meters of a second start from nothing. */
	begin() {
		this.net.clearTraffic();
		this.load.clear();
		this.gatewayRedirects.clear();
		this.publicFailures.clear();
		this.publicSuccesses.clear();
	}
	/** The meters of the second under way, as plain data for a save. */
	meters(): CitySecond {
		return { load: [...this.load], redirects: [...this.gatewayRedirects], failures: [...this.publicFailures],
			successes: [...this.publicSuccesses], cables: [...this.net.traffic], replies: [...this.net.replies] };
	}
	/** Goes on with the second a save was taken in. */
	resume(second: CitySecond) {
		this.begin();
		for (const [id, used] of second.load) this.load.set(id, used);
		for (const [id, count] of second.redirects) this.gatewayRedirects.set(id, count);
		for (const [op, failure] of second.failures) this.publicFailures.set(op, failure);
		for (const [op, id] of second.successes) this.publicSuccesses.set(op, id);
		for (const [id, sent] of second.cables) this.net.traffic.set(id, sent);
		for (const [id, sent] of second.replies) this.net.replies.set(id, sent);
	}
	/** A second opens: retries leave the outbox, and replication and render work move on. */
	open() {
		advancePrivateWork(this.s, this.net, this.host, (from, kind, value, deleted) =>
			this.publishEvent(from, kind, value, deleted),
		this);
	}
	/** A health report as a background packet: from `sender` to its relay, then along `route` to the log, from `at`. */
	report(sender: string | undefined, route: readonly Cable[], at: number) {
		const packet = this.packets.background();
		let t = at;
		if (sender) this.packets.leg(packet, sender, route[0].from, t, t += reportHopMs);
		for (const c of route) this.packets.leg(packet, c.from, c.to, t, t += c.latency);
		this.packets.end(packet.id, t, false);
	}
	/** Object stores in the order they first rendered, so each store's render packets keep their own ids. */
	private readonly renderStores = new Map<string, number>();
	storeNumber(id: string) {
		let number = this.renderStores.get(id);
		if (number === undefined) this.renderStores.set(id, number = this.renderStores.size);
		return number;
	}
	/** A second closes: the last order stays available for retry, along with any older retries still in flight. */
	close() {
		const retrying = new Set<number>();
		this.host.eachPending(event => {
			if (event.kind !== 'sync' && event.r.manual && event.r.operation === 'checkout') retrying.add(event.r.token);
		});
		for (const key in this.s.paymentReceipts) {
			const token = Number(key);
			if (token !== this.s.lastToken && !retrying.has(token)) delete this.s.paymentReceipts[token];
		}
	}
	act(
		op: Operation,
		options: { retry?: boolean; at?: number; manual?: boolean; access?: CityAccessCheck } = {},
	) {
		const s = this.s,
			id = this.host.allocateId(),
			start = options.at ?? this.host.now;
		s.serial = id;
		const token = options.retry && s.lastToken ? s.lastToken : id;
		if (op === 'checkout' && options.manual !== false) s.lastToken = token;
		const role = op === 'private-report' ? 'log' : 'fiber';
		const inputs = s.layout.units.filter((n) => n.role === role);
		const input = inputs[(id - 1) % inputs.length];
		const r: Request = {
			id,
			operation: op,
			start,
			key: 0,
			token,
			manual: options.manual !== false,
			from: input?.id ?? '',
			path: [],
			trace: [],
			visits: [],
			access: options.access,
		};
		if (r.access) r.trace.push(cityActors[r.access.actor].label + ' · ' + cityAccessJobs[r.access.job].label);
		if (op === 'redirect' && s.latestShort) r.short = { ...s.latestShort };
		s.offered++;
		const drill = s.drillWindow;
		if (drill && id > (drill.afterRequest ?? Infinity) && start < drill.end * 1000) drill.arrivals++;
		scoreOffer(s.score, r);
		this.host.schedule(start, { kind: 'start', r, node: r.from });
	}
	private finish(r: Request, at: number, ok: boolean, detail: string, businessReply = false) {
		this.packets.end(r.id, at, !ok && !businessReply);
		const ms = Math.round(at - r.start),
			s = this.s;
		if (ok) {
			s.served++;
			if (!r.access) this.publicSuccesses.set(r.operation, r.id);
			s.latencies.push(ms);
			if (s.latencies.length > 256) s.latencies.shift();
		} else s.failed++;
		let correct = r.checkoutCorrect;
		const reply = r.headlineReply;
		if (ok && r.operation === 'publish' && reply) s.headlineDataset = reply.dataset;
		const promisedDataset = r.expectedHeadlineDataset ?? reply?.dataset;
		const expectedHeadline = promisedDataset && r.openingHeadlines?.[promisedDataset];
		const fresh = ok && reply && expectedHeadline
			? reply.dataset === promisedDataset && (reply.recoveryEpoch ?? 0) === (expectedHeadline.recoveryEpoch ?? 0) &&
				(reply.version > expectedHeadline.version
					|| (reply.version === expectedHeadline.version && reply.deleted === expectedHeadline.deleted))
			: undefined;
		if (ok && reply && expectedHeadline && reply.dataset !== promisedDataset)
			r.trace.push('Expected dataset ' + promisedDataset + '. Received ' + reply.dataset + '.');
		r.trace.push(detail);
		const sample: CityState['samples'][number] = {
			id: r.id,
			operation: r.operation,
			ok,
			time: s.time,
			ms,
			detail,
			steps: r.trace,
			units: r.visits,
			cacheLookup: r.cacheLookup,
		};
		if (ok && reply && expectedHeadline) {
			sample.headline = { returned: reply.version, expected: expectedHeadline.version, stale: !fresh };
		}
		if (r.access) {
			const expected = checkCityAccess(r.access.job, r.access.actor, undefined, r.access.ownerId);
			let outcome: CityAccessOutcome = 'unavailable';
			if (r.access.violation) outcome = 'violation';
			else if (ok && r.access.impact) outcome = 'allowed';
			else if (ok && r.access.decision && r.access.decision !== 'allowed')
				outcome = expected === r.access.decision ? 'correct-refusal' : 'wrong-refusal';
			correct = outcome === 'violation' || outcome === 'wrong-refusal' ? false
				: outcome === 'correct-refusal' || outcome === 'allowed' ? true : undefined;
			sample.access = { ...r.access, id: r.id, outcome, replied: ok };
			if (outcome !== 'violation') s.access.totals[outcome]++;
			if (outcome !== 'violation') this.accessObserved(sample.access);
			this.rememberAccess(sample);
		}
		const drill = s.drillWindow;
		if (drill && (ok || businessReply) && r.id > (drill.afterRequest ?? Infinity) && r.start < drill.end * 1000) {
			if (at <= drill.end * 1000) drill.replies++;
			else drill.lateReplies = (drill.lateReplies ?? 0) + 1;
		}
		scoreReply(s.score, r, ms, ok || businessReply, correct, fresh, ok);
		s.samples.push(sample);
		if (s.samples.length > 16) s.samples.shift();
		if (r.manual) s.lastManual = sample;
		this.replyObserved?.(sample);
	}
	private pathIds(ids: Transit[]) {
		const path: Cable[] = [];
		for (const hop of ids) {
			const c = this.net.cables.get(hop.id);
			if (!c || (c.epoch ?? 0) !== hop.epoch || !this.net.open(c)) return;
			path.push(c);
		}
		return path;
	}
	private fail(r: Request, at: number, detail: string) {
		this.packets.end(r.id, at, true);
		this.s.routeFailures++;
		if (!r.access) {
			const failure = this.publicFailures.get(r.operation);
			if (failure) failure.count++;
			else this.publicFailures.set(r.operation, { count: 1, target: r.visits.at(-1) ?? r.from, detail });
		}
		this.finish(r, at, false, detail);
	}
	private authorize(r: Request, n: Unit, at: number, ownerId?: string) {
		const access = r.access;
		if (!access) {
			this.fail(r, at, 'Access identity missing.');
			return false;
		}
		access.node ??= n.id;
		access.rule ??= cityAccessRule(this.s.access, access.node, access.job);
		access.ownerId = ownerId;
		access.decision = checkCityAccess(access.job, access.actor, access.rule, ownerId);
		r.trace.push(cityDecisionLabels[access.decision] + ' · ' + n.id);
		if (access.decision === 'allowed') return true;
		if (access.job === 'preview' && access.decision === 'sign-in-required') r.trace.push(guestPreview);
		this.respond(r, at);
		return false;
	}
	private rememberAccess(sample: CityState['samples'][number]) {
		const samples = this.s.accessSamples;
		const existing = samples.findIndex(previous => previous.id === sample.id);
		if (existing >= 0) samples[existing] = sample;
		else samples.push(sample);
		if (samples.length > 16) {
			const oldestOrdinary = samples.findIndex(previous => previous.access?.outcome !== 'violation');
			samples.splice(oldestOrdinary < 0 ? 0 : oldestOrdinary, 1);
		}
	}
	private accessEffect(r: Request, impact: CityAccessImpact, at: number) {
		const access = r.access;
		if (!access) return;
		access.impact = impact;
		if (checkCityAccess(access.job, access.actor, undefined, access.ownerId) === 'allowed') return;
		access.violation = true;
		const state = this.s.access;
		state.totals.violation++;
		if (impact === 'price-change') state.priceChanges++;
		else state.exposures++;
		if (!r.manual && r.start >= this.s.score.start * 1000) this.s.score.violations++;
		const result: CityAccessResult = { ...access, id: r.id, outcome: 'violation', replied: null };
		this.rememberAccess({
			id: r.id, operation: r.operation, ok: false, time: this.s.time, ms: Math.round(at - r.start),
			detail: 'Awaiting reply', steps: [...r.trace], units: [...r.visits], access: result,
		});
		this.accessObserved(result);
	}
	target(from: string, role: Role, ordinal = 0) {
		const eligible = this.net.targets(from, role);
		// A writer is authoritative for its shard. Unavailability cannot redirect a write to another data set.
		if (role === 'writer') {
			const pinned = this.net.units.get(from)?.writerId;
			return pinned ? eligible.find(n => n.id === pinned)
				: eligible[ordinal % Math.max(1, Math.min(eligible.length, this.s.policy.shards))];
		}
		for (let i = 0; i < eligible.length; i++) {
			const n = eligible[(i + ordinal) % eligible.length];
			if (
				this.net.path(from, n.id) &&
				(!this.s.fleets[n.id] || this.ready(n.id) > 0) &&
				!Object.hasOwn(this.s.coldReaders, n.id)
			)
				return n;
		}
	}
	private hop(r: Request, source: Unit, role: Role, at: number) {
		const n =
			role === 'writer' && r.short
				? this.net.targets(source.id, 'writer').find((n) => n.id === r.short!.writer)
				: this.target(
						source.id,
						role,
						role === 'app' ? r.id : role === 'writer' && r.operation === 'shorten' ? r.token : 0,
					);
		const path = n && this.net.path(source.id, n.id);
		if (!n || !path || !this.net.send(path))
			return this.fail(r, at, source.id + ' could not reach an available ' + equipment[role][0] + '.');
		const wire = inFlight(path);
		r.from = source.id;
		r.path.push(wire);
		for (const c of path)
			if (c.trunk) r.trace.push('Cross-site transfer · ' + c.id + ' · ' + c.latency + ' ms');
		this.host.schedule(this.travel(r, path, at), { kind: 'arrive', r, node: n.id, wire });
	}
	private travel(r: Request, path: readonly Cable[], at: number, reply = false) {
		const delay = transitDelay(path);
		r.transportMs = (r.transportMs ?? 0) + delay;
		this.record(r, path, at, reply);
		return at + delay;
	}
	/** Records the request leaving its machine and crossing each cable of `path`; a reply runs the path backwards. */
	private record(r: Request, path: readonly Cable[], at: number, reply: boolean) {
		if (!path.length) return;
		const packet = this.packet(r);
		this.packets.stayBefore(packet, reply ? path.at(-1)!.to : path[0].from, at);
		let t = at;
		for (let i = 0; i < path.length; i++) {
			const c = path[reply ? path.length - 1 - i : i];
			this.packets.leg(packet, c.from, c.to, t, t + c.latency, reply);
			t += c.latency;
		}
	}
	private packet(r: Request): Packet {
		return { id: r.id, kind: r.operation === 'read' || r.operation === 'replica' || r.operation === 'redirect' ? 'read' : 'edit' };
	}

	private readRole(r: Request, app: Unit): 'reader' | 'writer' {
		const share = app.replicaShare;
		if (share === undefined) return this.s.policy.readReplica ? 'reader' : 'writer';
		return (r.id * 37) % 100 < share && this.target(app.id, 'reader') ? 'reader' : 'writer';
	}
	private shortKey(r: Request) {
		return r.short ? r.short.writer + '/' + r.short.key : 'starter/1';
	}
	private respond(r: Request, at: number) {
		this.returns.send(r, r.path, r.path.length - 1, at, undefined);
	}
	private deliver(r: Request, at: number) {
		if (r.businessRejection) return this.finish(r, at, false, r.businessRejection, true);
		if (r.protectedPayload) this.accessEffect(r, 'protected-read', at);
		const expires = (at + this.s.policy.ttl * 1000) / 1000;
		const cacheLifetime = (r.cache && this.net.units.get(r.cache)?.cacheLifetime) || this.s.policy.ttl;
		if (r.access?.job === 'preview' && r.cache && r.previewStore && r.cachePath && this.pathIds(r.cachePath))
			this.s.access.previews[r.cache] = { store: r.previewStore, expires };
		if (r.savedEdge) {
			this.s.edge[r.savedEdge] = expires;
			this.s.edgeKeys[r.savedEdge] = this.shortKey(r);
		}
		if (r.cache && r.version !== undefined && r.cachePath && this.pathIds(r.cachePath))
			this.s.caches[r.cache] = {
				version: r.version,
				recoveryEpoch: r.headlineReply?.recoveryEpoch,
				expires: at / 1000 + cacheLifetime,
				dataset: r.headlineReply?.dataset ?? r.visits.at(-1) ?? '',
			};
		const decision = r.access?.decision;
		this.finish(r, at, true, decision && decision !== 'allowed' ? cityDecisionLabels[decision] : 'Delivered to caller');
	}
	ready(id: string) {
		return this.s.fleets[id]?.copies.filter((c) => c.phase === 'ready').length ?? 1;
	}
	private admit(n: Unit) {
		const f = this.s.fleets[n.id];
		if (f) f.busy++;
		const used = (this.load.get(n.id) ?? 0) + 1;
		this.load.set(n.id, used);
		return !f || used <= this.ready(n.id) * 12;
	}
	private rateLimited(n: Unit, op: Operation) {
		const { limit, redirectLimitPerSecond } = this.s.policy;
		if (limit && (this.load.get(n.id) ?? 0) > 14) return true;
		if (redirectLimitPerSecond === undefined || op !== 'redirect') return false;
		const count = (this.gatewayRedirects.get(n.id) ?? 0) + 1;
		this.gatewayRedirects.set(n.id, count);
		return count > redirectLimitPerSecond;
	}
	private publishEvent(from: string, kind: StreamKind, value: number, deleted?: boolean) {
		const n = this.target(from, 'log');
		const path = n && this.net.path(from, n.id);
		if (!n || !path || !this.net.send(path)) return false;
		append(this.s.logs[n.id], kind, value, this.s.time, deleted);
		return true;
	}
	appendFrom(from: string, kind: StreamKind, value: number, deleted?: boolean) {
		if (kind === 'click') this.s.clicksProduced++;
		let pending = 0;
		for (const item of this.s.outbox) if (item.from === from) pending++;
		if (!pending && this.publishEvent(from, kind, value, deleted)) return;
		if (pending < 256) this.s.outbox.push({ from, kind, value, deleted });
		else this.s.undelivered++;
	}
	private serve(r: Request, n: Unit, at: number) {
		const s = this.s,
			p = s.policy,
			op = r.operation;
		r.visits.push(n.id);
		r.trace.push(equipment[n.role][0] + ' · ' + n.id);
		if (!this.admit(n)) return this.fail(r, at, 'Ready capacity exhausted at ' + n.id + '.');
		switch (n.role) {
			case 'fiber':
				return this.hop(r, n, this.target(n.id, 'gateway') ? 'gateway' : 'app', at);
			case 'gateway': {
				if (r.visits.indexOf(n.id) !== r.visits.length - 1)
					return this.fail(r, at, 'Forwarding loop at ' + n.id + '.');
				if (this.rateLimited(n, op)) {
					s.rateLimited++;
					r.businessRejection = '429 · gateway rate limit';
					return this.respond(r, at);
				}
				if (
					op === 'redirect' &&
					p.edge &&
					cacheIsLive(s.edge[n.id], at / 1000) &&
					s.edgeKeys[n.id] === this.shortKey(r)
				) {
					s.hits++;
					r.trace.push('Edge returned a cached redirect.');
					this.appendFrom(n.id, 'click', r.id);
					return this.respond(r, at);
				}
				return this.hop(r, n, this.target(n.id, 'app', r.id) ? 'app' : 'gateway', at);
			}
			case 'app': {
				if (op === 'price-edit') {
					if (!r.access) return this.fail(r, at, 'Access identity missing.');
					r.access.node = n.id;
					r.access.rule = cityAccessRule(s.access, n.id, 'price');
					return this.hop(r, n, 'writer', at);
				}
				if (op === 'member-preview') {
					const useCache = p.cache && this.target(n.id, 'cache');
					if (useCache && s.access.previewLookupFirst[n.id] && r.access) {
						r.access.node = n.id;
						r.access.rule = cityAccessRule(s.access, n.id, 'preview');
						r.trace.push('Cache lookup started before the member check.');
						return this.hop(r, n, 'cache', at);
					}
					if (!this.authorize(r, n, at)) return;
					return this.hop(r, n, useCache ? 'cache' : 'object', at);
				}
				if (op === 'read' && p.cache && this.target(n.id, 'cache')) return this.hop(r, n, 'cache', at);
				if (op === 'feed' && !p.push) return this.hop(r, n, 'writer', at);
				if (op === 'play' && p.edge && cacheIsLive(s.edge['media-' + n.id], at / 1000)) {
					s.hits++;
					r.trace.push('Edge copy served the playable preview.');
					return this.respond(r, at);
				}
				const roles: Partial<Record<Operation, Role>> = {
					read: this.readRole(r, n),
					subscribe: 'chat',
					replica: 'reader',
					search: 'index',
					nearby: 'index',
					feed: 'chat',
					upload: 'object',
					play: 'object',
				};
				return this.hop(r, n, roles[op] ?? 'writer', at);
			}
			case 'cache': {
				const cached = s.caches[n.id],
					app = this.net.units.get(r.from)!;
				if (op === 'member-preview') {
					const preview = s.access.previews[n.id];
					if (
					preview && cacheIsLive(preview.expires, at / 1000) &&
						this.net.targets(app.id, 'object').some(store => store.id === preview.store)
					) {
						if (r.access && !r.access.decision) {
							r.access.decision = 'allowed';
							r.trace.push('The warm cache returned a private frame before the app checked access.');
						}
						r.trace.push(privatePreview + ' · cache');
						r.protectedPayload = true;
						return this.respond(r, at);
					}
					r.trace.push('Member preview cache missed · app queries object storage.');
					r.cache = n.id;
					r.cachePath = r.path.at(-1);
					return this.returns.send(r, r.path, r.path.length - 1, at, 'preview');
				}
				const writer = this.target(app.id, 'writer');
				const dataset = writer && (s.dbs[writer.id]?.dataset ?? writer.id);
				r.cacheLookup = cached && cached.dataset === dataset
					? cacheLookup(at / 1000, cached.expires, cached.version, 1000)
					: { outcome: 'cold' };
				if (cached && r.cacheLookup.outcome === 'hit') {
					s.hits++;
					r.headlineReply = { dataset: cached.dataset, version: cached.version, deleted: false, recoveryEpoch: cached.recoveryEpoch };
					return this.respond(r, at);
				}
				if (r.cacheLookup.outcome === 'expired') delete s.caches[n.id];
				s.misses++;
				r.trace.push('App queries storage.');
				r.cache = n.id;
				r.cachePath = r.path.at(-1);
				return this.returns.send(r, r.path, r.path.length - 1, at, 'read');
			}
			case 'writer': {
				s.origin++;
				const pool = ConnectionPool.over(s.pools[n.id] ??= ConnectionPool.fresh(writerConnections, defaultPoolWaitMs));
				const grant = pool.reserve(at);
				if (!grant) return this.fail(r, at + defaultPoolWaitMs, 'Writer connection pool timed out.');
				const charged = grant.start + flatQueryMs;
				pool.commit(grant, charged);
				r.seenStock = s.dbs[n.id].slots;
				this.host.schedule(charged, { kind: 'charge', node: n.id, r });
				return;
			}
			case 'reader': {
				const replica = s.copies[n.id];
				if (!replica.deleted) r.version = replica.version;
				const source = s.layout.cables.find(cable => cable.to === n.id && s.dbs[cable.from]);
				if (source) r.headlineReply = { dataset: replica.dataset ?? source.from, version: replica.version, deleted: replica.deleted, recoveryEpoch: replica.recoveryEpoch };
				r.trace.push(
					s.copies[n.id].deleted
						? 'Headline deleted'
						: 'Replica returned headline v' + s.copies[n.id].version,
				);
				break;
			}
			case 'index': {
				const c = s.consumers[n.id];
				if (op === 'nearby') {
					const drivers = Object.entries(c.positions)
						.filter(([, cell]) => Math.abs(cell - 7) <= 2)
						.map(([driver]) => driver);
					r.trace.push(
						'Pickup at cell 7 · nearby drivers ' +
							(drivers.join(', ') || 'none') +
							' · index update ' +
							c.location,
					);
					break;
				}
				r.trace.push((c.deleted ? 'Headline deleted · v' : 'Searchable headline v') + c.version + ' · driver position ' + c.location);
				break;
			}
			case 'chat':
				if (op === 'subscribe') {
					const seen = s.consumers[n.id].messages;
					const session = (s.sessions[n.id] ??= {
						connected: false,
						seen: 0,
						live: 0,
						recovered: 0,
						wire: [],
					});
					const backlog = Math.max(0, seen - session.seen);
					session.recovered += backlog;
					session.seen = seen;
					session.connected = true;
					session.wire = r.path.flat();
					r.trace.push('Session connected · ' + backlog + ' missed deliveries recovered.');
					break;
				}
				r.trace.push(s.consumers[n.id].messages + ' follower deliveries visible');
				break;
			case 'object':
				if (op === 'member-preview') {
					if (!s.objects[n.id].previews) return this.finish(r, at, false, 'Member preview is still rendering.');
					r.previewStore = n.id;
					r.trace.push(privatePreview + ' · object storage');
					r.protectedPayload = true;
					break;
				}
				if (op === 'play') {
					const o = s.objects[n.id];
					if (!o.previews) return this.finish(r, at, false, 'Preview is still rendering.');
					if (p.edge) r.savedEdge = 'media-' + r.from;
					r.trace.push('Playable preview delivered from object storage.');
					break;
				}
				if (!upload(s.objects[n.id])) return this.fail(r, at, 'Upload staging is full.');
				r.committed = true;
				r.trace.push('Object durable. Preview and HD jobs queued.');
				break;
			case 'log':
				if (op === 'private-report') return this.hop(r, n, 'analytics', at);
				return this.fail(r, at, 'Endpoint cannot serve this operation.');
			case 'analytics':
				if (op !== 'private-report') return this.fail(r, at, 'Endpoint cannot serve this operation.');
				if (!this.authorize(r, n, at)) return;
				r.trace.push('Private customer report read · ' + s.consumers[n.id].clicks + ' clicks recorded.');
				r.protectedPayload = true;
				break;
			default:
				return this.fail(r, at, 'Endpoint cannot serve this operation.');
		}
		this.respond(r, at);
	}
	private commit(r: Request, n: Unit, at: number) {
		const s = this.s,
			db = s.dbs[n.id],
			p = s.policy;
		switch (r.operation) {
			case 'price-edit': {
				const key = r.access?.listing ?? 'crater-map';
				const listing = (db.catalog ??= newCatalog())[key];
				r.trace.push(cityListings[key].label + ' · owner ' + listing.ownerId);
				if (!this.authorize(r, n, at, listing.ownerId)) return;
				listing.price++;
				r.committed = true;
				r.trace.push(cityListings[key].label + ' · price committed at $' + listing.price);
				this.accessEffect(r, 'price-change', at);
				break;
			}
			case 'checkout': {
				r.checkoutCorrect = true;
				const receipt = s.paymentReceipts[r.token];
				if (p.idempotent && (receipt || Object.hasOwn(db.holds, r.token))) {
					s.duplicates++;
					r.checkoutCorrect = receipt?.correct ?? true;
					const charge = receipt?.charge ?? db.holds[r.token];
					r.trace.push('Original charge receipt returned for order ' + r.token + ' · charge ' + charge + '.');
				} else {
					const stock = p.atomic ? db.slots : (r.seenStock ?? 0);
					if (stock <= 0) {
						s.stockouts++;
					r.businessRejection = 'Sold out · no charge';
					return this.respond(r, at);
					}
					db.slots--;
					db.oversells += Number(db.slots < 0);
					r.checkoutCorrect = db.slots >= 0;
					db.charges++;
					if (receipt || Object.hasOwn(db.holds, r.token)) s.duplicateCharges++;
					db.holds[r.token] = db.charges;
					if (r.manual) s.paymentReceipts[r.token] ??= { charge: db.charges, correct: r.checkoutCorrect };
					db.lastCharge = r.token;
					const keys = Object.keys(db.holds);
					if (keys.length > 256) delete db.holds[Number(keys[0])];
					r.trace.push('Charge ' + db.charges + ' committed for order ' + r.token + '.');
				}
				r.committed = true;
				if (s.dropAck) {
					s.dropAck = false;
					return this.fail(
						r,
						at,
						'Payment committed. Acknowledgement lost. Retry order ' + r.token + '.',
					);
				}
				break;
			}
			case 'crawl':
				this.appendFrom(n.id, 'crawl', db.version % 8);
				r.trace.push('Catalog URL queued for indexing.');
				break;
			case 'publish':
				db.version++;
				db.deleted = false;
				r.headlineReply = { dataset: db.dataset ?? n.id, version: db.version, deleted: false, recoveryEpoch: db.recoveryEpoch };
				r.committed = true;
				r.trace.push('Headline committed v' + db.version);
				this.appendFrom(n.id, 'change', db.version, db.deleted);
				break;
			case 'shorten':
				db.shortLinks++;
				s.latestShort = { writer: n.id, key: db.shortLinks };
				r.committed = true;
				r.trace.push('Created short link ' + n.id + '-' + db.shortLinks);
				break;
			case 'redirect': {
				const gateway = r.visits.find((id) => this.net.units.get(id)?.role === 'gateway');
				if (gateway && p.edge) r.savedEdge = gateway;
				if (r.short && r.short.key > db.shortLinks)
					return this.finish(r, at, false, 'Short link missing from restored data.');
				this.appendFrom(n.id, 'click', r.id);
				r.trace.push('Redirect resolved · ' + this.shortKey(r));
				break;
			}
			case 'message':
				db.chats++;
				db.generation++;
				this.appendFrom(n.id, 'chat', p.push ? 12 : 1);
				r.trace.push(
					'Message stored · ' +
						(p.push ? '12 follower deliveries queued' : 'followers assemble the feed on read'),
				);
				break;
			case 'feed':
				r.trace.push('Feed assembled from ' + db.chats + ' stored posts');
				break;
			case 'location':
				db.latestLocation++;
				db.generation++;
				this.appendFrom(n.id, 'location', db.latestLocation);
				r.trace.push('Location updated · ' + db.latestLocation);
				break;
			default:
				if (!db.deleted) r.version = db.version;
				r.headlineReply = { dataset: db.dataset ?? n.id, version: db.version, deleted: db.deleted, recoveryEpoch: db.recoveryEpoch };
				r.trace.push(db.deleted ? 'Headline deleted' : 'Writer returned headline v' + db.version);
		}
		if (r.committed) db.generation++;
		if (p.sync && r.committed) {
			const reader = this.target(n.id, 'reader'),
				path = reader && this.net.path(n.id, reader.id);
			if (!reader || !path || !this.net.send(path))
				return this.fail(r, at, 'Local commit recorded. Remote acknowledgement unavailable.');
			this.host.schedule(at + transitDelay(path), {
				kind: 'sync',
				source: n.id,
				target: reader.id,
				wire: inFlight(path),
				data: structuredClone(db),
			});
			// The customer's return path includes the replication acknowledgement.
			r.path.push(inFlight(path));
			this.host.schedule(this.travel(r, path, at), { kind: 'reply', node: '', r, wire: inFlight(path) });
			return;
		}
		this.respond(r, at);
	}
	/** One event of a request, at its own time. */
	handle(at: number, e: CityEvent) {
		if (e.kind === 'sync') {
			if (!this.pathIds(e.wire) || !this.net.up(e.target)) return;
			const role = this.net.units.get(e.target)?.role;
			if (role === 'reader') {
				const reader = this.s.copies[e.target];
				const stillPaired = this.net.targets(e.source, 'reader').some((n) => n.id === e.target);
				if (stillPaired && (!reader || e.data.generation >= reader.generation)) {
					this.s.copies[e.target] = e.data;
					delete this.s.coldReaders[e.target];
				}
			}
			if (role === 'backup' && e.data.dataset) {
				this.s.vaults[e.target] = e.data;
				const history = this.s.snapshots[e.target] ??= [];
				history.unshift({ source: e.source, dataset: e.data.dataset, at: e.capturedAt ?? this.s.time, data: e.data });
				if (history.length > 8) history.pop();
			}
			return;
		}
		const { r } = e;
		if (e.kind === 'start' && (r.operation === 'read' || r.operation === 'replica')) {
			r.openingHeadlines = {};
			r.expectedHeadlineDataset = this.s.headlineDataset ?? undefined;
			for (const [id, { dataset, version, deleted, recoveryEpoch }] of Object.entries(this.s.dbs))
				r.openingHeadlines[dataset ?? id] = { version, deleted, recoveryEpoch };
		}
		if (at - r.start > 1200)
			return this.fail(r, at, r.committed ? 'Timed out after commit.' : 'Request deadline exceeded.');
		if (e.wire && !this.pathIds(e.wire))
			return this.fail(
				r,
				at,
				r.committed ? 'Acknowledgement lost after commit.' : 'Cable cut in transit.',
			);
		if (e.kind === 'reply') {
			// Earlier saves already popped the in-flight leg. Its wire was checked above.
			if (e.returnIndex === undefined) return this.respond(r, at);
			return this.returns.arrive(r, r.path, e.returnIndex, at, e.resume);
		}
		const n = this.net.units.get(e.node);
		if (!n || !this.net.up(n.id)) return this.fail(r, at, 'Endpoint unavailable · ' + e.node);
		if (e.kind === 'charge' && n.role !== 'writer')
			return this.fail(r, at, 'Writer fenced before commit.');
		if (e.kind === 'charge') this.commit(r, n, at);
		else this.serve(r, n, at);
	}
}
