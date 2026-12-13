import { HttpService } from '../factory/http-service';
import { webTiming } from '../game/pace';
import { initialRecord } from '../factory/app-modules';
import { Connections } from '../factory/connections';
import type { Board } from '../factory/topology';
import { Publication, type CopyShipment } from '../factory/publication';
import { Engine } from '../game/engine/engine';
import { byInterval, type PlayableModel } from '../game/model-run';

export function redirectRush(board: Board, limits: Record<string, number>): PlayableModel {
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
		// Each second opens with its own rush of redirects and two article reads.
		advanceTo: byInterval(1000, ms => {
			for (let i = 0; i < 41; i++) service.request({ path: '/redirect', key: initialRecord, method: 'GET' }, ms);
			for (const offset of [70, 150])
				service.request({ path: '/article', key: initialRecord, method: 'GET' }, ms + offset);
			service.advanceTo(ms + 1000);
		}),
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

export function commitDuringCut(board: Board, writer: string, synchronous: boolean): PlayableModel {
	const graph = new Connections(board);
	let cut = false,
		failed = false,
		now = 0,
		healthy = 0,
		latestAck = 0,
		isolatedAcks = 0,
		recovered = 0;
	const shipped: CopyShipment[] = [];
	const trace: string[][] = [];
	// The failed machine is fenced. Only a peer with a readable replicated version can recover the edit.
	const publication = new Publication(graph.machine(writer)!, graph.from(writer).filter((n) => n.kind === 'replica'),
		{ promote: true, synchronous }, {
			down: (id) => failed && id === writer,
			cable: (a, b) => !cut && !!graph.from(a).find((n) => n.id === b),
			sent: copy => { shipped.push(copy); },
		});
	// The publication is stepped once a second: each second of the engine's clock opens with one step.
	const engine = new Engine<never>({
		open(second) {
			now = second * 1000;
			// What the writer sent in the last step has reached the copies by now, unless the cable was cut meanwhile.
			for (const copy of shipped) publication.arrive(copy, copy.due);
			shipped.length = 0;
			publication.tick(now, false, () => false);
			return undefined;
		},
		close() {},
		handle() {},
	}, 7143);
	return {
		advanceTo(ms) { engine.advanceTo(ms); },
		apply(action) {
			if (action === 'cut-replica') {
				cut = true;
				return;
			}
			if (action === 'recover-publication') {
				failed = true;
				publication.tick(now, true, (id) => !!graph.machine(id));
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
