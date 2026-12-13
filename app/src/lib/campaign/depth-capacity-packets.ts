import type { Model } from './experiment';
import type { Board, Machine } from '../factory/topology';
import { LinkTransmitter, ThreadPool } from '../game/request-stages';
import { Traffic } from '../game/traffic';
import type { SlotRow } from '../factory/traffic-playback';

/** Each exposure is 8 MB; the uplink's bandwidth dial is in MB/s. */
export const exposureMegabytes = 8;
/** Calibrating one exposure keeps one thread busy for a second. */
export const calibrationMs = 1000;
/** Paced clients send four exposures every 250 ms; a sharp burst sends all sixteen at once. */
const pacedGroup = 4, pacedEveryMs = 250, batchSize = 16;
/** The playback pace: slow enough to watch one exposure cross the link. */
const packetTiming = { pace: 1 / 4, speeds: [1, 4, 16] } as const;

interface Receipt {
	id: number;
	arrival: number;
	transmitted?: number;
	started?: number;
	completed?: number;
	result: string;
}

/**
 * Sixteen exposures travel from the observatory's uplink to a calibration service. The uplink sends one exposure at
 * a time behind its send buffer (`LinkTransmitter`); Node.js admits up to `depth` requests and calibrates them on its
 * worker threads in arrival order (`ThreadPool`). Every exposure is recorded in the shared `Traffic` so the floor
 * shows it waiting in the buffer, crossing the link, queueing and running.
 */
export const burst: Model = (s, board) => {
	const bandwidth = Number(s.bandwidth ?? 128), buffer = Number(s.buffer ?? 16);
	const depth = Number(s.depth ?? 16), threads = Number(s.threads ?? 16);
	const fiberId = s.fiberId ?? 'fiber', appId = s.appId ?? 'app';
	const paced = s.arrivals === 'Paced';
	const deadline = Number(s.deadline ?? 2000);
	const costs = [
		['Uplink speed', bandwidth + ' MB/s', bandwidth / 32],
		['Send buffer', buffer + ' slots', buffer / 4],
		['Queue slots', depth + ' slots', depth / 4],
		['Worker threads', threads + ' threads', threads / 2],
	] as const;
	const lease = costs.reduce((sum, [, , credits]) => sum + credits, 0);
	const link = new LinkTransmitter(bandwidth, buffer);
	const server = new ThreadPool(threads, depth);
	const traffic = new Traffic();
	const receipts: Receipt[] = [];
	let time = 0, nextGroup = 0;

	function arrive(at: number, count: number) {
		for (let i = 0; i < count; i++) {
			const receipt: Receipt = { id: receipts.length + 1, arrival: at, result: 'Refused at send buffer' };
			receipts.push(receipt);
			const packet = { id: receipt.id, kind: 'read' as const, key: receipt.id };
			const sent = link.offer(at, exposureMegabytes);
			if (!sent) {
				traffic.stay(packet, fiberId, at, at, at, { rejected: true });
				continue;
			}
			// The exposure holds its buffer slot until its last byte is on the wire.
			traffic.stay(packet, fiberId, at, sent.start, sent.end);
			traffic.count(fiberId + '>' + appId);
			traffic.leg(packet, fiberId, appId, sent.start, sent.end);
			receipt.transmitted = sent.end;
			const run = server.admit(sent.end, calibrationMs);
			if (!run) {
				receipt.result = 'Refused at server';
				traffic.stay(packet, appId, sent.end, sent.end, sent.end, { rejected: true });
				continue;
			}
			receipt.started = run.start;
			receipt.completed = run.end;
			receipt.result = run.end <= deadline ? 'On time' : 'Finished after deadline';
			traffic.stay(packet, appId, sent.end, run.start, run.end);
			traffic.countReply(fiberId + '>' + appId);
			traffic.leg(packet, fiberId, appId, run.end, run.end + 4, true);
		}
	}
	const due = (at: number) => paced ? nextGroup < batchSize / pacedGroup && nextGroup * pacedEveryMs <= at : nextGroup === 0 && at >= 0;
	function step(at: number) {
		time = at + 50;
		// Arrivals are decided up front; the record holds future entries that the floor reveals as it plays.
		while (due(at)) arrive(nextGroup++ * pacedEveryMs, paced ? pacedGroup : batchSize);
		traffic.roll();
		traffic.advance(time);
	}
	const done = (r: Receipt) => r.completed !== undefined && r.completed <= time;
	const metrics = () => {
		const finished = receipts.filter(done);
		const timely = finished.filter(r => r.completed! <= deadline).length;
		const shown = receipts.filter(r => r.arrival < time);
		const sendRejected = shown.filter(r => r.transmitted === undefined).length;
		const appRejected = shown.filter(r => r.result === 'Refused at server').length;
		const drain = finished.reduce((last, r) => Math.max(last, r.completed!), 0);
		return { finished, timely, sendRejected, appRejected, drain, offered: shown.length,
			transmitted: shown.filter(r => r.transmitted !== undefined && r.transmitted <= time).length };
	};
	const peak = (count: (at: number) => number, times: number[]) => times.reduce((most, at) => Math.max(most, count(at)), 0);
	const slots = new Map<string, readonly SlotRow[]>([
		// The uplink sends one exposure at a time; Node.js runs one per worker thread.
		[fiberId, [{ label: 'Send buffer', capacity: buffer, serviceSlots: 1 }]],
		[appId, [{ label: 'Queue slots', capacity: depth, serviceSlots: threads }]],
	]);
	const nodes: Machine[] = board?.nodes ?? [];

	return { roles: ['Observatory camera'], timing: packetTiming,
		practice: (_, count) => {
			// A quick try on a fresh copy of the same installation: `count` exposures at once.
			const trialLink = new LinkTransmitter(bandwidth, buffer), trialServer = new ThreadPool(threads, depth);
			let calibrated = 0, refused = 0;
			for (let i = 0; i < count; i++) {
				const sent = trialLink.offer(0, exposureMegabytes);
				const run = sent && trialServer.admit(sent.end, calibrationMs);
				if (!run) refused++;
				else if (run.end <= deadline) calibrated++;
			}
			return [calibrated + '/' + count + ' exposures calibrated within ' + deadline / 1000 + ' s · ' + refused + ' refused'];
		},
		step, apply() {},
		metrics: () => {
			const m = metrics();
			const arrivals = receipts.map(r => r.arrival), reached = receipts.flatMap(r => r.transmitted === undefined ? [] : [r.transmitted]);
			return {
				'Packets admitted': m.offered - m.sendRejected, 'Requests completed': m.timely, 'Packets transmitted': m.transmitted,
				'Rejected at adapter': m.sendRejected, 'Rejected at server': m.appRejected, 'Finished after deadline': m.finished.length - m.timely,
				// Measured just after each arrival, so the exposure that arrived is counted.
				'Peak adapter backlog': peak(at => link.occupancy(at), arrivals),
				'Peak server backlog': peak(at => server.inSystem(at), reached),
				'Last completion (s)': m.drain / 1000, 'Lease credits': lease,
				'Deadline headroom (ms)': m.finished.length === batchSize ? Math.round(deadline - m.drain) : 0,
			};
		},
		evidence: () => {
			const miss = receipts.find(receipt => receipt.result !== 'On time');
			const over = Number(s.creditLimit ?? Infinity) < lease;
			const trace = { title: 'Packet path', columns: ['Request', 'Offered', 'Reached server', 'Reply', 'Outcome'],
				rows: receipts.map(r => ['Request ' + r.id, r.arrival + ' ms', r.transmitted === undefined ? '—' : Math.round(r.transmitted) + ' ms',
					r.completed === undefined ? '—' : Math.round(r.completed) + ' ms', r.result]),
				issue: miss && 'Request ' + miss.id + ' · ' + miss.result };
			const invoice = { title: 'Resource lease', columns: ['Resource', 'Installed', 'Credits'],
				rows: [...costs.map(([name, units, credits]) => [name, units, String(credits)]), ['Total', 'Active installation', String(lease)]],
				issue: over ? 'All leased resources cost ' + lease + ' credits against the ' + s.creditLimit + '-credit budget.' : undefined };
			return over && !miss ? [invoice, trace] : [trace, invoice];
		},
		visuals: () => {
			const m = metrics();
			return [
				{ label: 'Send buffer', detail: link.occupancy(time) + '/' + buffer + ' waiting · ' + m.sendRejected + ' refused',
					status: m.sendRejected ? 'missed' : 'waiting' },
				{ label: 'Uplink', detail: m.transmitted + '/' + m.offered + ' sent at ' + bandwidth + ' MB/s', transfers: m.transmitted },
				{ label: 'Node.js', detail: server.inSystem(time) + '/' + depth + ' admitted · ' + threads + ' worker threads · ' + m.appRejected + ' refused',
					status: m.appRejected ? 'missed' : 'waiting' },
				{ label: 'Operator', detail: m.timely + '/' + batchSize + ' calibrated within ' + deadline / 1000 + ' s · ' + (m.finished.length - m.timely) + ' late' },
			];
		},
		floor: () => ({
			board: board ?? { nodes, links: [], authorPrimary: false, replicaShare: 0 },
			flow: traffic.flow, replyFlow: traffic.replyFlow, traffic,
			queue: (node: Machine) => node.id === fiberId ? link.occupancy(time) : node.id === appId ? server.inSystem(time) : 0,
			condition: () => '',
			slots: (id: string) => slots.get(id),
		}),
	};
};
