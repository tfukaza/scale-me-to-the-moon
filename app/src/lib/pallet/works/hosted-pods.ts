import { unitsOf } from '../../game/infrastructure/capacity';
import type { Image, WorkloadPlan } from '../../game/infrastructure/plan';
import type { InfrastructureFrame, InfrastructureRun } from '../../game/infrastructure/runtime';
import type { Fitted, Mark } from './types';

type Node = InfrastructureFrame['nodes'][number];
const names: Record<Image, string> = {
	nodejs: 'Node.js',
	ffmpeg: 'FFmpeg',
	otel: 'OTel',
	postgresql: 'PostgreSQL',
};

/** Reserve the last unit of each sidecar Pod for its attached logger. */
export function occupants(node: Node) {
	const counts = new Map<string, number>();
	let sidecars = 0;
	for (const p of node.pods) {
		const name = names[p.image];
		counts.set(name, (counts.get(name) ?? 0) + p.units - Number(p.sidecar));
		if (p.sidecar) sidecars++;
	}
	if (sidecars) counts.set(sidecars === 1 ? 'sidecar' : 'sidecars', sidecars);
	return Array.from(counts, ([name, n]) => n + ' ' + name).join(' + ');
}

/** Host records use the scheduler's Pod IDs. Dense display indices stay
 * with a Pod when a neighbour finishes and the remaining units repack. */
export class HostedPods {
	readonly pads = new Map<string, number>();
	private readonly slots = new Map<number, number>();
	readonly fitted: Fitted[];

	constructor(
		private readonly run: InfrastructureRun,
		pads: number,
		hostPads: readonly number[],
	) {
		this.fitted = Array.from({ length: pads }, () => ({}));
		for (const [i, h] of run.plan.hosts.entries()) {
			const pad = hostPads[i];
			this.pads.set(h.id, pad);
			this.fitted[pad].host = { capacity: h.width * h.height, placements: [], busy: [] };
		}
		run.onService = (pod, node, start, end) => {
			const pad = this.pads.get(node);
			if (pad !== undefined) this.fitted[pad].host!.busy!.push([start, end, this.slot(pod)]);
		};
	}

	slot(id: number) {
		if (!this.slots.has(id)) this.slots.set(id, this.slots.size);
		return this.slots.get(id)!;
	}

	record(node: Node, at: number) {
		const pad = this.pads.get(node.id);
		if (pad === undefined) return;
		const placements = this.fitted[pad].host!.placements;
		const prior = placements.at(-1)?.pods;
		if (
			prior && prior.length === node.pods.length && node.pods.every((p, i) =>
				p.id === prior[i].id && p.offset === prior[i].offset && p.units === prior[i].units &&
				p.version === prior[i].version && (p.phase === 'ready') === prior[i].ready &&
				(p.phase === 'failed') === prior[i].failed)
		) return;
		const pods = node.pods.map(({ id, offset, units, phase, image, sidecar, version }) => ({
			id, slot: this.slot(id), offset, units, image, sidecar, version,
			ready: phase === 'ready', failed: phase === 'failed',
		}));
		// Several Jobs may release their units in the very same instant.
		if (placements.at(-1)?.at === at) placements.pop();
		placements.push({ at, pods });
	}

	/** Job completions can fall between two controller reconciliations. */
	released(node: string, at: number) {
		const host = this.run.snapshot().nodes.find((n) => n.id === node);
		if (host) this.record(host, at);
	}

	/** Only blame space if the scheduler has a pending Pod and just one
	 * eligible host. A full host elsewhere may never have been a candidate. */
	conflict(match: (spec: WorkloadPlan) => boolean): Mark['diagnosis'] {
		const controller = this.run.controller;
		const groups = controller.groups.filter((g) => g.pending.length && match(g.spec));
		if (groups.length !== 1) return;
		const { spec, disk, version } = groups[0];
		const candidates = controller.nodes.filter((n) =>
			n.spec.region === spec.region && !n.exclusion(spec, disk?.zone));
		const pool = candidates[0];
		if (candidates.length !== 1 || pool.phase !== 'ready') return;
		const needed = unitsOf(spec);
		if (needed <= pool.size - pool.used) return;
		const pad = this.pads.get(pool.spec.id);
		if (pad === undefined) return;
		const node = this.run.snapshot().nodes.find((n) => n.id === pool.spec.id)!;
		const task = spec.controller === 'DaemonSet' ? 'DaemonSet'
			: version !== spec.version ? 'Rollout' : names[spec.image];
		const room = node.id + ' ' + node.used + '/' + node.size;
		return { pad, summary: [room, occupants(node), task + ' needs ' + needed].filter(Boolean).join(' · ') };
	}

	readiness(region: string, service: string): Mark['diagnosis'] {
		for (const pod of this.run.controller.pods.values()) {
			const spec = pod.group.spec;
			if (pod.phase !== 'failed' || spec.region !== region || spec.service !== service) continue;
			const id = pod.node.spec.id;
			const pad = this.pads.get(id);
			if (pad !== undefined) return { pad, summary: id + ' · v' + pod.version + ' failed readiness' };
		}
	}

	finish() {
		for (const { host } of this.fitted) host?.busy?.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
		return this.fitted;
	}
}
