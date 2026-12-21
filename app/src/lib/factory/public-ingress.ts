import { machines, type Board, type Machine } from './topology';
import { DnsCache } from './dns-cache';

const cohortCount = 60;
const lineBuffer = 16;

interface Line {
	id: string;
	weight: number;
	freeAt: number;
	capacity: number;
	connected: boolean;
	assigned: number;
	served: number;
	dropped: number;
}

/**
 * The public names of a floor with several public fibers. Customers' resolvers each hold the address they were
 * given until its TTL runs out, so a fiber that goes down keeps being sent to by those who still hold it. A new
 * answer is one of the fibers that are up, in proportion to their weights. Each fiber has a finite input queue.
 */
export class PublicIngress {
	private readonly lines = new Map<string, Line>();
	private readonly dns = new DnsCache(cohortCount);
	private readonly eligible: Line[] = [];
	private lookup = 0;
	private totalWeight = 0;
	private second = 0;
	unresolved = 0;

	/** @param ttl seconds a resolver keeps an address */
	constructor(public ttl = 4) {}

	/** Starts second `second`: `up` says which fibers are cabled and have power, and so may be handed out. */
	begin(board: Board, up: (node: Machine) => boolean, second: number) {
		this.second = second;
		for (const line of this.lines.values()) line.connected = false;
		for (const node of board.nodes) {
			if (node.kind !== 'client') continue;
			let line = this.lines.get(node.id);
			if (!line) {
				line = { id: node.id, weight: 1, freeAt: 0, capacity: 0, connected: false, assigned: 0, served: 0, dropped: 0 };
				this.lines.set(node.id, line);
			}
			line.connected = up(node);
			line.weight = node.weight ?? 1;
			line.capacity = machines.client.capacity * node.level;
		}
		this.updateEligible();
	}

	private updateEligible() {
		this.eligible.length = 0;
		this.totalWeight = 0;
		for (const line of this.lines.values()) {
			if (!line.connected || line.weight === 0) continue;
			this.eligible.push(line);
			this.totalWeight += line.weight;
		}
	}

	private resolve = () => {
		if (!this.totalWeight) return undefined;
		let slot = this.lookup++ % this.totalWeight;
		for (const line of this.eligible) {
			if (slot < line.weight) return line.id;
			slot -= line.weight;
		}
	};

	admit(at: number): { id: string; arrival: number } | null {
		const address = this.dns.lookup(at, this.ttl * 1000, this.resolve, 1e-8);
		if (address === undefined) {
			this.unresolved++;
			return null;
		}
		const line = this.lines.get(address)!;
		line.assigned++;
		const waiting = Math.max(0, Math.ceil((line.freeAt - at) * line.capacity / 1000 - 1e-8));
		if (!line.connected || waiting >= lineBuffer) {
			line.dropped++;
			return null;
		}
		line.freeAt = Math.max(at, line.freeAt) + 1000 / line.capacity;
		return { id: line.id, arrival: line.freeAt };
	}

	complete(id: string, ok: boolean) {
		const line = this.lines.get(id);
		if (!line) return;
		if (ok) line.served++;
		else line.dropped++;
	}

	checkpoint() {
		return {
			dns: this.dns.checkpoint(), lines: [...this.lines.values()].map(line => ({ ...line })),
			lookup: this.lookup, second: this.second, ttl: this.ttl, unresolved: this.unresolved,
		};
	}

	restore(state: ReturnType<PublicIngress['checkpoint']>) {
		this.dns.restore(state.dns);
		this.lines.clear();
		for (const line of state.lines) this.lines.set(line.id, { ...line });
		this.lookup = state.lookup;
		this.second = state.second;
		this.ttl = state.ttl;
		this.unresolved = state.unresolved;
		this.updateEligible();
	}
}
