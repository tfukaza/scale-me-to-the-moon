import type { Disk, Group, Instance } from '../../game/infrastructure/controller';
import type { Demand } from '../../game/infrastructure/plan';
import type { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { RecordWork } from '../../game/infrastructure/services';
import { piece, type Piece } from '../../game/resources/order';
import type { HostedPods } from './hosted-pods';
import type { Slip } from './fleet-model';
import type { Mark } from './types';

export interface DiskRow {
	key: string;
	/** Ordinal of the committed edit, independent of Pod allocation. */
	version: number;
	write: number;
	parts: readonly Piece[];
}

export interface DiskFrame {
	at: number;
	group: string;
	volume: boolean;
	disk?: number;
	zone?: string;
	host?: string;
	pad?: number;
	pod?: number;
	slot?: number;
	phase: Instance['phase'] | 'absent' | 'detached';
	restarts: number;
	rows: readonly DiskRow[];
}

export interface DiskVisit extends Readonly<RecordWork> {
	at: number;
	deadline: number;
	group?: string;
	key: string;
	action: 'write' | 'read';
	id?: number;
	pad?: number;
	host?: string;
	pod?: number;
	slot?: number;
	arrive?: number;
	start?: number;
	end?: number;
	write?: number;
	version?: number;
	priorRefusal?: DiskVisit;
	request: Mark;
	outcome: Mark;
}

export interface DiskPressure {
	at: number;
	total: number;
	arrived: number;
	/** All admitted calls waiting for a connection or a CPU lane. */
	queued: number;
	/** Subset of queued calls still waiting for a pooled connection. */
	waiting: number;
	active: number;
	refused: number;
	done: number;
	returned: number;
	unrouted: number;
	empty: number;
	timeout: number;
}

export class MountedDisks {
	readonly frames: DiskFrame[] = [];
	readonly visits: DiskVisit[] = [];

	at(now: number, group = this.frames[0]?.group) {
		return this.frames.findLast(frame => frame.group === group && frame.at <= now);
	}

	active(now: number, pad?: number, lane?: number) {
		return this.visits.find(v => (pad === undefined || v.pad === pad) && (lane === undefined || v.lane === lane) &&
			v.start !== undefined && v.end !== undefined && v.start <= now && now < v.end);
	}

	/** Follow the actual pending ticket, including a save queued behind
	 * other readers. A lookup can only reveal a missing row at its end. */
	note(now: number, pending: Mark) {
		if (!pending.request) return;
		const visit = this.visits.find(v => v.request.request === pending.request);
		if (!visit || visit.arrive === undefined || now < visit.arrive || now >= visit.outcome.at) return;
		const save = visit.action === 'write';
		const ticket = (save ? 'Save #' : 'Read #') + visit.key;
		if (visit.causeAt !== undefined && now >= visit.causeAt) {
			if (visit.cause === 'pool') return ticket + ' refused · connection wait over ' + visit.poolWaitMs + ' ms';
			if (visit.cause === 'empty') return ticket + ' · no matching row';
			return;
		}
		if (visit.start === undefined || visit.end === undefined) return;
		if (now < visit.start) return ticket + ' · queued';
		if (now < visit.end) return (save ? 'Writing #' : 'Finding #') + visit.key;
		if (visit.write !== undefined) return (save ? 'Saved #' : 'Found #') + visit.key;
	}

	/** Latest simultaneous dispatch for this writer. Admission, CPU release
	 * and client delivery are independent events, also on a backward seek. */
	pressure(now: number, pad?: number, group = this.frames[0]?.group): DiskPressure | undefined {
		const rows = this.visits;
		let i = rows.length - 1;
		while (i >= 0 && (rows[i].at > now || rows[i].group !== group)) i--;
		if (i < 0) return;
		const at = rows[i].at;
		const p: DiskPressure = { at, total: 0, arrived: 0, queued: 0, waiting: 0, active: 0,
			refused: 0, done: 0, returned: 0, unrouted: 0, empty: 0, timeout: 0 };
		for (; i >= 0 && rows[i].at === at; i--) {
			const v = rows[i];
			if (v.group !== group || (pad !== undefined && v.pad !== pad)) continue;
			p.total++;
			if (v.cause === 'unrouted') p.unrouted++;
			if (v.outcome.at <= now) {
				if (v.outcome.op === 'reply') p.returned++;
				else if (v.deadline <= now) p.timeout++;
			}
			if (v.arrive === undefined || v.arrive > now) continue;
			p.arrived++;
			if (v.start === undefined || v.end === undefined) {
				if (v.cause === 'pool' || v.cause === 'deadline') p.refused++;
			} else if (now < v.start) {
				p.queued++;
				if (v.borrowed !== undefined && now < v.borrowed) p.waiting++;
			} else if (now < v.end) p.active++;
			else {
				p.done++;
				if (v.cause === 'empty') p.empty++;
			}
		}
		return p;
	}
}

/** Only the compact replay escapes the run. A disk keeps its identity
 * independently of the process or Pod that currently holds the mount. */
export class DiskRecorder {
	readonly log = new MountedDisks();
	readonly issued: { row: NonNullable<Demand['records']>[number]; deadline: number; id?: number;
		pod?: number; group?: string; work?: Readonly<RecordWork> }[] = [];
	readonly committed = new Map<number, DiskRow>();
	private readonly storage = new Map<Disk, { id: number; rows: readonly DiskRow[] }>();
	private readonly latest = new Map<string, DiskFrame>();
	private readonly groups: Group[];

	constructor(
		run: InfrastructureRun,
		private readonly hosts: HostedPods,
		private readonly slip: Slip,
		private readonly bay: number,
		contents: readonly number[] = [],
	) {
		this.groups = run.controller.groups.filter(g => g.spec.image === 'postgresql');
		const versions = new Map<string, number>();
		run.onRecordDispatch = (row, deadline, id, pod, work) => {
			const group = pod === undefined
				? this.groups.find(g => g.spec.service === row.service && (!row.region || g.spec.region === row.region))
				: run.controller.pods.get(pod)?.group;
			this.issued.push({ row, deadline, id, pod, group: group?.spec.id, work });
		};
		run.onRecord = (id, write, at, pod, key) => {
			if (write !== id) {
				const row = this.committed.get(write);
				if (row) this.committed.set(id, row);
				return;
			}
			const { region, service } = pod.group.spec;
			const name = JSON.stringify([region, service, key]);
			const version = (versions.get(name) ?? 0) + 1;
			versions.set(name, version);
			const row = { key, write, version, parts: contents.map(part => piece(part, key)) };
			this.committed.set(id, row);
			const disk = this.mount(pod.disk!);
			disk.rows = [...disk.rows.filter(r => r.key !== key), row];
			this.sample(at, pod.group);
		};
	}

	private mount(disk: Disk) {
		let state = this.storage.get(disk);
		if (!state) this.storage.set(disk, state = { id: this.storage.size + 1, rows: [] });
		return state;
	}

	record(at: number) {
		for (const group of this.groups) this.sample(at, group);
	}

	private sample(at: number, group: Group) {
		const { id, volume } = group.spec;
		const pod = group.pods.values().next().value;
		const disk = group.disk ?? pod?.disk;
		const state = disk && this.mount(disk);
		const phase = pod?.phase ?? (disk ? 'detached' : 'absent');
		const old = this.latest.get(id);
		const restarts = pod?.restarts ?? 0;
		if (old && old.phase === phase && old.pod === pod?.id && old.restarts === restarts &&
			(!state || old.rows === state.rows)) return;
		const host = pod?.node.spec.id;
		const frame: DiskFrame = {
			at, group: id, volume, phase, restarts, disk: state?.id, zone: disk?.zone,
			host, pad: host === undefined ? undefined : this.hosts.pads.get(host),
			pod: pod?.id, slot: pod && this.hosts.slot(pod.id), rows: state?.rows ?? [],
		};
		this.latest.set(id, frame);
		this.log.frames.push(frame);
		if (volume && disk && state && this.bay >= 0 && (old?.pod !== frame.pod || old?.rows !== frame.rows)) {
			const mount = pod ? 'attached to Pod ' + pod.id : 'detached';
			this.slip.mark(at, this.bay, pod ? 'work' : 'wait', state.id,
				'Volume in ' + disk.zone + ' · ' + disk.size + (disk.size === 1 ? ' row · ' : ' rows · ') +
				mount).notice = 'summary';
		}
	}
}
