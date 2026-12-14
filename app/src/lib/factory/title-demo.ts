import { BrokerQueue, QueueLine, type Delivery } from '../game/resources/broker';
import { Traffic, type PacketKind } from '../game/traffic';
import { fifo } from '../game/work-queue';
import { ClusterTrial, type AssignedPod } from './cluster';
import type { Board } from './topology';

// One pass through the first surge in the cluster drill, condensed to 16s.
// Record the controller's actual placement, boot and drain decisions once.
// The title only reads these frames, independent of campaign saves and scores.
export const titleIntro = 3000;
export const titleStep = 500;
const steps = 32;
export const titlePeriod = titleStep * steps;

function podFrames() {
	const trial = new ClusterTrial();
	trial.provision(1, 'cloud');
	trial.scale('render', 2);
	trial.autoscale(true);
	trial.setCloudAuto(true);
	trial.start();
	return Array.from({ length: steps }, (_, i) => {
		trial.advanceTo((10 + i) * 1000);
		// The render batch takes the remaining memory. The autoscaler
		// must lease another host when the web service needs more Pods.
		if (trial.time === 12) trial.scale('render', 3);
		if (trial.time === 37) {
			trial.autoscale(false);
			trial.scale('render', 2);
		}
		// Release the temporary node only after both workloads drain.
		if (trial.time === 39) trial.release(2);
		return trial.snapshot().hosts.map((host) => host.pods);
	});
}

// Record transitions once. At the seam, the three resident Pods survive
// unchanged. Their first build belongs to the opening, never to a loop.
function yardFrames(frames: AssignedPod[][][]) {
	const born = new Map<number, number>();
	const joined = new Map<number, number>();
	const pulses = new Map<number, { at: number; ack: boolean }>();
	return frames.map((hosts, i) => {
		const at = i * titleStep;
		const prior = frames[(i + steps - 1) % steps];
		return hosts.map((pods, host) => {
			if (!joined.has(host)) joined.set(host, i ? at : -800 + host * 100);
			const old = prior[host] ?? [];
			const current = pods.map((pod, slot) => {
				if (!born.has(pod.id)) born.set(pod.id, i ? at : -750 + host * 120 + slot * 90);
				return { pod, slot, birth: born.get(pod.id)!, death: Infinity };
			});
			for (const [slot, pod] of old.entries()) {
				if (!pods.some((other) => other.id === pod.id))
					current.push({ pod, slot, birth: born.get(pod.id)!, death: at });
			}
			const ack = pods.some((p) => p.phase === 'ready' && old.some((q) => q.id === p.id && q.phase === 'starting'));
			const signal = current.some((p) => p.birth === at || p.death === at);
			if (signal || ack) pulses.set(host, { at, ack });
			const pulse = pulses.get(host);
			return { current, joined: joined.get(host)!, ack: !!pulse?.ack, signalAt: pulse?.at ?? -Infinity };
		});
	});
}

function delivery(id: number): Delivery {
	return { id, key: id, kind: id % 4 ? 'routine' : 'urgent', attempts: 0, eligible: 0, state: 'waiting' };
}

// Stage the conveyor one event at a time. Each recorded view includes the
// previous positions so the rollers carry a crate all the way to its gate.
function queueFrames() {
	const broker = new BrokerQueue<Delivery>({ capacity: 8, policy: fifo, ack: 'commit', deliveries: 1 });
	let nextJob = 0;
	for (let id = -2; id < 0; id++) broker.admit(delivery(id));
	return Array.from({ length: steps }, (_, i) => {
		const at = i * titleStep;
		const line = new QueueLine();
		broker.readLine(at - 1000, line);
		// Two extra arrivals during the initial rush are balanced by two
		// extra withdrawals once the additional Pods are running.
		const dispatch = i === 20 || i === 24 || (i % 2 === 1 && i !== 3 && i !== 7);
		if (dispatch) {
			const job = broker.take(at)!;
			line.recordDispatch(job.id, at);
			broker.settle(job);
		} else {
			broker.admit(delivery(nextJob++));
			line.recordAdmission(at);
		}
		broker.readLine(at, line);
		return line;
	});
}

/** A display reel on the shared traffic format. Reuse the exact routes for
 * wiring, pulses and stays. Pre-roll one cycle so returning replies and the
 * first frames after a loop have the same traffic as the middle. */
export function titleDemo() {
	const pods = podFrames();
	const queues = queueFrames();
	const traffic = new Traffic(titlePeriod * 2);
	const links: Board['links'] = [];
	const cables = new Set<string>();
	let serial = 0;
	const hop = 340;
	const work = 420;
	function send(at: number, kind: PacketKind, path: string[], reply = true) {
		const packet = { id: ++serial, kind };
		for (let i = 1; i < path.length; i++) {
			const a = path[i - 1],
				b = path[i],
				key = a + '>' + b;
			if (!cables.has(key)) {
				cables.add(key);
				links.push([a, b]);
			}
			traffic.leg(packet, a, b, at, at + hop);
			at += hop;
			if (b !== 'queue') traffic.stay(packet, b, at, at, at + work);
			at += work;
		}
		if (reply)
			for (let i = path.length - 1; i > 0; i--) {
				traffic.leg(packet, path[i - 1], path[i], at, at + 300, true);
				at += 300;
			}
		traffic.end(packet.id, at, false);
	}
	let dispatch = 0;
	for (let i = -steps; i < steps; i++) {
		const index = (i + steps) % steps;
		const at = i * titleStep;
		const [local, cloud, extra] = pods[index];
		const api = 'api' + (index % 3);
		const ingress = ['modem', 'edge', 'firewall', 'proxy', api];
		// Load-balanced API reads hit Redis or a PostgreSQL replica. Writes
		// go through the same pool to the primary and replicate outwards.
		const replica = index % 4 < 2 ? 'replica1' : 'replica2';
		if (index % 2 === 0) {
			send(at, 'read', [...ingress, 'pool', replica]);
			send(at + 360, 'background', ['postgres', replica], false);
		} else {
			send(at, 'edit', [...ingress, 'pool', 'postgres']);
		}
		send(at + 240, 'read', [api, api === 'api2' ? 'cache2' : 'redis']);
		if (index % 4 === 0) send(at + 100, 'read', ['api1', 'search']);
		if (index % 4 === 2) send(at + 310, 'background', ['redis', 'indexer', 'search'], false);
		if (index % 3 === 0) send(at + 460, 'background', ['api2', 'telemetry', 'traceStore'], false);

		// Send before the next admission, including the one at the loop seam.
		if (queues[(index + 1) % steps].admissions) send(at + titleStep - hop, 'job', ['server', 'queue'], false);
		if (queues[index].departureCount) {
			// One dispatch per withdrawal. Every fourth batch goes to the
			// render Pods, the others rotate through the encoder array.
			const lane = dispatch++ % 4;
			if (lane === 3) send(at, 'job', ['queue', 'cloud']);
			else {
				send(at, 'job', ['queue', 'worker' + lane, 'encoder' + lane, 'store'], false);
				send(at + 540, 'background', ['store', 'stream', 'reports'], false);
				send(at + 840, 'background', ['store', 'mirror'], false);
				if (lane === 2) send(at + 1150, 'job', ['store', 'blender', 'mirror'], false);
			}
		}

		// Check readiness when the Service actually forwards the request,
		// one hop and one stay after the API has sent it.
		const start = at + 95;
		const routed = Math.floor((start + hop + work + titlePeriod) / titleStep) % steps;
		const burst = pods[routed][2]?.some((p) => p.workload === 'web' && p.phase === 'ready');
		if (index % 2 === 0 || (index >= 2 && index < 20) || burst) {
			send(start, 'read', [api, 'service', burst && index % 2 ? 'burst' : 'server']);
		}
		// Image pulls accompany placement. Ready hosts also check for updates.
		for (const [name, stack] of [
			['server', local],
			['cloud', cloud],
			['burst', extra],
		] as const) {
			if (!stack?.length) continue;
			if (
				stack.some((p) => p.phase === 'starting' && p.startProgress === 0) ||
				index % 8 === (name === 'server' ? 2 : 6)
			)
				send(at, 'background', [name, 'docker']);
		}
	}
	return { traffic, links, pods, queues, yard: yardFrames(pods) };
}
