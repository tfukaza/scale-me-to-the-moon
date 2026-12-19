import { seniorClusters, type Cluster } from './advanced-fleet-cluster';
import { runCluster } from './advanced-fleet-run';
import { wired } from './fitting';
import { scenarioBoard } from './scenario';

// Two entrance programs can call the same service independently. A WAN
// circuit is a third connection, with its own propagation time and rent.
const [entry, rush, signed] = seniorClusters.filter(c => c.id === 'second-region');
const [ttl, routing, west, east, copies, api, link] = entry.sockets;
const caller = (index: number, pad: number, jack: number) => wired(jack, {
	...api, pad,
	title: 'Call from ' + entry.pads[pad].name,
	help: 'Connect this entrance to fetch the edition stamp before sending a blueprint.',
	parts: api.parts.map(({ workloads }) => ({
		workloads: workloads!.map((instruction, i) => i === index ? instruction : {}),
	})),
});
const dial = (s: Cluster['sockets'][number], title: string) => ({ ...s, title, dial: true, dialLabel: true });
const replicas = (s: Cluster['sockets'][number]) => ({ ...dial(s, 'Pods'), podDial: true });
// Keep the installed cable and all saved dial positions. The wider lane
// uses the same endpoints and propagation delay as the first circuit.
const direct = link.parts[1].links![0];
const circuits = [...link.parts, { links: [{ ...direct, perSecond: 400, price: 0.0025 }] }];
const privateLink = wired(5, {
	...link, dial: true,
	title: 'Private link',
	help: 'Delay and capacity apply each way. Pay 1 credit plus 2 per 1,000 crossings at 200/s or 2.5 at 400/s. Calls and replies both count.',
	options: circuits.map(({ links }) => {
		const side = links?.[0];
		return side ? side.latencyMs + ' ms ' + side.perSecond + '/s' : 'Unplug';
	}),
	parts: circuits,
});
const sockets = [
	dial(ttl, 'TTL'), routing, replicas(west), replicas(east), replicas(copies),
	caller(0, 1, 4), caller(1, 2, 5), privateLink,
];
function connect(card: Cluster) {
	const [lifetime, policy, left, right, replicas, call, wan] = card.start;
	return scenarioBoard<Cluster>(runCluster, {
		...card, id: 'relay-cables', sockets,
		aisles: [[0, 3], [1, 2], [4, 5]],
		// Crossings are evidence of traffic. Only delivery and rent are promises.
		targets: card.targets.filter(([metric]) => metric !== 'crossings'),
		start: [lifetime, policy, left, right, replicas, call, call, wan],
	});
}
const revision: Cluster = {
	...signed,
	goal: 4,
	start: [0, 0, 1, 1, 2, 1, 1],
	demand: { ...signed.demand, requests: signed.demand.requests!.map(r => ({ ...r, rate: 200 })) },
	targets: signed.targets.map(t => t[0] === 'cost' ? ['cost', 'Lease', 11, true, 'cr'] as const : t),
	lesson: 'During the West outage, East takes every public read. Even with both entrances healthy, every edition comes from East. Compare the two queues before adding equal capacity to both sites.',
};
const wave = (at: number, until: number, rate: number) => ({ ...signed.demand.requests![0], at, until, rate });
const broadcast: Cluster = {
	...signed,
	goal: 5,
	start: [0, 0, 1, 2, 3, 1, 1],
	demand: {
		duration: 30,
		requests: [wave(2, 8, 150), wave(8, 18, 230), wave(18, 29, 150)],
		faults: [
			{ at: 9, until: 15, kind: 'fiber', target: 'East' },
			{ at: 20, until: 26, kind: 'region', target: 'West' },
		],
	},
	targets: [['service', 'On time', 99, false, '%'], ['cost', 'Lease', 20, true, 'cr']],
	lesson: 'When East loses public fiber, West must fetch every stamp across the private link. The delay starts before a message can leave a busy lane. Compare the two 40 ms circuits, then check what East needs when West goes dark.',
};
export const relays = [entry, rush, signed, revision, broadcast].map(connect);
