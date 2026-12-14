import { DnsCache } from '../../factory/dns-cache';
import type { Fault, Infrastructure, Wan } from './plan';

export const connects = (l: Wan, a: string, b: string) => (l.a === a && l.b === b) || (l.a === b && l.b === a);
export const regionOf = (machine: { region?: string }) => machine.region ?? 'local';

/** A fiber outage only affects public access. Private crossings share a finite circuit per direction. */
export class RegionalNetwork {
	private readonly dns = new Map<string, DnsCache>();
	private readonly lanes = new Map<string, number>();
	private cursor = 0;
	private healthy?: (id: string) => boolean;
	private now = 0;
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
		const r = cache.lookup(at, this.plan.ttl * 1000, this.resolve);
		return r && this.publicUp(r, at) ? r : undefined;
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
		if (this.down('region', a, at) || this.down('region', b, at)) return;
		if (a === b) return at + 4;
		const link = this.plan.links.find((l) => connects(l, a, b));
		if (!link || !this.available(link, at)) return;
		const lane = a + '>' + b;
		const end = Math.max(at, this.lanes.get(lane) ?? 0) + 1000 / link.perSecond;
		if (end - at > 1000) return;
		this.lanes.set(lane, end);
		this.transfers++;
		this.cost += link.price;
		const due = end + link.latencyMs;
		if (this.faults.some((f) => f.at * 1000 > at && f.at * 1000 <= due && !this.available(link, f.at * 1000)))
			return;
		return due;
	}
}
