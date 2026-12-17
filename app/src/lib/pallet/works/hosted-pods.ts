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
	private readonly serving = new Map<number, number>();
	private readonly collectors = new Map<number, { pad: number; slot: number }>();
	private entering?: number;
	private logging = false;
	private readonly controllers = new Map<string, { pad: number; reason?: () => string; initialVersion?: number }>();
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
			this.fitted[pad].host = {
				capacity: h.width * h.height, power: { id: h.id, zone: h.zone }, placements: [], busy: [],
			};
		}
		run.onService = (pod, node, start, end) => {
			const pad = this.pads.get(node);
			const delivery = this.entering;
			this.entering = undefined;
			if (pad === undefined) return;
			const slot = this.slot(pod);
			this.fitted[pad].host!.busy!.push([start, end, slot]);
			if (delivery !== undefined) this.serving.set(delivery, slot);
		};
	}

	/** InfrastructureRun issues the admitted stay and its service reservation
	 * together. Bind by delivery, since even the full interval can coincide
	 * on two Pods. A refusal has no corresponding reservation. */
	admitted(id: number) {
		this.entering = id;
	}

	/** Preserve the intake observer. Only an accepted request owns a
	 * reservation and a failed response never advances a paper roll. */
	observeLogs() {
		this.logging = true;
		const observe = this.run.onAdmission;
		this.run.onAdmission = (stay, region, entry) => {
			observe?.(stay, region, entry);
			if (entry && !stay.rejected) this.admitted(stay.id);
		};
	}

	finishRead(id: number, printedAt?: number) {
		const slot = this.serving.get(id);
		this.serving.delete(id);
		if (printedAt !== undefined && slot !== undefined) {
			const owner = this.collectors.get(slot);
			if (owner) (this.fitted[owner.pad].host!.prints ??= []).push([printedAt, owner.slot]);
		}
		return slot;
	}

	template(id: string, pad: number) {
		// Bind the selected pool once. The complete journal includes unrelated
		// hosts, while the short label on the Job has room for one reason.
		const controller = this.run.controller;
		const group = controller.groups.find((g) => g.spec.id === id);
		const pool = group?.spec.selector && controller.nodes.filter((n) =>
			n.spec.pool === group.spec.selector && n.spec.region === group.spec.region);
		const node = pool && pool.length === 1 ? pool[0] : undefined;
		const reason = group && node ? () => {
			// A boot reservation consumes capacity before the Pod can start.
			if (node.phase === 'starting') return 'Host booting';
			if (node.phase === 'offline') return 'Host offline';
			return node.reason(group.spec, group.disk?.zone);
		} : undefined;
		const spec = group?.spec;
		const versioned = spec?.controller === 'Deployment' &&
			(spec.rollAt || this.run.demand.requests?.some((w) => w.service === spec.service && w.version !== undefined));
		this.controllers.set(id, { pad, reason, initialVersion: versioned ? spec.version : undefined });
		this.fitted[pad].controller = [];
	}

	templatePad(id: string) {
		return this.controllers.get(id)?.pad;
	}

	/** Capture state changes at controller ticks and exact worker releases.
	 * The renderer can seek these records without replaying a controller. */
	recordControllers(frame: InfrastructureFrame, at: number) {
		for (const { id, desired, ready, pending, version, reason: fullReason } of frame.groups) {
			const template = this.controllers.get(id);
			if (!template) continue;
			const reason = (pending && template.reason?.()) || fullReason;
			const states = this.fitted[template.pad].controller!;
			const last = states.at(-1);
			// Count actual starts. During scale-down the ready population can
			// exceed the desired count, and an unplaced Pod has no host yet.
			let boots = 0, original = 0, starting = 0, retiring = 0;
			let rollout: string | undefined, failed = 0;
			for (const node of frame.nodes) for (const pod of node.pods) {
				if (pod.group !== id) continue;
				if (pod.phase === 'ready') original += Number(pod.version !== version);
				else if (pod.phase === 'failed') failed++;
				else if (pod.phase === 'starting') {
					boots++;
					starting = pod.version;
				} else retiring = pod.version;
			}
			if (template.initialVersion !== undefined) {
				rollout = original ? original + '×v' + template.initialVersion : '';
				if (ready > original) rollout += (rollout ? ' · ' : '') + (ready - original) + '×v' + version;
				const detail = failed ? 'v' + version + ' failed' : starting ? 'v' + starting + ' boot'
					: retiring ? 'v' + retiring + ' drain' : '';
				if (detail) rollout += (rollout ? ' · ' : '') + detail;
				else if (pending) rollout += (rollout ? ' → ' : '') + 'v' + version;
			}
			if (last && last.ready === ready && last.starting === boots && last.desired === desired &&
				last.pending === pending && last.reason === reason && last.rollout === rollout && last.failed === failed) continue;
			if (last?.at === at) states.pop();
			states.push({ at, desired, ready, starting: boots, pending, reason, rollout, failed });
		}
	}

	slot(id: number) {
		if (!this.slots.has(id)) this.slots.set(id, this.slots.size);
		return this.slots.get(id)!;
	}

	record(node: Node, at: number) {
		const pad = this.pads.get(node.id);
		if (pad === undefined) return;
		const placements = this.fitted[pad].host!.placements;
		const last = placements.at(-1);
		const shortage = this.shortage((spec) => this.controllers.has(spec.id));
		const owner = shortage && this.templatePad(shortage.spec.id);
		const waiting = shortage?.pad === pad && owner !== undefined
			? { units: shortage.needed, free: node.size - node.used, pad: owner } : undefined;
		const prior = last?.pods;
		if (
			last?.phase === node.phase && last.waiting?.pad === waiting?.pad &&
			last.waiting?.units === waiting?.units && prior && prior.length === node.pods.length && node.pods.every((p, i) =>
				p.id === prior[i].id && p.offset === prior[i].offset && p.units === prior[i].units &&
				p.version === prior[i].version && (p.phase === 'ready') === prior[i].ready &&
				(p.phase === 'failed') === prior[i].failed && (p.phase === 'draining') === prior[i].draining)
		) return;
		const pods = node.pods.map(({ id, group, offset, units, phase, image, sidecar, version }) => ({
			id, group, slot: this.slot(id), offset, units, image, sidecar, version,
			ready: phase === 'ready', failed: phase === 'failed', draining: phase === 'draining',
		}));
		if (this.logging) {
			// A sidecar shares the serving Pod's identity. An independent
			// collector follows its own Pod when the host repacks the row.
			if (prior) for (const pod of prior) this.collectors.delete(pod.slot);
			const agent = pods.find((p) => p.image === 'otel' && p.ready);
			for (const pod of pods) {
				const owner = pod.sidecar ? pod : agent;
				if (owner && pod.ready) this.collectors.set(pod.slot, { pad, slot: owner.slot });
			}
		}
		// Several Jobs may release their units in the very same instant.
		if (placements.at(-1)?.at === at) placements.pop();
		let draining = 0;
		for (const pod of pods) if (pod.draining) draining++;
		placements.push({ at, phase: node.phase, used: node.used, draining, waiting, pods });
	}

	/** Job completions can fall between two controller reconciliations. */
	released(node: string, at: number) {
		const frame = this.run.snapshot();
		this.recordControllers(frame, at);
		const host = frame.nodes.find((n) => n.id === node);
		if (host) this.record(host, at);
	}

	/** Only blame space if the scheduler has a pending Pod and just one
	 * eligible host. A full host elsewhere may never have been a candidate. */
	shortage(match: (spec: WorkloadPlan) => boolean) {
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
		return { pad, spec, version, needed, pool };
	}

	conflict(match: (spec: WorkloadPlan) => boolean): Mark['diagnosis'] {
		const shortage = this.shortage(match);
		if (!shortage) return;
		const { pad, spec, version, needed, pool } = shortage;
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
