import type { Operation } from './operations';
import { trafficGroups } from './score';
import type { CityRouteFailure, CitySample } from './state';
import { filmKey } from './film-delivery';
import { canonicalEndpoint } from './app-program';
import type { Row } from '../../game/resources/rows';

type Comparison = { win?: CitySample; miss?: CitySample };
type Visits = Comparison & { first: CitySample; last: CitySample };
type Sections = NonNullable<CitySample['collection']>['sections'];
type History = { last: CitySample; endpoints: Partial<Record<Operation, CitySample>>;
	writes?: Map<number, CitySample>; olderPage?: CitySample };

function sameOffer(first: CitySample, second: CitySample) {
	if (first.operation !== second.operation) return false;
	if (first.collection?.sections !== second.collection?.sections || first.collection?.scope !== second.collection?.scope)
		return false;
	if (first.offerOrdinal !== undefined || second.offerOrdinal !== undefined)
		return first.offerOrdinal === second.offerOrdinal;
	if (first.id !== second.id || first.manual !== second.manual) return false;
	if (first.film || second.film) return !!first.film && !!second.film &&
		first.film.requestedAt === second.film.requestedAt && filmKey(first.film.address) === filmKey(second.film.address);
	return first.upload?.intent === second.upload?.intent && first.upload?.started === second.upload?.started &&
		first.upload?.store === second.upload?.store;
}

function recordAddress(address: Row) {
	return JSON.stringify(Object.entries(address).sort(([a], [b]) => a.localeCompare(b)));
}

/** A bounded index of finished visits. References point to the original measured
 * samples, even when a newer response displaces one from the city's short log. */
export class LaunchTrace {
	private readonly services = new Map<string, Visits>();
	private readonly collections = new Map<Sections, Visits>();
	private readonly operations = new Map<Operation, Visits>();
	private readonly recordVisits = new Map<string, Visits>();
	private readonly handlers = new Map<string, History>();
	private readonly poolTimeouts = new Map<string, CitySample>();
	private readonly refusedAdmissions = new Map<string, CitySample>();
	private readonly routeFailures = new Map<string, CitySample>();
	private readonly wanFailures = new Map<string, readonly CitySample[]>();
	private readonly observations = new Map<number, CitySample>();
	olderPage?: CitySample;

	/** One explicit comparison across replays of this load. Do not retain all customers. */
	watched?: { before: CitySample; current?: CitySample };
	uploadRetry?: { before: CitySample; id: number; reply?: CitySample };
	watchUploadRetry(before: CitySample, id: number) {
		this.uploadRetry = { before, id };
	}
	watch(sample: CitySample) {
		this.watched = this.watched && sameOffer(this.watched.before, sample) ? undefined : { before: sample };
	}
	private remember<K>(index: Map<K, Visits>, key: K, reply: CitySample) {
		let pair = index.get(key);
		if (!pair) index.set(key, pair = { first: reply, last: reply });
		else pair.last = reply;
		if (reply.quality === 'On time') pair.win = reply;
		else pair.miss = reply;
	}

	add(reply: CitySample) {
		const watch = this.watched;
		if (watch && sameOffer(watch.before, reply))
			this.watched = { before: watch.before, current: reply };
		const retry = this.uploadRetry;
		if (retry?.id === reply.id) this.uploadRetry = { ...retry, reply };
		if (!reply.manual) {
			this.remember(this.services, trafficGroups[reply.operation], reply);
			if (reply.collection) this.remember(this.collections, reply.collection.sections, reply);
			this.remember(this.operations, canonicalEndpoint(reply.operation), reply);
			const key = reply.records && recordAddress(reply.records.request.address);
			if (key !== undefined && (this.recordVisits.has(key) || this.recordVisits.size < 64))
				this.remember(this.recordVisits, key, reply);
		}

		if (reply.observedRevision || reply.observedHeadline) {
			this.observations.set(reply.id, reply);
			if (this.observations.size > 256) {
				const oldest = this.observations.keys().next().value;
				if (oldest !== undefined) this.observations.delete(oldest);
			}
		}
		if (reply.poolTimeout) this.poolTimeouts.set(reply.poolTimeout, reply);
		if (reply.admissionRefusal && !this.refusedAdmissions.has(reply.admissionRefusal))
			this.refusedAdmissions.set(reply.admissionRefusal, reply);
		if (reply.routeFailure) {
			const key = reply.routeFailure.kind + ':' + reply.routeFailure.station;
			if (!this.routeFailures.has(key)) this.routeFailures.set(key, reply);
		}
		if (reply.wanFailure) {
			const { link, kind } = reply.wanFailure;
			const earlier = this.wanFailures.get(link);
			if (!earlier?.some(sample => sample.wanFailure?.kind === kind))
				this.wanFailures.set(link, [...(earlier ?? []), reply]);
		}
		for (const step of reply.roof?.trace.steps ?? []) {
			const pool = step.call?.refusal?.pool;
			if (pool) this.poolTimeouts.set(pool, reply);
		}
		if (reply.feedRegression) this.olderPage ??= reply;
		if (!reply.handler) return;
		let history = this.handlers.get(reply.handler);
		if (!history) this.handlers.set(reply.handler, history = { last: reply, endpoints: {} });
		history.last = reply;
		history.endpoints[canonicalEndpoint(reply.operation)] = reply;
		if (reply.mutation) for (const { index, call } of reply.roof?.trace.steps ?? [])
			if (call) (history.writes ??= new Map()).set(index, reply);
		if (reply.feedRegression) history.olderPage ??= reply;
	}

	get(service: string): Readonly<Comparison> | undefined {
		return this.services.get(service);
	}

	collection(sections: Sections): Readonly<Comparison> | undefined {
		return this.collections.get(sections);
	}

	operation(op: Operation): Readonly<Visits> | undefined {
		return this.operations.get(canonicalEndpoint(op));
	}

	record(address: Row): Readonly<Visits> | undefined {
		return this.recordVisits.get(recordAddress(address));
	}

	latest(id: string, op?: Operation) {
		const history = this.handlers.get(id);
		return op ? history?.endpoints[canonicalEndpoint(op)] : history?.last;
	}

	latestWriteAt(id: string, socket: number) {
		return this.handlers.get(id)?.writes?.get(socket);
	}

	observation(id: number) {
		return this.observations.get(id);
	}

	poolTimeoutAt(id: string) {
		return this.poolTimeouts.get(id);
	}
	firstAdmissionRefusalAt(id: string) {
		return this.refusedAdmissions.get(id);
	}
	firstRouteFailureAt(id: string, kind: CityRouteFailure['kind']) {
		return this.routeFailures.get(kind + ':' + id);
	}
	wanFailuresAt(id: string) {
		return this.wanFailures.get(id);
	}

	olderPageAt(id: string) {
		return this.handlers.get(id)?.olderPage;
	}

	clear() {
		if (this.watched) this.watched = { before: this.watched.before };
		this.services.clear();
		this.collections.clear();
		this.operations.clear();
		this.recordVisits.clear();
		this.handlers.clear();
		this.poolTimeouts.clear();
		this.refusedAdmissions.clear();
		this.routeFailures.clear();
		this.wanFailures.clear();
		this.observations.clear();
		this.olderPage = undefined;
		this.uploadRetry = undefined;
	}
}
