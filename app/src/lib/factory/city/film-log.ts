import type { Traffic } from '../../game/traffic';
import type { EventScheduler } from '../../game/world';
import { filmKey, type FilmDispatch, type FilmPickup, type FilmTopic } from './film-delivery';
import { inFlight, recordTransit, type Network } from './network';
import { postRetention } from './publications';
import type { CityEvent, CityState } from './state';

type FilmLogEvent = Extract<CityEvent, { kind: 'film-publish' | 'film-published' | 'film-consume' | 'film-commit' }>;
const readyRetentionMs = 20_000;

/** A typed Kafka topic with an outbox at storage and an acknowledged cursor per subscriber. */
export class FilmLog {
	constructor(private readonly state: CityState, private readonly net: Network,
		private readonly clock: EventScheduler<CityEvent>, private readonly traffic: Traffic,
		private readonly forward: (pickup: FilmPickup, dispatch: FilmDispatch, packet: number, at: number) => void) {}

	publish(pickup: FilmPickup, at: number) {
		if (!pickup.listener || pickup.deliveredAt !== undefined) return;
		pickup.publication ??= { readyAt: at };
		this.send(pickup, at);
	}
	poll(at: number) {
		for (const pickup of Object.values(this.state.filmPickups))
			if (pickup.publication) this.send(pickup, at);
		for (const [log, stream] of Object.entries(this.state.logs)) {
			if (!stream.readyFilms || !this.net.up(log)) continue;
			this.prune(stream.readyFilms, at);
			for (const app of this.net.targets(log, 'app')) this.consume(log, app.id, stream.readyFilms, at);
		}
	}

	private send(pickup: FilmPickup, at: number) {
		const publication = pickup.publication!;
		if (publication.sending || publication.confirmed) return;
		const { store } = pickup.address;
		const log = publication.log ??= this.net.targets(store, 'log')[0]?.id;
		if (!log) return;
		const path = this.net.path(store, log);
		if (!path || !this.net.send(path)) return;
		publication.sending = true;
		const packet = this.traffic.background();
		this.clock.schedule(recordTransit(this.traffic, packet, path, at),
			{ kind: 'film-publish', address: pickup.address, log, wire: inFlight(path), packet: packet.id });
	}

	private prune(topic: FilmTopic, at: number) {
		while (topic.records.length && (topic.records.length > postRetention || topic.records[0].at + readyRetentionMs <= at)) {
			const record = topic.records.shift()!;
			const publication = this.state.filmPickups[filmKey(record.address)]?.publication;
			if (publication && record.offset > (topic.offsets[record.subscriber] ?? 0)) publication.expired = true;
		}
	}

	private consume(log: string, subscriber: string, topic: FilmTopic, at: number) {
		if (topic.flights[subscriber] || !this.net.up(subscriber)) return;
		const pod = this.state.fleets[subscriber]?.copies.find(copy => copy.phase === 'ready');
		if (!pod) return;
		// A cursor only advances when this recipient acknowledges an entry on its own connection.
		const next = topic.records.find(record => record.subscriber === subscriber && record.offset > (topic.offsets[subscriber] ?? 0));
		if (!next) return;
		const path = this.net.path(log, subscriber);
		if (!path || !this.net.send(path)) return;
		const dispatch: FilmDispatch = { log, subscriber, address: next.address, offset: next.offset, pod: pod.id, wire: inFlight(path) };
		topic.flights[subscriber] = dispatch;
		const packet = this.traffic.background();
		this.clock.schedule(recordTransit(this.traffic, packet, path, at), { kind: 'film-consume', dispatch, packet: packet.id });
	}

	private topic(dispatch: FilmDispatch) {
		const topic = this.state.logs[dispatch.log]?.readyFilms;
		const current = topic?.flights[dispatch.subscriber];
		if (current?.offset === dispatch.offset && current.pod === dispatch.pod) return topic;
	}

	private podStillHere(dispatch: FilmDispatch) {
		return this.net.up(dispatch.subscriber) &&
			this.state.fleets[dispatch.subscriber]?.copies.some(copy => copy.id === dispatch.pod);
	}

	complete(dispatch: FilmDispatch, delivered: boolean, at: number) {
		const topic = this.topic(dispatch);
		if (!topic) return;
		const path = delivered && this.podStillHere(dispatch) ? this.net.resolve(dispatch.wire, true) : undefined;
		if (!path || !this.net.send(path, true)) {
			delete topic.flights[dispatch.subscriber];
			return;
		}
		const packet = this.traffic.background();
		this.clock.schedule(recordTransit(this.traffic, packet, path, at, true),
			{ kind: 'film-commit', dispatch: { ...dispatch, wire: inFlight(path) }, packet: packet.id });
	}

	handle(event: FilmLogEvent, at: number) {
		const packet = event.packet ?? this.traffic.background().id;
		if (event.kind === 'film-published') {
			const publication = this.state.filmPickups[filmKey(event.address)]?.publication;
			const arrived = !!publication && !!this.net.resolve(event.wire, true);
			if (publication) {
				delete publication.sending;
				if (arrived) publication.confirmed = true;
			}
			this.traffic.end(packet, at, !arrived);
			return;
		}
		if (event.kind === 'film-publish') {
			const pickup = this.state.filmPickups[filmKey(event.address)];
			const publication = pickup?.publication;
			const log = this.state.logs[event.log];
			const path = this.net.resolve(event.wire);
			if (!pickup?.listener || !publication || !log || !path) {
				if (publication) delete publication.sending;
				this.traffic.end(packet, at, true);
				return;
			}
			this.traffic.end(packet, at, false);
			const topic = log.readyFilms ??= { next: 0, records: [], offsets: {}, flights: {} };
			// The offset is the broker's original receipt. A producer that lost it can resend the same key.
			if (publication.offset === undefined) {
				publication.offset = ++topic.next;
				topic.records.push({ offset: publication.offset, address: event.address, subscriber: pickup.listener.host, at });
			}
			if (this.net.send(path, true)) {
				const reply = this.traffic.background();
				this.clock.schedule(recordTransit(this.traffic, reply, path, at, true),
					{ ...event, kind: 'film-published', wire: inFlight(path), packet: reply.id });
			} else delete publication.sending;
			this.prune(topic, at);
			this.consume(event.log, pickup.listener.host, topic, at);
			return;
		}
		const { dispatch } = event;
		const topic = this.topic(dispatch);
		const valid = !!topic && this.podStillHere(dispatch) && !!this.net.resolve(dispatch.wire, event.kind === 'film-commit');
		if (event.kind === 'film-consume' && valid) {
			const pickup = this.state.filmPickups[filmKey(dispatch.address)];
			if (pickup) return this.forward(pickup, dispatch, packet, at);
		}
		this.traffic.end(packet, at, !valid);
		if (!topic) return;
		delete topic.flights[dispatch.subscriber];
		if (valid && event.kind === 'film-commit') {
			topic.offsets[dispatch.subscriber] = dispatch.offset;
			this.consume(dispatch.log, dispatch.subscriber, topic, at);
		}
	}
}
