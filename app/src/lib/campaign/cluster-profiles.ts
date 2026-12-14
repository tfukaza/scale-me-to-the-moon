import {
	host,
	workload,
	validPlan,
	type Infrastructure,
	type Image,
	type WorkloadPlan,
	type Region,
	type HostPlan,
} from '../game/infrastructure/plan';

type Field =
	| keyof WorkloadPlan
	| keyof HostPlan
	| keyof Region
	| 'routing'
	| 'ttl'
	| 'links'
	| 'build'
	| 'remove'
	| 'regions'
	| 'deploy';
export interface ClusterProfile {
	fields: readonly Field[];
	images?: readonly Image[];
	focus: Record<string, string>;
}
export const clusterProfiles: Record<string, ClusterProfile> = {
	'shared-machine': { fields: ['units', 'replicas'], focus: {} },
	'keep-three': { fields: ['replicas', 'spread', 'zone'], focus: { 'zone-loss': 'H2' } },
	'recover-data': { fields: ['volume', 'zone'], focus: { 'move-disk': 'H2' } },
	'opening-night': {
		fields: ['replicas', 'max', 'autoscale', 'start', 'from', 'until'],
		focus: { 'scheduled-nodes': 'H2' },
	},
	'overnight-farm': {
		fields: [
			'purchase',
			'gpu',
			'pool',
			'selector',
			'taint',
			'taintAt',
			'tolerate',
			'every',
			'replicas',
			'completions',
			'sidecar',
			'deploy',
		],
		images: ['otel'],
		focus: { 'scheduled-export': 'ffmpeg' },
	},
	'release-day': {
		fields: ['width', 'height', 'version', 'rollAt', 'nextVersion', 'replicas', 'weight'],
		focus: { 'safe-rollout': 'H1' },
	},
	'second-region': {
		fields: ['routing', 'ttl', 'weight', 'links', 'replicas'],
		focus: { 'two-fibers': 'fiber', 'private-api': 'fiber' },
	},
	'hybrid-migration': {
		fields: [
			'build',
			'width',
			'height',
			'purchase',
			'start',
			'from',
			'until',
			'joined',
			'managed',
			'prefer',
			'requiredHost',
			'replicas',
		],
		focus: { 'hybrid-burst': 'control' },
	},
};
/** A construction campaign starts with fixed regional control planes only. */
export function constructionProfile(id: string): ClusterProfile {
	const base = clusterProfiles[id];
	return {
		focus: {},
		fields: [
			...base.fields,
			'build',
			'width',
			'height',
			'joined',
			'deploy',
			'remove',
			'purchase',
			...(id === 'overnight-farm' ? (['controller', 'service'] as const) : []),
			...(id === 'second-region' ? (['service', 'calls'] as const) : []),
		],
		images: id === 'overnight-farm' ? ['nodejs', 'ffmpeg', 'otel'] : ['nodejs'],
	};
}
export function allows(profile: ClusterProfile | undefined, key: string) {
	return !profile || profile.fields.some((k) => k === key);
}
// Reconstruct only permitted edits, including when loading a pre-profile save.
export function restoreMission(base: Infrastructure, saved: Infrastructure, profile: ClusterProfile) {
	const p = structuredClone(base);
	const can = (key: string) => allows(profile, key);
	function copy<T extends object>(target: T, source: T | undefined, keys: readonly (keyof T)[]) {
		if (source) for (const key of keys) if (can(String(key)) && key in source) target[key] = source[key];
	}
	copy(p, saved, ['routing', 'ttl']);
	for (const r of p.regions)
		copy(
			r,
			saved.regions.find((a) => a.id === r.id),
			['weight', 'managed'],
		);
	if (!can('links')) for (const r of p.regions) r.weight = base.regions.find((a) => a.id === r.id)!.weight;
	const exists = (id: string) => p.regions.some((a) => a.id === id);
	if (can('links'))
		p.links = saved.links
			.filter((l) => exists(l.a) && exists(l.b) && l.a !== l.b)
			.map(({ a, b, latencyMs, perSecond }) => ({ a, b, latencyMs, perSecond, price: 0.002 }));
	if (can('build'))
		for (const h of saved.hosts)
			if (exists(h.region) && !p.hosts.some((n) => n.id === h.id))
				p.hosts.push(host(h.id, h.region, { x: h.x, y: h.y, width: h.width, height: h.height }));
	for (const h of p.hosts)
		copy(
			h,
			saved.hosts.find((n) => n.id === h.id),
			[
				'width',
				'height',
				'zone',
				'pool',
				'purchase',
				'gpu',
				'taint',
				'taintAt',
				'start',
				'from',
				'until',
				'joined',
			],
		);
	for (const w of saved.workloads)
		if (exists(w.region) && profile.images?.includes(w.image) && !p.workloads.some((g) => g.id === w.id))
			p.workloads.push(workload(w.id, w.region, w.image));
	for (const w of p.workloads) {
		copy(
			w,
			saved.workloads.find((g) => g.id === w.id),
			[
				'controller','service','calls',
				'units',
				'replicas',
				'autoscale',
				'max',
				'spread',
				'volume',
				'requiredHost',
				'prefer',
				'selector',
				'tolerate',
				'gpu',
				'sidecar',
				'every',
				'completions',
				'version',
				'nextVersion',
				'rollAt',
				'weight',
			],
		);
		if (w.requiredHost && !p.hosts.some((h) => h.id === w.requiredHost)) delete w.requiredHost;
		if (can('links')) w.weight = base.workloads.find((g) => g.id === w.id)?.weight ?? 100;
	}
	return validPlan(p) ? p : structuredClone(base);
}
export function permitted(plan: Infrastructure, base: Infrastructure, profile?: ClusterProfile) {
	if (!validPlan(plan)) return false;
	if (!profile) return true;
	const restored = restoreMission(base, plan, profile);
	const keys = Object.keys(plan).concat(
		...[
			...plan.hosts,
			...plan.workloads,
			...plan.regions,
			...plan.links,
			...restored.hosts,
			...restored.workloads,
			...restored.regions,
			...restored.links,
		].map(Object.keys),
	);
	return JSON.stringify(plan, keys) === JSON.stringify(restored, keys);
}
