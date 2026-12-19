/** Only plans are saved. All times in the scenario data are seconds except explicit ms values. */
export interface Cell {
	x: number;
	y: number;
}
export interface Area extends Cell {
	width: number;
	height: number;
}

export const area = (r: Area) => r.width * r.height;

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
