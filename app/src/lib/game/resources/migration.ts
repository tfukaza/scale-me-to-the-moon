import { Reservations } from './reservations';
import { Engine } from '../engine/engine';
import { messageHopMs as hop } from '../traffic';
import type { Packet } from '../traffic';
import { missedDeadline } from './deadline';
import { Ownership, type Strategy } from './ownership';
export type MigrationAction = 'copy' | 'fast' | 'catch' | 'verify' | 'switch';
export type LiveCommand =
	{ type: MigrationAction } | { type: 'build'; id: string; x: number; y: number } | { type: 'wire'; id: string };
export interface Entry {
	at: number;
	command: LiveCommand;
}
export interface MigrationInput {
	readonly linkLoss?: readonly import('../engine/link-loss').LinkLoss[];
	keys: readonly string[];
	sources: string[];
	spare?: string;
	wired: boolean;
	client: string;
	app: string;
	strategy: Strategy;
	markers?: readonly number[];
	seed: number;
	surge: number;
	duration: number;
	interval: number;
	deadline: number;
	reads: readonly [number, number];
	copyRates: readonly [number, number];
	replayRate: number;
	editEvery: number;
	probeEvery: number;
}
interface Delivery {
	from: number;
	start: number;
	read: number;
	dest: number;
	key: string;
	version: number;
	snapshot: boolean;
}
/** A completed copy. The disk may already have a newer mirrored write. */
export interface RowTransfer extends Delivery {
	end: number;
	stored: number;
}

/** A read keeps one packet ID through both hops, service and the return. */
export interface MigrationRead {
	id: number;
	key: string;
	owner: number;
	at: number;
	app: number;
	arrived: number;
	start: number;
	end: number;
	returned: number;
	delivered: number;
	expected: number;
	actual?: number;
	/** Only scheduled probe reads have an ordinal. */
	probe?: number;
}
export interface MigrationEdit {
	at: number;
	key: string;
	version: number;
	owner: number;
	commit: number;
	mirror?: number;
	mirrored?: number;
}
type ReadTicket = Pick<MigrationRead, 'id' | 'at' | 'key' | 'expected' | 'probe'>;
type Event =
	| { dropped: number }
	| { retry: Pick<Delivery, 'key' | 'version' | 'snapshot'> }
	| { request: ReadTicket }
	| { lookup: MigrationRead }
	| { reply: MigrationRead }
	| { write: Delivery }
	| { copy: Delivery }
	| { edit: { key: string; owner: number; version: number } };

export class Migration {
	readonly engine: Engine<Event>;
	readonly routing: Ownership;
	readonly layout: ReturnType<Ownership['distribution']>;
	readonly stores: Map<string, number>[];
	protected latest = new Map<string, number>();
	protected delta = new Map<string, number>();
	private readonly lanes = new Reservations<number>();
	protected saved = new Map<string, number>();
	private readonly snapshotRetries = new Map<string, number>();
	protected cursor = 0;
	protected copied = 0;
	protected replaying = 0;
	protected rate = 0;
	protected following = false;
	protected checked = false;
	protected switched = false;
	protected cutAt = Infinity;
	protected sent = 0;
	protected timely = 0;
	protected wrong = 0;
	protected loss = 0;

	/** The value selected at lookup time can differ from the current value when the reply arrives. */
	onRead?: (origin: number, due: number, key: string, owner: number, expected: number,
		actual: number | undefined, trip: MigrationRead) => void;
	onTransfer?: (transfer: RowTransfer) => void;
	onEdit?: (key: string, version: number, edit: MigrationEdit) => void;
	onCommit?: () => void;

	protected movingKey: string;
	protected spare?: string;
	protected wired: boolean;
	constructor(readonly input: MigrationInput) {
		this.routing = new Ownership(input.sources.length, input.strategy, input.markers);
		this.layout = this.routing.distribution(input.keys);
		this.movingKey = this.layout.moves[0] ?? input.keys[0];
		this.stores = this.layout.loads.map(() => new Map());

		this.spare = input.spare;
		this.wired = input.wired;
		for (const key of input.keys) {
			this.latest.set(key, 1);
			this.stores[this.routing.owner(key, false)].set(key, 1);
		}
		this.engine = new Engine<Event>(
			{
				open: (i) => {
					this.round(i);
					return undefined;
				},
				close: () => this.engine.traffic.roll(),
				handle: (at, event) => this.handle(at, event),
			},
			input.seed,
			{ intervalMs: input.interval, durationMs: input.duration, linkLoss: input.linkLoss },
		);
	}
	get now() {
		return this.engine.now;
	}
	private handle(at: number, event: Event) {
		if ('dropped' in event) return this.engine.traffic.end(event.dropped, at, true);
		if ('retry' in event) return this.retry(event.retry);
		if ('request' in event) return this.read(event.request);
		if ('lookup' in event) {
			const trip = event.lookup;
			trip.actual = this.stores[trip.owner].get(trip.key);
			if (!this.input.linkLoss?.length)
				this.onRead?.(trip.at, trip.delivered, trip.key, trip.owner, trip.expected, trip.actual, trip);
			return;
		}
		if ('reply' in event) {
			const trip = event.reply;
			if (this.input.linkLoss?.length)
				this.onRead?.(trip.at, trip.delivered, trip.key, trip.owner, trip.expected, trip.actual, trip);
			if (trip.expected !== trip.actual) this.wrong++;
			else if (!missedDeadline(at, trip.at + this.input.deadline)) this.timely++;
			this.engine.traffic.countReply(this.input.client + '>' + this.input.app);
			return;
		}
		if ('edit' in event) {
			const { key, owner, version } = event.edit;
			this.store(owner, key, version);
			this.onCommit?.();
			return;
		}
		if ('write' in event) {
			// The destination cannot jump ahead of a visitor while the row
			// is still waiting to be read at the source.
			const { dest, key } = event.write;
			const slot = this.work(dest, key, 10, true);
			if (slot) this.engine.schedule(slot.end, { copy: event.write });
			else this.engine.schedule(at + hop, { retry: event.write });
			return;
		}
		const { dest, key, version, snapshot } = event.copy;
		const stored = this.store(dest, key, version);
		if (snapshot) this.copied++;
		else this.replaying--;
		this.onTransfer?.({ ...event.copy, end: at, stored });
	}
	private store(owner: number, key: string, version: number) {
		const store = this.stores[owner];
		const stored = Math.max(version, store.get(key) ?? 0);
		store.set(key, stored);
		return stored;
	}
	private retry({ key, version, snapshot }: Pick<Delivery, 'key' | 'version' | 'snapshot'>) {
		if (!snapshot) this.replaying--;
		if (this.switched) return;
		const pending = snapshot ? this.snapshotRetries : this.delta;
		pending.set(key, Math.max(version, pending.get(key) ?? 0));
	}
	command(c: LiveCommand) {
		if (this.switched) return false;
		switch (c.type) {
			case 'build':
				if (this.spare) return false;
				this.spare = c.id;
				return true;
			case 'wire':
				if (c.id !== this.spare || this.wired) return false;
				this.wired = true;
				return true;
			case 'copy':
			case 'fast':
				if (!this.wired || this.rate) return false;
				this.saved = new Map(this.latest);
				this.rate = this.input.copyRates[Number(c.type === 'fast')];
				return true;
			case 'catch':
				if (!this.rate || this.following || this.copied < this.layout.moves.length) return false;
				this.following = true;
				return true;
			case 'verify':
				if (this.checked) return false;
				this.checked =
					!!this.rate &&
					this.following &&
					this.copied === this.layout.moves.length &&
					!this.delta.size &&
					!this.replaying &&
					!this.missing();
				return this.checked;
			case 'switch':
				if (!this.rate) return false;
				this.loss = this.missing();
				// No more replay can start after the handoff. Retain the loss
				// at cutover, and let already dispatched transfers finish.
				this.delta.clear();
				this.switched = true;
				this.cutAt = this.now;
				return true;
		}
	}
	protected missing() {
		let count = 0;
		for (const [key, v] of this.latest) if (this.stores[this.routing.owner(key, true)].get(key) !== v) count++;
		return count;
	}
	private crossing(packet: Packet, from: string, to: string, start: number, reply = false) {
		const { traffic, linkLoss } = this.engine;
		traffic.leg(packet, from, to, start, start + hop, reply);
		if (!linkLoss.drops(reply ? to : from, reply ? from : to)) return true;
		this.engine.schedule(start + hop, { dropped: packet.id });
		return false;
	}
	protected work(index: number, key: string, ms: number, write: boolean, ticket = this.engine.allocateId()) {
		const id = this.input.sources[index] ?? this.spare!;
		const p = { id: ticket, key, kind: write ? ('edit' as const) : ('read' as const) };
		const t = this.engine.traffic;
		t.count(this.input.app + '>' + id);
		if (!this.crossing(p, this.input.app, id, this.now)) return;
		const arrived = this.now + hop, start = this.lanes.reserve(index, arrived, ms);
		const end = start + ms, returned = end + hop;
		t.stay(p, id, arrived, start, end);
		t.countReply(this.input.app + '>' + id);
		const reply = this.crossing(p, this.input.app, id, end, true);
		return { arrived, start, end, returned, reply };
	}
	private read(request: ReadTicket) {
		const { client, app, duration } = this.input;
		const owner = this.routing.owner(request.key, this.switched);
		const slot = this.work(owner, request.key, 14, false, request.id);
		if (!slot?.reply) return;
		const { arrived, start, end, returned } = slot;
		const delivered = returned + hop;
		const trip: MigrationRead = { ...request, app: this.now, owner, arrived, start, end, returned, delivered };
		if (!this.crossing({ id: trip.id, kind: 'read', key: trip.key }, client, app, trip.returned, true)) return;
		// A request whose reserved service starts after close never saw a row.
		if (trip.start >= duration)
			this.onRead?.(trip.at, delivered, trip.key, owner, trip.expected, undefined, trip);
		else this.engine.schedule(trip.start, { lookup: trip });
		this.engine.schedule(delivered, { reply: trip });
	}
	private edit(key: string, owner: number, version: number) {
		const slot = this.work(owner, key, 8, true);
		if (!slot) return Infinity;
		this.engine.schedule(slot.end, { edit: { key, owner, version } });
		return slot.end;
	}
	protected transfer(key: string, v: number, snapshot = false) {
		const from = this.routing.owner(key, false);
		const source = this.work(from, key, 10, false);
		const dest = this.routing.owner(key, true);
		if (!snapshot) this.replaying++;
		if (!source?.reply) {
			this.engine.schedule(source?.returned ?? this.now + hop, { retry: { key, version: v, snapshot } });
			return;
		}
		const read = source.returned;
		this.engine.schedule(read, { write: { from, start: this.now, read, dest, key, version: v, snapshot } });
	}
	depth(i: number) {
		return Math.max(0, Math.ceil((this.lanes.free(i) - this.now) / 10));
	}
	protected round(i: number) {
		const { keys, app, client, surge } = this.input;
		if (this.rate && !this.switched) {
			let remaining = this.rate;
			for (const [key, value] of this.snapshotRetries) {
				if (!remaining) break;
				this.snapshotRetries.delete(key);
				this.transfer(key, value, true);
				remaining--;
			}
			for (let j = 0; j < remaining && this.cursor < this.layout.moves.length; j++) {
				const k = this.layout.moves[this.cursor++];
				this.transfer(k, this.saved.get(k)!, true);
			}
			if (this.following && this.copied === this.layout.moves.length) {
				let n = 0;
				for (const [k, v] of this.delta) {
					this.transfer(k, v);
					this.delta.delete(k);
					if (++n === this.input.replayRate) break;
				}
			}
		}
		if ((i - 1) % this.input.editEvery === 0) {
			const key = this.movingKey,
				version = this.latest.get(key)! + 1;
			this.latest.set(key, version);
			const owner = this.routing.owner(key, this.switched);
			const edit: MigrationEdit = { at: this.now, key, owner, version, commit: this.edit(key, owner, version) };
			const target = this.routing.owner(key, true);
			if (this.rate && !this.switched && target !== owner) {
				if (this.following && this.copied === this.layout.moves.length) {
					// After catch-up the write path mirrors edits to both owners until cutover.
					edit.mirror = target;
					edit.mirrored = this.edit(key, target, version);
				} else this.delta.set(key, version);
			}
			this.onEdit?.(key, version, edit);
		}
		const burst = this.now >= surge;
		for (let j = 0; j < (this.input.reads[Number(burst)]); j++) {
			const probe = j === 0 && i % this.input.probeEvery === 0 ? i / this.input.probeEvery : undefined;
			const key = probe !== undefined ? this.movingKey : keys[Math.floor(this.engine.random() * keys.length)];
			// The requested revision is fixed at issue, independently of the
			// owner the app chooses and the version its disk eventually reads.
			const expected = this.latest.get(key)!;
			this.sent++;
			const p = { id: this.engine.allocateId(), key, kind: 'read' as const };
			this.engine.traffic.count(client + '>' + app);
			if (this.crossing(p, client, app, this.now))
				this.engine.schedule(this.now + hop, { request: { id: p.id, at: this.now, key, expected, probe } });
		}
	}
}
