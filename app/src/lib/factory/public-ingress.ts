import { fiberSocket, fiberSockets, machines, type Board, type Machine } from './topology';
import { DnsCache } from './dns-cache';

const cohortCount = 60;
const lineBuffer = 16;
export const fiberLease = 5;

interface Line {
	id: string;
	ip: string;
	weight: number;
	downUntil: number;
	freeAt: number;
	capacity: number;
	connected: boolean;
	assigned: number;
	served: number;
	dropped: number;
	peakQueue: number;
}

export function leaseFiber(board: Board) {
	const slots = new Set(board.nodes.filter(node => node.kind === 'client').map(node => node.fiberSlot ?? 0));
	const slot = fiberSockets.findIndex((_, index) => !slots.has(index));
	if (slot < 0) return null;

	const fiber: Machine = {
		id: 'fiber-' + (slot + 1),
		kind: 'client',
		label: 'Fiber ' + (slot + 1),
		fiberSlot: slot,
		...fiberSocket(slot),
		level: 1,
	};
	board.nodes.push(fiber);
	return fiber;
}

/** Stub resolvers hold their address until TTL. Each line owns its own finite input queue. */
export class PublicIngress {
	private readonly lines = new Map<string, Line>();
	private readonly dns = new DnsCache(cohortCount);
	private readonly eligible: Line[] = [];
	private lookup = 0;
	private totalWeight = 0;
	private second = 0;
	unresolved = 0;
	lastRejectedLine = '';
	lastRejection: 'dns' | 'offline' | 'queue' | null = null;

	constructor(public ttl = 4) {}

	begin(board: Board, wired: (node: Machine) => boolean, second: number) {
		this.second = second;
		for (const line of this.lines.values()) line.connected = false;
		for (const node of board.nodes) {
			if (node.kind !== 'client') continue;
			let line = this.lines.get(node.id);
			if (!line) {
				line = { id: node.id, ip: '192.0.2.' + (10 + (node.fiberSlot ?? 0)), weight: 1,
					downUntil: 0, freeAt: 0, capacity: 0, connected: false, assigned: 0, served: 0,
					dropped: 0, peakQueue: 0 };
				this.lines.set(node.id, line);
			}
			line.connected = wired(node);
			line.capacity = machines.client.capacity * node.level;
		}
		this.updateEligible();
	}

	private updateEligible() {
		this.eligible.length = 0;
		this.totalWeight = 0;
		for (const line of this.lines.values()) {
			if (!line.connected || line.downUntil > this.second || line.weight === 0) continue;
			this.eligible.push(line);
			this.totalWeight += line.weight;
		}
	}

	setWeight(id: string, weight: number) {
		const line = this.lines.get(id);
		if (line) line.weight = weight;
	}

	cut(id: string, second: number, duration = 8) {
		const line = this.lines.get(id);
		if (line) {
			line.downUntil = second + duration;
			line.freeAt = 0;
		}
	}

	offline(id: string, at: number) {
		const line = this.lines.get(id);
		return !!line && line.downUntil * 1000 > at;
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
		this.lastRejectedLine = '';
		this.lastRejection = null;
		const address = this.dns.lookup(at, this.ttl * 1000, this.resolve, 1e-8);
		if (address === undefined) {
			this.unresolved++;
			this.lastRejection = 'dns';
			return null;
		}
		const line = this.lines.get(address)!;
		line.assigned++;
		const waiting = Math.max(0, Math.ceil((line.freeAt - at) * line.capacity / 1000 - 1e-8));
		if (!line.connected || this.offline(line.id, at) || waiting >= lineBuffer) {
			line.dropped++;
			this.lastRejectedLine = line.id;
			this.lastRejection = !line.connected || this.offline(line.id, at) ? 'offline' : 'queue';
			return null;
		}
		line.peakQueue = Math.max(line.peakQueue, waiting);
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

	snapshot(second = this.second) {
		return [...this.lines.values()].map(({ freeAt, downUntil, ...line }) => ({
			...line,
			offline: downUntil > second,
			remaining: Math.max(0, downUntil - second),
		}));
	}
}
