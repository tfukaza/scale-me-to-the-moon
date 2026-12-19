import { workload } from '../../game/infrastructure/plan';
import { register, type Shift } from './catalog';
import { clusterRun, type ClusterCard } from './fleet-cluster';
import { juniorFleet } from './junior-fleet';

// Use the same worker sockets as the four existing shifts. The second
// installation has a fixed two-slot Pod template and scales with reads.
const base = juniorFleet.cards.find((c): c is ClusterCard =>
	c.kind === 'cluster' && c.id === 'shared-machine');
if (!base || base.shipment?.kind !== 'assembly') throw new Error('Missing assembly installation');
const worker = base.plan.workloads[0];
const reader = { ...workload('library', worker.region, 'nodejs'), units: 2, autoscale: true, max: 3 };
const kit = base.shipment;
const [size, copies] = base.sockets;
const wave = (at: number, until: number, rate: number) =>
	({ at, until, rate, service: reader.service, deadline: 200 });

export const sharedHost: ClusterCard = {
	...base,
	id: 'shared-h1', goal: 1, title: 'The shared rack',
	brief: 'Two kits arrive at 1 s. Share H1 with up to three two-slot readers as crews ask for 160, then 300, then 450 blueprints/s.',
	promise: 'First by 8.1 s · both by 12 s · 99% of reads in 200 ms',
	lesson: 'A faster Assembler keeps its slots even after shipping. A waiting reader needs its whole reservation before it can serve anyone. Compare the two kit times and the replies during peak demand.',
	start: [3, 0],
	pads: [...base.pads, { kind: 'app', name: 'Node.js', equipment: 'nodejs' as const }, { kind: 'client', name: 'Crews' }],
	links: [[0, 2], [1, 2], [2, 3], [2, 4]],
	sockets: [
		{ ...size, podGauge: { ...size.podGauge!, unitLabel: base.pads[copies.pad].name },
			title: 'Assembler slots', help: 'Each Assembler Pod reserves this many slots on H1, even between jobs. Node.js always needs two per Pod.' },
		copies,
	],
	primary: worker.id,
	reader: { workload: reader.id, pad: 3, client: 4, blueprint: { model: 'Sky', parts: [0, 1, 2], revision: 1 } },
	plan: { ...base.plan, workloads: [worker, reader] },
	shipment: { ...kit, due: 12000 },
	demand: {
		duration: 12,
		jobs: [{ at: 1, count: 2, workMs: kit.contents.length * kit.msPerPart, service: worker.service }],
		requests: [wave(2, 4, 160), wave(4, 6, 300), wave(6, 11, 450)],
	},
	targets: [
		['first', 'First kit', 8100, true, 'ms'],
		['completed', 'Kits by 12 s', 2],
		['service', 'Sky reads in 200 ms', 99, false, '%'],
	],
};

export const sharedHostLab: Shift[] = register({ cards: [sharedHost], run: clusterRun }).map(board => ({
	...board, rank: 'Lab', chapter: 'Shared H1', key: sharedHost.id + '/1', total: 1,
}));
