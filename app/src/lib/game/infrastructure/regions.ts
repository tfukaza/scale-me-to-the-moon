import { DnsCache } from '../../factory/dns-cache';
import type { Fault, Infrastructure, Wan } from './plan';

/** A local crossing is independent of floor coordinates and cable routing. */
export const localTransitMs = 4;
export const connects = (l: Wan, a: string, b: string) => (l.a === a && l.b === b) || (l.a === b && l.b === a);
export const regionOf = (machine: { region?: string }) => machine.region ?? 'local';

/** A reservation is still in flight until its arrival or the first cut. */
export interface Transit {
	readonly due: number;
	/** End of serialization on a private circuit, before propagation. */
	readonly sent?: number;
	readonly interrupted?: number;
}

/** One cohort's address decision, before any service admission. Times are in ms. */
export interface AddressLookup {
	readonly service: string;
	readonly cohort: number;
	readonly at: number;
	readonly address?: string;
	readonly cached: boolean;
	readonly issued: number;
	readonly expires: number;
	readonly admitted: boolean;
}

/** A fiber outage only affects public access. Private crossings share a finite circuit per direction. */
export class RegionalNetwork {
	private readonly dns = new Map<string, DnsCache>();
	private readonly lanes = new Map<string, number>();
	private cursor = 0;
	private healthy?: (id: string) => boolean;
	private now = 0;
	private resolved = false;
	/** Address reused by the last client, including a hit on a closed entrance. */
	cachedAddress?: string;
	/** Capture on dispatch. Later lookups can finish before this visit does. */
	lastLookup?: AddressLookup;
	onLookup?: (lookup: AddressLookup) => void;
	transfers = 0;
	cost = 0;
	constructor(
		readonly plan: Infrastructure,
		readonly faults: readonly Fault[] = [],
	) {}
	down(kind: Fault['kind'], target: string, at: number) {
		return this.faults.some(
			(f) =>
				f.kind === kind && (f.target === target || f.target === '*') && at >= f.at * 1000 && at < f.until * 1000,
		);
	}
	publicUp(region: string, at: number) {
		return !this.down('fiber', region, at) && !this.down('region', region, at);
	}
	private readonly resolve = () => {
		this.resolved = true;
		let total = 0;
		for (const region of this.plan.regions)
			if (this.publicUp(region.id, this.now) && region.weight && (!this.healthy || this.healthy(region.id))) {
				if (this.plan.routing === 'failover') return region.id;
				total += region.weight;
			}
		if (!total) return;
		// Distribute even short bursts across the weighted address set.
		let slot = ((this.cursor++ * 0.61803398875) % 1) * total;
		for (const region of this.plan.regions)
			if (this.publicUp(region.id, this.now) && (!this.healthy || this.healthy(region.id))) {
				slot -= region.weight;
				if (slot < 0) return region.id;
			}
	};
	ingress(at: number, healthy?: (id: string) => boolean, service = '') {
		let cache = this.dns.get(service);
		if (!cache) this.dns.set(service, (cache = new DnsCache(60)));
		this.healthy = healthy;
		this.now = at;
		this.resolved = false;
		const address = cache.lookup(at, this.plan.ttl * 1000, this.resolve);
		this.cachedAddress = this.resolved ? undefined : address;
		const admitted = !!address && this.publicUp(address, at);
		if (this.onLookup) {
			const { cohort, issued, expires } = cache.lastEntry;
			this.lastLookup = {
				service, cohort, at, address, cached: !this.resolved, admitted,
				issued: address === undefined ? at : issued,
				expires: address === undefined ? at : expires,
			};
			this.onLookup(this.lastLookup);
		} else this.lastLookup = undefined;
		return admitted ? address : undefined;
	}
	available(l: Wan, at: number) {
		return (
			!this.down('link', l.a + '>' + l.b, at) &&
			!this.down('link', l.b + '>' + l.a, at) &&
			!this.down('region', l.a, at) &&
			!this.down('region', l.b, at)
		);
	}
	cross(a: string, b: string, at: number) {
		const flight = this.reserve(a, b, at);
		return flight?.interrupted === undefined ? flight?.due : undefined;
	}
	reserve(a: string, b: string, at: number, delay = 0, fiber = false): Transit | undefined {
		if (this.down('region', a, at) || this.down('region', b, at)) return;
		const ready = at + delay;
		if (a === b) {
			if (fiber && !this.publicUp(a, at)) return;
			const due = ready + localTransitMs;
			let interrupted: number | undefined;
			for (const f of this.faults) {
				if (f.kind !== 'region' && !(fiber && f.kind === 'fiber')) continue;
				if (f.target !== '*' && f.target !== a) continue;
				const cut = f.at * 1000;
				if (cut > at && cut <= (interrupted ?? due) && f.until > f.at) interrupted = cut;
			}
			return { due, interrupted };
		}
		const link = this.plan.links.find((l) => connects(l, a, b));
		if (!link || !this.available(link, at)) return;
		const lane = a + '>' + b;
		const end = Math.max(ready, this.lanes.get(lane) ?? 0) + 1000 / link.perSecond;
		if (end - ready > 1000) return;
		this.lanes.set(lane, end);
		this.transfers++;
		this.cost += link.price;
		const due = end + link.latencyMs;
		let interrupted: number | undefined;
		for (const f of this.faults) {
			const cut = f.at * 1000;
			if (cut > at && cut <= (interrupted ?? due) && !this.available(link, cut)) interrupted = cut;
		}
		return { due, interrupted, sent: end };
	}
}
