import { Engine } from '../engine/engine';
import { Ownership } from './ownership';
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
	strategy: string;
	seed: number;
	surge: number;
}
interface Delivery {
	dest: number;
	key: string;
	version: number;
	snapshot: boolean;
}
export const duration = 30000;
export class Migration {
	readonly engine: Engine<Delivery>;
	readonly routing: Ownership;
	readonly layout: ReturnType<Ownership['distribution']>;
	readonly stores: Map<string, number>[];
	private latest = new Map<string, number>();
	private delta = new Map<string, number>();
	private nextFree: number[];
	private saved = new Map<string, number>();
	private cursor = 0;
	private copied = 0;
	private replaying = 0;
	private rate = 0;
	private following = false;
	private checked = false;
	private switched = false;
	private cutAt = Infinity;
	private sent = 0;
	private timely = 0;
	private wrong = 0;
	private loss = 0;
	private failure = '';
	private movingKey: string;
	private spare?: string;
	private wired: boolean;
	constructor(readonly input: MigrationInput) {
		this.routing = new Ownership(input.sources.length, input.strategy);
		this.layout = this.routing.distribution(input.keys);
		this.movingKey = this.layout.moves[0];
		this.stores = this.layout.loads.map(() => new Map());
		this.nextFree = this.stores.map(() => 0);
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
			{ intervalMs: 100, durationMs: duration },
		);
	}
	get now() {
		return this.engine.now;
	}
	get phase() {
		if (this.switched) return 'Serving new map';
		if (!this.wired) return this.spare ? 'Connect PostgreSQL' : 'Add PostgreSQL';
		if (!this.rate) return 'Ready to copy';
		if (this.copied < this.layout.moves.length) return 'Copying';
		if (!this.following || this.delta.size || this.replaying) return 'Catch up writes';
		return this.checked ? 'Verified' : 'Verify records';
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
				this.rate = c.type === 'fast' ? 12 : 3;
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
				if (this.loss)
					this.failure = 'At ' + this.now / 1000 + ' s, ' + this.loss + ' links were missing or stale at cutover.';
				else if (!this.checked) this.failure = 'The team switched traffic without verifying the new owners.';
				return true;
		}
	}
	private missing() {
		let count = 0;
		for (const [key, v] of this.latest) if (this.stores[this.routing.owner(key, true)].get(key) !== v) count++;
		return count;
	}
	private work(index: number, key: string, ms: number, write: boolean, at = this.now) {
		const id = this.input.sources[index] ?? this.spare!;
		const t = this.engine.traffic,
			start = Math.max(at + 4, this.nextFree[index]),
			end = start + ms;
		this.nextFree[index] = end;
		const p = { id: this.engine.allocateId(), key, kind: write ? ('edit' as const) : ('read' as const) };
		t.count(this.input.app + '>' + id);
		t.leg(p, this.input.app, id, at, at + 4);
		t.stay(p, id, at + 4, start, end);
		t.leg(p, this.input.app, id, end, end + 4, true);
		t.countReply(this.input.app + '>' + id);
		return end + 4 - this.now;
	}
	private transfer(key: string, v: number, snapshot = false) {
		const read = this.work(this.routing.owner(key, false), key, 10, false);
		const dest = this.routing.owner(key, true);
		const done = this.work(dest, key, 10, true, this.now + read);
		if (!snapshot) this.replaying++;
		this.engine.schedule(this.now + done, { dest, key, version: v, snapshot });
	}
	depth(i: number) {
		return Math.max(0, Math.ceil((this.nextFree[i] - this.now) / 10));
	}
	private round(i: number) {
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
					if (++n === 4) break;
				}
			}
		}
		if (i % 10 === 1) {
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
		for (let j = 0; j < (burst ? 19 : 6); j++) {
			const key = j === 0 && i % 5 === 0 ? this.movingKey : keys[Math.floor(this.engine.random() * keys.length)];
			const node = this.routing.owner(key, this.switched);
			const correct = this.stores[node].get(key) === this.latest.get(key);
			const ms = this.work(node, key, 14, false);
			this.sent++;
			if (!correct) this.wrong++;
			else if (ms + 8 <= 200 && this.now + ms < duration) this.timely++;
			const p = { id: this.engine.allocateId(), key, kind: 'read' as const };
			this.engine.traffic.leg(p, client, app, this.now, this.now + 4);
			this.engine.traffic.leg(p, client, app, this.now + ms + 4, this.now + ms + 8, true);
			this.engine.traffic.count(client + '>' + app);
			this.engine.traffic.countReply(client + '>' + app);
		}
	}
	stats() {
		return {
			'On time (%)': this.sent ? (100 * this.timely) / this.sent : 0,
			'Wrong redirects': this.wrong,
			'Lost updates': this.loss,
			'Verified before rush': Number(this.checked && this.cutAt <= this.input.surge),
			'Records moved': this.copied,
			'Spread (records)': this.layout.spread,
		};
	}
	status() {
		return {
			following: this.following,
			time: this.now,
			phase: this.phase,
			copied: this.copied,
			total: this.layout.moves.length,
			pending: this.delta.size + this.replaying,
			checked: this.checked,
			switched: this.switched,
			reason:
				this.failure ||
				(this.cutAt > this.input.surge
					? 'Complete a verified cutover before the rush.'
					: this.layout.spread > 80
						? 'One server owns too many links. Compare the ranges on the map.'
						: this.layout.moves.length > 240
							? 'Changing the divisor reassigned too many links.'
							: this.timely < this.sent * 0.95
								? 'Queues grew too long. Allow more time for the copy.'
								: undefined),
			metrics: this.stats(),
		};
	}
}
