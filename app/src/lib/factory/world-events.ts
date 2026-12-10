import { repairSeconds } from './components/backbone-paths';
import { shardRecoverySeconds } from './components/shard-routing';
import { storageRecoverySeconds } from './components/storage-recovery';
import type { Incident } from './incidents';
import type { Board } from './topology';
import { publicFaultTargets } from './fault-targets';

// Insertion order and weights preserve seeded worlds' random draws.
const faultCatalog = {
	'report-link-down': {
		name: 'Reporting link down',
		target: 'privateLink',
		weight: 1,
		drill: 'private',
		action: 'Cut a reporting link',
	},
	'port-down': {
		name: 'Router port down',
		target: 'routerLink',
		weight: 2,
		drill: 'public',
		action: 'Trip a router port',
	},
	'app-outage': { name: 'App server crashed', target: 'app', weight: 1 },
	'disk-pressure': { name: 'Database under pressure', target: 'primary', weight: 1 },
	'backbone-isolation': {
		name: 'Backbone isolation',
		target: 'backbone',
		weight: 1,
		advanced: true,
		duration: repairSeconds[0],
		drill: 'backbone',
		action: 'Isolate the backbone',
	},
	'shard-scaleout': {
		name: 'Shard fleet scaling out',
		target: 'counter',
		weight: 1,
		advanced: true,
		duration: shardRecoverySeconds,
		drill: 'shards',
		action: 'Scale the shard fleet',
	},
	'storage-restart': {
		name: 'Object storage restarting',
		target: 'primary',
		weight: 1,
		advanced: true,
		duration: storageRecoverySeconds,
		drill: 'storage',
		action: 'Restart object storage',
	},
	'sink-outage': { name: 'Reporting store disconnected', target: 'sink', weight: 1 },
	'device-down': { name:'Device offline', target:'device', weight:1, advanced:true },
	'cable-down': { name:'Cable offline', target:'cable', weight:1, advanced:true },
} as const;
type Kind = keyof typeof faultCatalog;
const kinds = Object.keys(faultCatalog) as Kind[];
type Definition = (typeof faultCatalog)[Kind];
export type WorldDrill = Extract<Definition, { drill: string }>['drill'];
export type WorldIncident = Omit<Incident, 'kind'> & {
	kind: Kind;
	manual?: boolean;
	link?: [string, string];
	wireId?: string;
};
export const faultNames = Object.fromEntries(kinds.map(k => [k, faultCatalog[k].name])) as Record<Kind,string>;
type Target = Pick<WorldIncident, 'target' | 'label' | 'link' | 'wireId'>;
function faultTargets(board: Board, assigned?: ReadonlySet<string>) {
	const nodes = new Map(board.nodes.map((n) => [n.id, n]));
	const { apps, writers, counters, webLinks } = publicFaultTargets(board);
	const servingIds = new Set([...webLinks].flatMap(key=>key.split('>')));
	const targets: Record<Definition['target'], Target[]> = {
		app: [],
		primary: [],
		counter: [],
		routerLink: [],
		privateLink: [],
		backbone: apps.size ? [{ target: 'backbone', label: 'Main transit and authoritative DNS route' }] : [],
		sink: [], device: [], cable: [],
	};
	for (const n of board.nodes) {
		const target = { target: n.id, label: n.label };
		if (writers.has(n) || (servingIds.has(n.id) && ['client','router','balance'].includes(n.kind))) targets.device.push(target);
		if (n.kind === 'app') {
			if (apps.has(n) || assigned?.has(n.id)) targets.app.push(target);
		} else if (writers.has(n)) targets.primary.push(target);
		else if (counters.has(n)) targets.counter.push(target);
	}
	for (const [a, b, wireId] of board.links) {
		const from = nodes.get(a),
			to = nodes.get(b);
		if (!from || !to) continue;
		const wire: Target = {
			link: [a, b],
			wireId,
			target: a + '>' + b,
			label: from.label + ' → ' + to.label,
		};
		if (webLinks.has(wire.target) || (apps.has(from) && writers.has(to))) targets.cable.push(wire);
		if ((from.kind === 'router' || to.kind === 'router') && webLinks.has(wire.target))
			targets.routerLink.push(wire);
		if (counters.has(from) && to.kind === 'report') {
			targets.privateLink.push(wire);
			if (to.role !== 'mirror' && !targets.sink.length)
				targets.sink.push({ target: 'sink', label: to.label });
		}
	}
	return targets;
}
export function worldDrills(board: Board) {
	const targets = faultTargets(board);
	return kinds.flatMap((kind) => {
		const def = faultCatalog[kind];
		return 'drill' in def
			? [{ key: def.drill, label: def.action, available: targets[def.target].length > 0 }]
			: [];
	});
}
export interface FaultClock {
	rng: number;
	nextAt: number;
}
function sample(clock: FaultClock) {
	clock.rng = (Math.imul(1664525, clock.rng) + 1013904223) >>> 0;
	return clock.rng / 4294967296;
}
export function scheduleFault(clock: FaultClock, now: number, users: number, board: Board) {
	const exposure = Math.max(
		1,
		1 + 0.32 * Math.log2(Math.max(1, users / 250)) + 0.03 * Math.max(0, board.nodes.length - 6),
	);
	clock.nextAt = now + Math.max(8, Math.round((32 + sample(clock) * 68) / exposure));
}
export function drawFault(
	clock: FaultClock,
	board: Board,
	now: number,
	drill: WorldDrill | false = false,
	advanced = false,
	assigned?: ReadonlySet<string>,
	equipmentFailures = false,
): WorldIncident | null {
	const targets = faultTargets(board, assigned);
	const eligible = kinds.filter((k) => {
		const def = faultCatalog[k];
		if (k === 'device-down' || k === 'cable-down') return !drill && equipmentFailures && targets[def.target].length>0;
		return (
			targets[def.target].length &&
			(drill ? 'drill' in def && def.drill === drill : advanced || !('advanced' in def))
		);
	});
	if (!eligible.length) return null;
	const weighted = eligible.flatMap((k) => Array<Kind>(faultCatalog[k].weight).fill(k));
	const kind = drill ? eligible[0] : weighted[Math.floor(sample(clock) * weighted.length)];
	const def = faultCatalog[kind];
	const duration = 'duration' in def ? def.duration : 7 + Math.floor(sample(clock) * 12);
	const seed = clock.rng;
	const pool = targets[def.target];
	// Installed links and machines are sampled. Fleet-level faults use the designated service.
	const choose =
		def.target === 'device' || def.target === 'cable' ||
		def.target === 'primary' ||
		def.target === 'app' ||
		def.target === 'routerLink' ||
		def.target === 'privateLink';
	const selected = pool[choose ? Math.floor(sample(clock) * pool.length) : 0];
	return { kind, seed, start: now, end: now + duration, ...selected };
}
