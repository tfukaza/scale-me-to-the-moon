import { Traffic } from '../traffic';

/**
 * A fingerprint of a simulation run, for the golden-outcome tests that guard the engine refactor.
 * Two independent 32-bit lanes over every number and string fed in, in order. A change in any value, or in the
 * order values are fed, changes the result.
 */
export class Digest {
	private a = 0x811c9dc5;
	private b = 0x9e3779b9;
	private readonly f64 = new Float64Array(1);
	private readonly u32 = new Uint32Array(this.f64.buffer);

	num(value: number) {
		this.f64[0] = value;
		this.word(this.u32[0]);
		this.word(this.u32[1]);
		return this;
	}

	str(value: string) {
		for (let i = 0; i < value.length; i++) this.word(value.charCodeAt(i));
		this.word(0x1f);
		return this;
	}

	flag(value: unknown) {
		this.word(value ? 1 : 0);
		return this;
	}

	/** Any JSON value, with object keys in sorted order so key order never matters. */
	json(value: unknown): this {
		if (value === null || value === undefined) return this.word(value === null ? 2 : 3);
		if (typeof value === 'number') return this.num(value);
		if (typeof value === 'string') return this.str(value);
		if (typeof value === 'boolean') return this.flag(value);
		if (Array.isArray(value)) {
			this.word(0x5b);
			for (const item of value) this.json(item);
			return this.word(0x5d);
		}
		if (value instanceof Map) return this.json([...value].sort(([x], [y]) => (String(x) < String(y) ? -1 : 1)));
		if (value instanceof Set) return this.json([...value].map(String).sort());
		if (typeof value === 'object') {
			this.word(0x7b);
			for (const key of Object.keys(value).sort()) {
				const field = (value as Record<string, unknown>)[key];
				if (typeof field === 'function') continue;
				this.str(key).json(field);
			}
			return this.word(0x7d);
		}
		return this;
	}

	hex() {
		return (this.a >>> 0).toString(16).padStart(8, '0') + (this.b >>> 0).toString(16).padStart(8, '0');
	}

	private word(word: number) {
		this.a = Math.imul(this.a ^ word, 0x01000193) >>> 0;
		this.b = Math.imul((this.b ^ word) + 0x7f4a7c15, 0x85ebca6b) >>> 0;
		this.b ^= this.b >>> 13;
		return this;
	}
}

/**
 * Runs `run` with every packet movement any model records folded into `digest`, in the order it is recorded:
 * each cable crossing, each wait and service at a machine, and each end of a packet. This is what catches a
 * refactor that reorders two requests at the same instant without moving a score.
 */
export function withTraffic<T>(digest: Digest, run: () => T): T {
	const recorder = Traffic.prototype;
	const { leg, stay, settle, end } = recorder;
	recorder.leg = function (this: Traffic, packet, from, to, t0, t1, reply = false) {
		digest.num(1).num(packet.id).str(from).str(to).num(t0).num(t1).flag(reply);
		return leg.call(this, packet, from, to, t0, t1, reply);
	};
	recorder.stay = function (this: Traffic, packet, node, arrive, start = arrive, finish = start, options) {
		digest.num(2).num(packet.id).str(node).num(arrive).num(start).num(finish)
			.flag(options?.rejected).str(options?.waitsAt ?? '');
		return stay.call(this, packet, node, arrive, start, finish, options);
	};
	recorder.settle = function (this: Traffic, entry, start, finish = start) {
		digest.num(3).num(entry.id).str(entry.node).num(start).num(finish);
		return settle.call(this, entry, start, finish);
	};
	recorder.end = function (this: Traffic, id, at, lost) {
		digest.num(4).num(id).num(at).flag(lost);
		return end.call(this, id, at, lost);
	};
	try {
		return run();
	} finally {
		Object.assign(recorder, { leg, stay, settle, end });
	}
}
