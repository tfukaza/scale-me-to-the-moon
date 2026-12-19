/** Only plans are saved. All times in the scenario data are seconds except explicit ms values. */
export interface Cell {
	x: number;
	y: number;
}
export interface Area extends Cell {
	width: number;
	height: number;
}
export const deck = { width: 14, height: 10 };
export const area = (r: Area) => r.width * r.height;
export const inside = (r: Area, p: Cell) =>
	p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
export const overlap = (a: Area, b: Area) =>
	a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
export interface Region {
	id: string;
	weight: number;
	control?: Cell;
	/** Maximum spend per run. Zero disables provider-managed Pods. */
	managed: number;
}
export type Purchase = 'owned' | 'on-demand' | 'committed' | 'spot' | 'reserved';
export interface HostPlan extends Area {
	id: string;
	region: string;
	joined: boolean;
	zone: string;
	pool: string;
	gpu: boolean;
	taintAt?: number;
	taint: 'None' | 'NoSchedule' | 'NoExecute';
	purchase: Purchase;
	start: 'always' | 'scheduled' | 'automatic';
	from: number;
	until: number;
}
export type Controller = 'Deployment' | 'StatefulSet' | 'Job' | 'CronJob' | 'DaemonSet';
export type Image = 'nodejs' | 'ffmpeg' | 'postgresql' | 'otel';
export interface WorkloadPlan {
	id: string;
	region: string;
	/** An application pinned to an unregistered host runs without a controller. */
	standalone?: string;
	/** Optional hard host selector within the region's cluster. */
	requiredHost?: string;
	image: Image;
	version: number;
	controller: Controller;
	units: number;
	replicas: number;
	max: number;
	autoscale: boolean;
	selector: string;
	tolerate: boolean;
	prefer: 'owned' | 'cloud' | 'any' | 'managed';
	spread: 'pack' | 'host' | 'zone';
	gpu: boolean;
	sidecar: boolean;
	volume: boolean;
	/** Stable logical service and optional downstream dependency. */
	service: string;
	calls: string;
	/** Reads use standby on unavailability, or alternate ready services
	 * when balanced. Each calling Pod owns its copies and reader cursor. */
	lookup?: { service: string; maxAgeMs: number; first?: string; standby?: string; coalesce?: boolean; balance?: boolean };
	/** Publish each successful commit asynchronously to another service. */
	replicateTo?: string;
	readOnly?: boolean;
	weight: number;
	every: number;
	completions: number;
	/** When to roll out a new revision. Zero leaves the starting image unchanged. */
	rollAt: number;
	nextVersion: number;
}
export interface Wan {
	a: string;
	b: string;
	latencyMs: number;
	perSecond: number;
	price: number;
}
export interface Infrastructure {
	regions: Region[];
	hosts: HostPlan[];
	workloads: WorkloadPlan[];
	links: Wan[];
	routing: 'weighted' | 'failover';
	ttl: number;
}
export interface Fault {
	at: number;
	until: number;
	kind: 'region' | 'fiber' | 'link' | 'host' | 'zone' | 'spot' | 'shortage' | 'crash' | 'delete';
	target: string;
}
export interface Requests {
	at: number;
	until: number;
	rate: number;
	service: string;
	deadline: number;
	version?: number;
	via?: string;
	key?: string;
}
export interface Demand {
	duration: number;
	readonly linkLoss?: readonly import('../engine/link-loss').LinkLoss[];
	/** Fictional rates in hundredths of a credit per unit-second. */
	prices?: Partial<Record<Purchase | 'managed', number>>;
	requests?: Requests[];
	jobs?: { at: number; count: number; workMs: number; service: string; region?: string; gpu?: boolean }[];
	records?: { at: number; service: string; key: string; action: 'read' | 'write'; region?: string;
		via?: string; version?: number }[];
	faults?: Fault[];
}
export const host = (id: string, region: string, rect: Area, purchase: Purchase = 'owned'): HostPlan => ({
	id,
	region,
	...rect,
	purchase,
	joined: true,
	zone: 'A',
	pool: 'general',
	gpu: false,
	taint: 'None',
	start: 'always',
	from: 0,
	until: 60,
});
export function workload(id: string, region: string, image: Image): WorkloadPlan {
	return {
		id,
		region,
		image,
		version: 1,
		units: 1,
		replicas: 1,
		max: 10,
		autoscale: false,
		controller: image === 'postgresql' ? 'StatefulSet' : image === 'otel' ? 'DaemonSet' : 'Deployment',
		selector: '',
		prefer: 'any',
		spread: 'host',
		tolerate: false,
		sidecar: false,
		volume: false,
		gpu: false,
		service: image === 'nodejs' ? 'web' : image === 'ffmpeg' ? 'video' : image === 'postgresql' ? 'db' : 'logs',
		calls: '',
		weight: 100,
		every: 6,
		completions: 1,
		rollAt: 0,
		nextVersion: 2,
	};
}
export const controlArea = (p: Cell): Area => ({ ...p, width: 3, height: 3 });
export const fiberArea = { x: 0, y: 3, width: 2, height: 3 };
export function free(plan: Infrastructure, region: string, rect: Area, except?: string) {
	const control = plan.regions.find((r) => r.id === region)?.control;
	return (
		rect.width >= 1 &&
		rect.height >= 1 &&
		rect.x >= 0 &&
		rect.y >= 0 &&
		rect.x + rect.width <= deck.width &&
		rect.y + rect.height <= deck.height &&
		!overlap(rect, fiberArea) &&
		(!control || except === 'control' || !overlap(rect, controlArea(control))) &&
		!plan.hosts.some((h) => h.region === region && h.id !== except && overlap(rect, h))
	);
}
export function validPlan(value: unknown): value is Infrastructure {
	if (!value || typeof value !== 'object') return false;
	const p = value as Partial<Infrastructure>;
	if (
		!Array.isArray(p.hosts) ||
		!Array.isArray(p.workloads) ||
		!Array.isArray(p.regions) ||
		!Array.isArray(p.links)
	)
		return false;
	const plan = value as Infrastructure;
	const { regions, hosts, workloads, links } = plan;
	const unique = new Set<string>();
	const id = (v: string) =>
		typeof v === 'string' && /^[a-zA-Z0-9_-]+$/.test(v) && !unique.has(v) && !!unique.add(v);
	const n = (v: number, min = 0, max = 3600) => Number.isInteger(v) && v >= min && v <= max;
	const point = (r: Cell) => n(r.x) && n(r.y);
	const exists = (region: string) => regions.some((r) => r.id === region);
	try {
		return (
			n(regions.length, 1, 4) &&
			hosts.length <= 64 &&
			workloads.length <= 40 &&
			links.length <= 6 &&
			n(plan.ttl, 0, 60) &&
			['weighted', 'failover'].includes(plan.routing) &&
			regions.every(
				(r) =>
					id(r.id) &&
					n(r.weight, 0, 100) &&
					n(r.managed) &&
					(!r.control || (point(r.control) && free(plan, r.id, controlArea(r.control), 'control'))),
			) &&
			hosts.every(
				(h) =>
					id(h.id) &&
					exists(h.region) &&
					point(h) &&
					n(h.width, 1) &&
					n(h.height, 1) &&
					free(plan, h.region, h, h.id) &&
					['owned', 'on-demand', 'committed', 'reserved', 'spot'].includes(h.purchase) &&
					['always', 'scheduled', 'automatic'].includes(h.start) &&
					(h.taintAt === undefined || n(h.taintAt)) &&
					n(h.from) &&
					n(h.until, 1) &&
					(h.start !== 'scheduled' || h.until > h.from) &&
					['None', 'NoSchedule', 'NoExecute'].includes(h.taint) &&
					typeof h.joined === 'boolean' &&
					typeof h.gpu === 'boolean' &&
					typeof h.zone === 'string' &&
					typeof h.pool === 'string',
			) &&
			workloads.every(
				(w) =>
					id(w.id) &&
					exists(w.region) &&
					n(w.units, 1, 140) &&
					n(w.max, 1, 64) &&
					n(w.replicas, 1, 64) &&
					(!w.standalone || hosts.some((h) => h.region === w.region && h.id === w.standalone)) &&
					(!w.requiredHost ||
						(!w.standalone && hosts.some((h) => h.region === w.region && h.id === w.requiredHost))) &&
					n(w.version, 1, 3) &&
					n(w.nextVersion, 1, 3) &&
					n(w.every, 1) &&
					n(w.completions, 1, 100) &&
					n(w.rollAt) &&
					n(w.weight, 0, 100) &&
					['nodejs', 'ffmpeg', 'postgresql', 'otel'].includes(w.image) &&
					['owned', 'cloud', 'managed', 'any'].includes(w.prefer) &&
					['pack', 'host', 'zone'].includes(w.spread) &&
					(!w.autoscale || w.max >= w.replicas) &&
					(w.image === 'postgresql'
						? w.controller === 'StatefulSet'
						: w.image === 'otel'
							? w.controller === 'DaemonSet'
							: w.controller === 'Deployment' ||
								(w.image === 'ffmpeg' && ['Job', 'CronJob'].includes(w.controller))) &&
					(!w.volume || w.image === 'postgresql') &&
					(!w.lookup || (typeof w.lookup.service === 'string' && typeof w.lookup.maxAgeMs === 'number' &&
						w.lookup.maxAgeMs >= 0 && (w.lookup.first === undefined || typeof w.lookup.first === 'string') &&
						(w.lookup.standby === undefined || typeof w.lookup.standby === 'string') &&
						(w.lookup.balance === undefined || typeof w.lookup.balance === 'boolean') &&
						(!w.lookup.balance || (!!w.lookup.standby && w.lookup.standby !== (w.lookup.first ?? w.lookup.service))) &&
						(w.lookup.coalesce === undefined || typeof w.lookup.coalesce === 'boolean'))) &&
					(w.replicateTo === undefined || (w.image === 'postgresql' && typeof w.replicateTo === 'string')) &&
					(w.readOnly === undefined || (w.image === 'postgresql' && typeof w.readOnly === 'boolean')) &&
					[w.service, w.calls, w.selector].every((s) => typeof s === 'string') &&
					[w.gpu, w.volume, w.autoscale, w.sidecar, w.tolerate].every((b) => typeof b === 'boolean'),
			) &&
			links.every(
				(l) =>
					exists(l.a) &&
					exists(l.b) &&
					l.a !== l.b &&
					n(l.perSecond, 1, 10000) &&
					n(l.latencyMs) &&
					Number.isFinite(l.price) &&
					l.price >= 0,
			)
		);
	} catch {
		return false;
	}
}
