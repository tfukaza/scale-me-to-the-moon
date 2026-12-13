import { HttpService, matchingReply, type HttpDesign, type HttpReceipt } from '../factory/http-service';
import { webTiming } from '../game/pace';
import type { SimulationComponent } from './runtime';

export function storageProbe(design: HttpDesign, key: string, deadline?: number): SimulationComponent<string> {
	const service = new HttpService(design);
	const author = { label: 'Author · publish', key, receipt: undefined as HttpReceipt | undefined };
	const read = { ...author, label: 'Author · read back' };
	const visitor = { ...author, key: 'opening-post', label: 'Reader · opening post' };
	const probes = deadline === undefined ? [author, read] : [author, read, visitor];
	const request = (key: string, write = false) =>
		service.request({ path: '/posts', key, method: write ? 'POST' : 'GET' });
	service.onReply = reply => {
		if (reply === author.receipt && reply.status === 200) read.receipt = request(key);
	};
	const ok = matchingReply;
	const timely = () => ok(visitor.receipt) && visitor.receipt!.end! - visitor.receipt!.start <= deadline!;
	function status(reply?: HttpReceipt) {
		if (!reply) return 'Waiting for acknowledgement';
		if (reply.end === undefined || !reply.status) return 'No reply';
		return 'HTTP ' + reply.status + (deadline === undefined ? '' : ' · ' + Math.round(reply.end - reply.start) + ' ms');
	}
	return {
		timing: webTiming,
		floor: () => service.floor(),
		roles: ['Author', 'Reader'],
		practice(role, count) {
			const batch = Array.from({ length: count }, (_, n) => request(role === 'Author' ? key + n : visitor.key, role === 'Author'));
			service.advanceTo(service.time + 2000);
			return batch.map(reply => role + ' · ' + status(reply));
		},
		step() {
			if (!author.receipt) {
				author.receipt = request(key, true);
				if (deadline !== undefined) visitor.receipt = request(visitor.key);
			}
			service.advanceTo(service.time + 1000);
		},
		apply() {},
		metrics: () => ({
			'Write acknowledgements delivered': Number(ok(author.receipt)),
			'Matching records read back': Number(ok(read.receipt)),
			'Separate database servers': service.board.nodes.filter(node => node.kind === 'primary').length,
			...(deadline === undefined ? {} : { 'Reader served within deadline': Number(timely()),
				'Delivered round trips': probes.filter(probe => ok(probe.receipt)).length,
				...(ok(visitor.receipt) && { 'Reader round trip (ms)': visitor.receipt!.end! - visitor.receipt!.start }),
				...(ok(read.receipt) && { 'Publish and readback (ms)': read.receipt!.end! - author.receipt!.start }),
				'Database operations': service.board.nodes.reduce((operations, node) =>
					operations + (node.kind === 'primary' ? service.processed.get(node.id) ?? 0 : 0), 0) }),
		}),
		visuals: () => deadline === undefined ? [] : probes.map(probe => ({ label: probe.label, tiles: probe.receipt?.hops,
			detail: probe.key + ' · ' + status(probe.receipt), status: probe.receipt?.end === undefined ? 'waiting'
				: ok(probe.receipt) && (probe !== visitor || timely()) ? 'good' : 'missed' })),
		evidence: () => [{ title: 'Visitor round trip',
			columns: ['Request', 'Record', 'Client result', 'Path reached'],
			rows: probes.map(probe => [probe.label, probe.key, status(probe.receipt),
				probe.receipt?.hops.join(' → ') ?? 'Client']) }],
	};
}
