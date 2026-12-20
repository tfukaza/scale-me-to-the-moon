import { unitsOf, type NodeCapacity } from '../../game/infrastructure/capacity';
import type { Image, WorkloadPlan } from '../../game/infrastructure/plan';
import type { InfrastructureFrame, InfrastructureRun } from '../../game/infrastructure/runtime';
import type { Fitted, Mark, PodState } from './types';

type Node = InfrastructureFrame['nodes'][number];
const names: Record<Image, string> = {
	nodejs: 'Server platform',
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
	private readonly services = new Map<string, number>();
	/** Hosts that actually carried a service, including idle replicas. */
	readonly serviceHosts = new Map<number, number[]>();
	private readonly accelerators = new Set<string>();
	private readonly slots = new Map<number, number>();
	private readonly serving = new Map<number, number>();
	private readonly collectors = new Map<number, { pad: number; slot: number }>();
	private entering?: number;
	private logging = false;
	private readonly controllers = new Map<string, { pad: number; reason?: () => string; restriction?: () => PodState['blocked']; initialVersion?: number }>();
	readonly fitted: Fitted[];

	constructor(
		private readonly run: InfrastructureRun,
		pads: number,
		hostPads: readonly number[],
	) {
		this.fitted = Array.from({ length: pads }, () => ({}));
		for (const spec of run.plan.workloads) if (spec.gpu) this.accelerators.add(spec.id);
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

	/** Follow the ledger at close, including paid startup and empty seconds. */
	observeLeases() {
		const { controller } = this.run;
		for (const node of controller.nodes) {
			const pad = this.pads.get(node.spec.id);
			if (pad === undefined || node.managed || node.spec.purchase === 'owned') continue;
			this.fitted[pad].host!.lease = { rate: controller.ledger.unitRate(node.spec) * node.size, spans: [] };
		}
		controller.ledger.onHostCharge = ({ spec }, price) => {
			const pad = this.pads.get(spec.id);
			const lease = pad === undefined ? undefined : this.fitted[pad].host?.lease;
			if (!lease) return;
			lease.rate = price;
			const until = this.run.now;
			const from = until - this.run.engine.intervalMs;
			const last = lease.spans.at(-1);
			if (last?.until === from) last.until = until;
			else lease.spans.push({ from, until });
		};
	}

	/** Preserve the intake observer. Only an accepted request owns a
	 * reservation and a failed response never advances a paper roll. */
	observeLogs() {
		this.logging = true;
		const observe = this.run.onAdmission;
		this.run.onAdmission = (stay, region, entry, pod) => {
			observe?.(stay, region, entry, pod);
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
		const restriction = group && node ? () => {
			if (node.phase !== 'ready') return;
			const by = node.restriction(group.spec, group.disk?.zone);
			const host = this.pads.get(node.spec.id);
			if (host !== undefined && (by === 'gpu' || by === 'taint')) return { host, by } as const;
		} : undefined;
		this.controllers.set(id, { pad, reason, restriction, initialVersion: versioned ? spec.version : undefined });
		this.fitted[pad].controller = [];
	}

	templatePad(id: string) {
		return this.controllers.get(id)?.pad;
	}

	service(id: string, pad: number) {
		this.services.set(id, pad);
		if (!this.serviceHosts.has(pad)) this.serviceHosts.set(pad, []);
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
			const blocked = pending ? template.restriction?.() : undefined;
			states.push({ at, desired, ready, starting: boots, pending, reason, blocked, rollout, failed });
		}
	}

	slot(id: number) {
		if (!this.slots.has(id)) this.slots.set(id, this.slots.size);
		return this.slots.get(id)!;
	}

	record(node: Node, at: number) {
		const pad = this.pads.get(node.id);
		if (pad === undefined) return;
		const { placements, busy } = this.fitted[pad].host!;
		const last = placements.at(-1);
		// An app can share the host without a separate controller on the
		// floor. Its sidecar still reserves space in the same Pod.
		const shortage = this.shortage(() => true, pad);
		const waiting = shortage
			? { units: shortage.needed, free: node.size - node.used, pad: this.templatePad(shortage.spec.id) ?? pad }
			: undefined;
		const prior = last?.pods;
		if (
			last?.phase === node.phase && last.waiting?.pad === waiting?.pad &&
			last.waiting?.units === waiting?.units && prior && prior.length === node.pods.length && node.pods.every((p, i) =>
				p.id === prior[i].id && p.offset === prior[i].offset && p.units === prior[i].units &&
				p.version === prior[i].version && (p.phase === 'ready') === prior[i].ready &&
				(p.phase === 'failed') === prior[i].failed && (p.phase === 'draining') === prior[i].draining)
		) return;
		const pods = node.pods.map(({ id, group, offset, units, phase, image, sidecar, version }) => {
			const servicePad = image === 'nodejs' || image === 'postgresql'
				? this.services.get(group) ?? this.templatePad(group) : undefined;
			const hosts = servicePad === undefined ? undefined : this.serviceHosts.get(servicePad);
			if (hosts && !hosts.includes(pad)) hosts.push(pad);
			return {
				id, group, servicePad, slot: this.slot(id), offset, units, image, sidecar, version,
				gpu: this.accelerators.has(group),
				ready: phase === 'ready', failed: phase === 'failed', draining: phase === 'draining',
			};
		});
		// Reservations are booked at admission. A restart invalidates even
		// those still waiting, but later work can use the same Pod ID.
		if (busy?.length && prior) {
			let gone: Set<number> | undefined;
			for (const p of prior) if ((p.ready || p.draining) &&
				!pods.some(q => q.id === p.id && (q.ready || q.draining))) (gone ??= new Set()).add(p.slot);
			if (gone) {
				let kept = 0;
				for (const interval of busy) {
					if (interval[1] > at && gone.has(interval[2])) {
						if (interval[0] >= at) continue;
						interval[1] = at;
					}
					busy[kept++] = interval;
				}
				busy.length = kept;
			}
		}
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
	shortage(match: (spec: WorkloadPlan) => boolean, hostPad?: number) {
		const controller = this.run.controller;
		let found: { pad: number; spec: WorkloadPlan; version: number; needed: number; pool: NodeCapacity } | undefined;
		groups: for (const group of controller.groups) {
			const { spec, disk, version } = group;
			if (!group.pending.length || !match(spec)) continue;
			let pool: NodeCapacity | undefined;
			for (const node of controller.nodes) {
				if (node.spec.region !== spec.region || node.exclusion(spec, disk?.zone)) continue;
				if (pool) continue groups;
				pool = node;
			}
			if (pool?.phase !== 'ready') continue;
			const needed = unitsOf(spec);
			if (needed <= pool.size - pool.used) continue;
			const pad = this.pads.get(pool.spec.id);
			if (pad === undefined || (hostPad !== undefined && pad !== hostPad)) continue;
			if (found) return;
			found = { pad, spec, version, needed, pool };
		}
		return found;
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
