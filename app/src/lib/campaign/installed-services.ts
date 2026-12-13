import { HttpService } from '../factory/http-service';
import { webTiming } from '../game/pace';
import { initialRecord } from '../factory/app-modules';
import { Connections } from '../factory/connections';
import type { Board } from '../factory/topology';
import { Publication, type ReplicaCopy } from '../redundancy/replication';
import type { SimulationComponent } from './runtime';

export function redirectRush(board: Board, limits: Record<string, number>): SimulationComponent<string> {
	const service = new HttpService({ board, storage: 'remote', admission: limits });
	let timelyReads = 0,
		timelyRedirects = 0,
		redirects = 0,
		refused = 0,
		otherFailures = 0;
	service.onReply = (reply) => {
		if (reply.status === 429) {
			refused++;
			return;
		}
		if (reply.status !== 200) {
			otherFailures++;
			return;
		}
		const timely = reply.end! - reply.start <= 200;
		if (reply.path === '/redirect') {
			redirects++;
			if (timely) timelyRedirects++;
		} else if (timely) timelyReads++;
	};
	return {
		apply() {},
		step(ms) {
			for (let i = 0; i < 41; i++) service.request({ path: '/redirect', key: initialRecord, method: 'GET' }, ms);
			for (const offset of [70, 150])
				service.request({ path: '/article', key: initialRecord, method: 'GET' }, ms + offset);
			service.advanceTo(ms + 1000);
		},
		timing: webTiming,
		floor: () => service.floor(),
		metrics: () => ({
			'Redirects within 200 ms': timelyRedirects,
			'Article reads within 200 ms': timelyReads,
			'Redirects delivered': redirects,
			'Refusals at ingress': refused,
			'Other request failures': otherFailures + service.lost,
		}),
	};
}

export function commitDuringCut(board: Board, writer: string, synchronous: boolean): SimulationComponent<string> {
	const graph = new Connections(board);
	let cut = false,
		failed = false,
		now = 0,
		healthy = 0,
		latestAck = 0,
		isolatedAcks = 0,
		recovered = 0;
	const scheduled: { at: number; copy: ReplicaCopy }[] = [];
	const trace: string[][] = [];
	// The failed machine is fenced. Only a peer with a readable replicated version can recover the edit.
	const publication = new Publication(
		{
			board: { ...board, nodes: [graph.machine(writer)!, ...board.nodes.filter((n) => n.id !== writer)] },
			sites: {},
			probe: 0,
			misses: 1,
			successes: 1,
			promote: true,
			synchronous,
		},
		graph,
		(at, copy) => scheduled.push({ at, copy }),
		(id) => failed && id === writer,
		(a, b) => !cut && !!graph.from(a).find((n) => n.id === b),
	);
	return {
		step(ms) {
			now = ms;
			for (const event of scheduled) publication.applyCopy(event.copy, event.at);
			scheduled.length = 0;
			publication.tick(ms / 1000, false, () => false);
		},
		apply(action) {
			if (action === 'cut-replica') {
				cut = true;
				return;
			}
			if (action === 'recover-publication') {
				failed = true;
				publication.tick(now / 1000, true, (id) => !!graph.machine(id));
				recovered = publication.promoted ? (publication.read(publication.writer) ?? 0) : 0;
				trace.push(['Recovery', publication.writer, 'Version ' + recovered]);
				return;
			}
			const write = publication.write(writer, now);
			if (!write.error && (!write.confirmation || publication.confirm(write.confirmation, now))) {
				publication.acknowledge(write.version);
				latestAck = write.version;
				if (action === 'publish-healthy') healthy = write.version;
				else isolatedAcks++;
				trace.push([action, writer, 'Acknowledged version ' + write.version]);
			} else trace.push([action, writer, 'No acknowledgement']);
		},
		metrics: () => ({
			'Healthy edit recovered': Number(healthy > 0 && recovered >= healthy),
			'Acknowledged edits lost': Number(latestAck > recovered && failed),
			'Edits acknowledged during the cut': isolatedAcks,
		}),
		evidence: () => [{ title: 'Publication history', columns: ['Event', 'Server', 'Outcome'], rows: trace }],
	};
}
