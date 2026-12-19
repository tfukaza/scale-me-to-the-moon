import { ReturnDelivery } from '../../game/return-delivery';
import type { Traffic } from '../../game/traffic';
import type { EventScheduler } from '../../game/world';
import { inFlight, recordTransit, type Network, type Transit } from './network';
import { filmKey, type FilmDispatch, type FilmListener, type FilmNotice, type FilmPickup } from './film-delivery';
import type { CityEvent } from './state';

type NoticeEvent = Extract<CityEvent, { kind: 'film-notice' }>;
interface NoticeFlight { key: string; packet: number; dispatch?: FilmDispatch; route?: Transit[][] }

/** A live storage callback. An explicit lead carries it to the upload's app,
 * which can forward it over the creator's established public connection. */
export class FilmNotices {
	private readonly returns = new ReturnDelivery<NoticeFlight, Transit[], undefined>({
		send: (flight, wire, at) => {
			const path = this.net.resolve(wire, true);
			const packet = { id: flight.packet, kind: 'background' } as const;
			return path && this.net.send(path, true)
				? { due: recordTransit(this.traffic, packet, path, at, true), dropped: path.some(hop => hop.dropped) } : null;
		},
		receive: (_flight, wire) => !!this.net.resolve(wire, true),
		schedule: (flight, part, at, _context, dropped) => {
			const wire = (flight.route ?? this.pickups[flight.key].listener!.returnPath)[part];
			this.clock.schedule(at, { kind: 'film-notice', ...flight, part, wire, dropped });
		},
		finish: (flight, at, delivered) => {
			const pickup = this.pickups[flight.key];
			this.traffic.end(flight.packet, at, !delivered);
			if (!delivered) pickup.notice!.failed = 'Public notice path unavailable';
			else {
				delete pickup.notice!.failed;
				if (pickup.notice!.arrivedAt === undefined) {
					pickup.notice!.arrivedAt = at;
					this.delivered(pickup, at);
				} else pickup.notice!.replays = (pickup.notice!.replays ?? 0) + 1;
			}
			if (flight.dispatch) this.complete(flight.dispatch, delivered, at);
		},
	});

	constructor(private readonly net: Network, private readonly traffic: Traffic,
		private readonly clock: EventScheduler<CityEvent>, private readonly pickups: Record<string, FilmPickup>,
		private readonly listening: (listener: FilmListener, logged?: boolean) => boolean,
		private readonly delivered: (pickup: FilmPickup, at: number) => void,
		private readonly complete: (dispatch: FilmDispatch, delivered: boolean, at: number) => void) {}

	send(pickup: FilmPickup, at: number) {
		const listener = pickup.listener;
		if (!listener || pickup.notice || pickup.deliveredAt !== undefined) return;
		const notice: FilmNotice = pickup.notice = { readyAt: at };
		if (!this.listening(listener)) { notice.failed = 'Creator connection closed'; return; }
		const path = this.net.path(pickup.address.store, listener.host);
		if (!path || !this.net.send(path)) {
			const wan = this.net.wanBlock(pickup.address.store, listener.host);
			notice.failed = wan?.kind === 'offline' ? 'Callback WAN is offline'
				: wan?.kind === 'at-capacity' ? 'Callback WAN is at capacity' : 'No usable callback cable to ' + listener.host;
			return;
		}
		const key = filmKey(pickup.address), packet = this.traffic.background();
		this.clock.schedule(recordTransit(this.traffic, packet, path, at),
			{ kind: 'film-notice', key, packet: packet.id, part: -1, wire: inFlight(path) });
	}

	forward(pickup: FilmPickup, dispatch: FilmDispatch, packet: number, at: number) {
		const listener = pickup.listener!;
		const notice = pickup.notice ??= { readyAt: pickup.publication!.readyAt };
		if (!this.listening(listener, true)) {
			notice.failed = 'Creator connection closed';
			this.traffic.end(packet, at, true);
			this.complete(dispatch, false, at);
			return;
		}
		let route = listener.returnPath;
		if (listener.gateway) {
			// The listener at the gateway survives a Pod replacement. Reopen just the app-to-gateway leg.
			const hop = this.net.path(listener.gateway.id, listener.host, 0);
			if (!hop) {
				notice.failed = 'Public gateway route unavailable';
				this.traffic.end(packet, at, true);
				this.complete(dispatch, false, at);
				return;
			}
			route = [...listener.returnPath.slice(0, -1), inFlight(hop)];
		}
		this.returns.send({ key: filmKey(pickup.address), packet, dispatch, route }, route, route.length - 1, at, undefined);
	}

	handle(event: NoticeEvent, at: number) {
		const pickup = this.pickups[event.key], listener = pickup?.listener;
		if (!listener || !pickup.notice) return;
		const flight = { key: event.key, packet: event.packet ?? this.traffic.background().id, dispatch: event.dispatch, route: event.route };
		if (event.part >= 0) return this.returns.arrive(flight, event.route ?? listener.returnPath, event.part, at, undefined, event.dropped);
		if (!this.net.resolve(event.wire, false) || !this.listening(listener)) {
			pickup.notice.failed = 'Callback interrupted before ' + listener.host;
			this.traffic.end(flight.packet, at, true);
			return;
		}
		this.returns.send(flight, listener.returnPath, listener.returnPath.length - 1, at, undefined);
	}

}
