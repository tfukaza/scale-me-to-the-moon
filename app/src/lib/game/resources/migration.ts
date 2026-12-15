import { Reservations } from './reservations';
import { Engine } from '../engine/engine';
import { Ownership, type Strategy } from './ownership';
export type MigrationAction = 'copy' | 'fast' | 'catch' | 'verify' | 'switch';
export type LiveCommand =
	{ type: MigrationAction } | { type: 'build'; id: string; x: number; y: number } | { type: 'wire'; id: string };
export interface Entry {
	at: number;
	command: LiveCommand;
}
export interface MigrationInput {
	keys: readonly string[];
	sources: string[];
	spare?: string;
	wired: boolean;
	client: string;
	app: string;
	strategy: Strategy;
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
	dest: number;
	key: string;
	version: number;
	snapshot: boolean;
}

export class Migration {
	readonly engine: Engine<Delivery>;
	readonly routing: Ownership;
	readonly layout: ReturnType<Ownership['distribution']>;
	readonly stores: Map<string, number>[];
	protected latest = new Map<string, number>();
	protected delta = new Map<string, number>();
	private readonly lanes = new Reservations<number>();
	protected saved = new Map<string, number>();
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
	onRead?: (origin: number, due: number, key: string, owner: number, expected: number, actual?: number) => void;

	protected movingKey: string;
	protected spare?: string;
	protected wired: boolean;
	constructor(readonly input: MigrationInput) {
		this.routing = new Ownership(input.sources.length, input.strategy);
		this.layout = this.routing.distribution(input.keys);
		this.movingKey = this.layout.moves[0] ?? input.keys[0];
		this.stores = this.layout.loads.map(() => new Map());

		this.spare = input.spare;
		this.wired = input.wired;
		for (const key of input.keys) {
			this.latest.set(key, 1);
			this.stores[this.routing.owner(key, false)].set(key, 1);
		}
		this.engine = new Engine<Delivery>(
			{
				open: (i) => {
					this.round(i);
					return undefined;
				},
				close: () => this.engine.traffic.roll(),
				handle: (_, delivery) => {
					const { dest, key, version, snapshot } = delivery;
					const store = this.stores[dest];
					store.set(key, Math.max(version, store.get(key) ?? 0));
					if (snapshot) this.copied++;
					else this.replaying--;
				},
			},
			input.seed,
			{ intervalMs: input.interval, durationMs: input.duration },
		);
	}
	get now() {
		return this.engine.now;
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
	protected work(index: number, key: string, ms: number, write: boolean, at = this.now) {
		const id = this.input.sources[index] ?? this.spare!;
		const t = this.engine.traffic,
			start = this.lanes.reserve(index, at + 4, ms),
			end = start + ms;

		const p = { id: this.engine.allocateId(), key, kind: write ? ('edit' as const) : ('read' as const) };
		t.count(this.input.app + '>' + id);
		t.leg(p, this.input.app, id, at, at + 4);
		t.stay(p, id, at + 4, start, end);
		t.leg(p, this.input.app, id, end, end + 4, true);
		t.countReply(this.input.app + '>' + id);
		return end + 4 - this.now;
	}
	protected transfer(key: string, v: number, snapshot = false) {
		const read = this.work(this.routing.owner(key, false), key, 10, false);
		const dest = this.routing.owner(key, true);
		const done = this.work(dest, key, 10, true, this.now + read);
		if (!snapshot) this.replaying++;
		this.engine.schedule(this.now + done, { dest, key, version: v, snapshot });
	}
	depth(i: number) {
		return Math.max(0, Math.ceil((this.lanes.free(i) - this.now) / 10));
	}
	protected round(i: number) {
		const { keys, app, client, surge } = this.input;
		if (this.rate && !this.switched) {
			for (let j = 0; j < this.rate && this.cursor < this.layout.moves.length; j++) {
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
			const dest = this.routing.owner(key, this.switched);
			this.work(dest, key, 8, true);
			this.stores[dest].set(key, version);
			if (this.rate && !this.switched) {
				if (this.following && this.copied === this.layout.moves.length) {
					// After catch-up the write path mirrors edits to both owners until cutover.
					const target = this.routing.owner(key, true);
					this.work(target, key, 8, true);
					this.stores[target].set(key, version);
				} else this.delta.set(key, version);
			}
		}
		const burst = this.now >= surge;
		for (let j = 0; j < (this.input.reads[Number(burst)]); j++) {
			const key = j === 0 && i % this.input.probeEvery === 0 ? this.movingKey : keys[Math.floor(this.engine.random() * keys.length)];
			const node = this.routing.owner(key, this.switched);
			const actual = this.stores[node].get(key);
			const expected = this.latest.get(key)!;
			const correct = actual === expected;
			const ms = this.work(node, key, 14, false);
			this.onRead?.(this.now, this.now + ms + 8, key, node, expected, actual);
			this.sent++;
			if (!correct) this.wrong++;
			else if (ms + 8 <= this.input.deadline && this.now + ms < this.input.duration) this.timely++;
			const p = { id: this.engine.allocateId(), key, kind: 'read' as const };
			this.engine.traffic.leg(p, client, app, this.now, this.now + 4);
			this.engine.traffic.leg(p, client, app, this.now + ms + 4, this.now + ms + 8, true);
			this.engine.traffic.count(client + '>' + app);
			this.engine.traffic.countReply(client + '>' + app);
		}
	}
}
