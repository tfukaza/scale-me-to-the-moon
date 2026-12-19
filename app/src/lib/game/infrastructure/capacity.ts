import { area, type HostPlan, type WorkloadPlan, type Infrastructure, type Demand } from './plan';
import type { RegionalNetwork } from './regions';

/** The introductory unit bundles CPU and RAM. The fixed rack still requests them independently. */
export function insufficient(cpu: number, memory: number, availableCpu: number, availableMemory: number) {
	return cpu > availableCpu ? 'Insufficient CPU' : memory > availableMemory ? 'Insufficient memory' : '';
}
export function excluded(taint: string | null, tolerated: boolean, existing = false) {
	return !!taint && taint !== 'None' && !tolerated && (!existing || taint === 'NoExecute');
}
/** A score tier dominates all smaller terms for up to 140 cells and 40 replicas. */
export function placementRank(used: number, peers: number, pack = false, zonePeers = 0, preference = 0) {
	return zonePeers * 1e6 + preference * 10000 + (pack ? -used : peers * 180 + used);
}
export const rentalRate = (spot: boolean) => (spot ? 3 : 8);
export const rates = {
	owned: 1,
	'on-demand': rentalRate(false),
	committed: 5,
	spot: rentalRate(true),
	reserved: 8,
	managed: 12,
};
export const unitsOf = (w: WorkloadPlan) => w.units + Number(w.sidecar);
export type HostPhase = 'ready' | 'starting' | 'offline' | 'idle' | 'unavailable';
export class NodeCapacity {
	taint: HostPlan['taint'] = 'None';
	phase: HostPhase = 'idle';
	until = 0;
	emptySince = 0;
	signalAt = 0;
	acknowledgedAt = -1;
	used = 0;
	/** A started second is billed even when a batch Pod exits during it. */
	billableUnits = 0;
	planned = 0;
	readonly size: number;
	readonly peers = new Map<string, number>();
	constructor(
		readonly spec: HostPlan,
		readonly managed = false,
	) {
		this.size = area(spec);
		if (managed || spec.start === 'always') this.phase = 'ready';
	}
	start(at: number) {
		this.phase = 'starting';
		this.until = at + (this.spec.purchase === 'owned' ? 8000 : 3000);
		this.emptySince = this.until;
	}
	update(at: number, network: RegionalNetwork) {
		const h = this.spec;
		this.planned = 0;
		this.taint = at >= (h.taintAt ?? 0) * 1000 ? h.taint : 'None';
		if (
			network.down('region', h.region, at) ||
			network.down('host', h.id, at) ||
			network.down('zone', h.region + '/' + h.zone, at) ||
			(h.purchase === 'spot' && network.down('spot', h.region, at))
		) {
			this.phase = 'offline';
			return;
		}
		if (this.managed) {
			this.phase = 'ready';
			return;
		}
		if (h.start === 'scheduled' && (at < h.from * 1000 || at >= h.until * 1000)) {
			this.phase = 'idle';
			return;
		}
		if (this.phase === 'starting' && at >= this.until) this.phase = 'ready';
		if (this.phase === 'ready' && h.start === 'automatic') {
			if (!this.used && at - this.emptySince >= 4000) this.phase = 'idle';
		}
		if (this.phase === 'ready' || this.phase === 'starting') return;
		if (!['reserved', 'owned'].includes(h.purchase) && network.down('shortage', h.region, at)) {
			this.phase = 'unavailable';
			return;
		}
		this.phase = 'idle';
		if (h.start !== 'automatic') this.start(at);
	}
	change(w: WorkloadPlan, delta: 1 | -1, at: number) {
		this.signalAt = at;
		this.used += delta * unitsOf(w);
		if (!this.used) this.emptySince = at;
		this.peers.set(w.id, (this.peers.get(w.id) ?? 0) + delta);
	}
	/** Placement restrictions independent of the number of free units. */
	// Preserve the first failed constraint independently of its wording.
	// An empty slot may still be unsuitable for the requested workload.
	restriction(w: WorkloadPlan, zone?: string) {
		const h = this.spec;
		if (w.standalone ? h.id !== w.standalone || h.joined : !h.joined) return 'connection';
		if (w.requiredHost && h.id !== w.requiredHost) return 'host';
		if (this.managed && (w.controller === 'DaemonSet' || w.gpu || w.volume)) return 'managed';
		if (zone && h.zone !== zone) return 'zone';
		if (w.gpu && !h.gpu) return 'gpu';
		if (w.selector && h.pool !== w.selector) return 'pool';
		if (excluded(this.taint, w.tolerate)) return 'taint';
	}
	exclusion(w: WorkloadPlan, zone?: string) {
		switch (this.restriction(w, zone)) {
			case 'connection': return 'Not connected';
			case 'host': return 'Requires host ' + w.requiredHost;
			case 'managed': return 'Managed pool incompatible';
			case 'zone': return 'Volume in zone ' + zone;
			case 'gpu': return 'Requires GPU';
			case 'pool': return 'Requires pool ' + w.selector;
			case 'taint': return 'Untolerated ' + this.taint;
			default: return '';
		}
	}
	reason(w: WorkloadPlan, zone?: string) {
		const restriction = this.exclusion(w, zone);
		if (restriction) return restriction;
		const units = unitsOf(w);
		if (units > this.size - this.used - this.planned)
			return units === 1 ? 'Needs 1 free unit' : 'Needs ' + units + ' units together';
		return '';
	}
}

/** Costs are in fictional credits. Benchmarks use a short contract covering the measured window. */
export class InfrastructureLedger {
	/** Actual whole-host charges. Managed pools are billed by active units. */
	onHostCharge?: (node: NodeCapacity, price: number) => void;
	purchase = 0;
	rent = 0;
	storage = 0;
	idle = 0;
	managed = 0;
	readonly poolSpend = new Map<string, number>();
	readonly prices: typeof rates;
	constructor(plan: Infrastructure, prices?: Demand['prices']) {
		this.prices = { ...rates, ...prices };
		for (const h of plan.hosts) if (h.purchase === 'owned') this.purchase += area(h) * 0.5 * (h.gpu ? 2 : 1);
	}
	unitRate(h: HostPlan) {
		return (this.prices[h.purchase] * (h.gpu ? 2 : 1)) / 100;
	}
	charge(node: NodeCapacity) {
		const h = node.spec;
		if (node.managed) {
			const price = (node.billableUnits * this.prices.managed) / 100;
			this.managed += price;
			this.poolSpend.set(h.region, (this.poolSpend.get(h.region) ?? 0) + price);
			return;
		}
		if (
			(h.purchase === 'on-demand' || h.purchase === 'spot') &&
			node.phase !== 'ready' &&
			node.phase !== 'starting'
		)
			return;
		const rate = this.unitRate(h);
		const price = node.size * rate;
		this.rent += price;
		this.idle += (node.size - node.billableUnits) * rate;
		this.onHostCharge?.(node, price);
	}
	total(network: RegionalNetwork) {
		return this.purchase + this.storage + this.rent + this.managed + network.cost + network.plan.links.length;
	}
}
