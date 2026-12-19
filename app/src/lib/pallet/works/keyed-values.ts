import { ClientAgent } from '../../game/resources/client';
import { PacketLine, stockRoute, type Demand, type Route } from '../../game/resources/packet-line';
import type { Mark } from '../../game/packet-mark';

export type ValueOrder<K extends string> = {
	readonly at: number;
	/** Omit for a single caller. This identity never becomes a storage key. */
	readonly clientId?: string;
	readonly fields: Readonly<Record<K, string>>;
} & ({ readonly save: number } | { readonly expect?: number | undefined });

/**
 * One scalar value per address. Intern field tuples for PacketLine's numeric
 * addresses. In particular [] is one shared address. Only writes carry a value.
 * Caller expectations stay out of the packet and storage path.
 */
export function measureValues<K extends string>(
	orders: readonly ValueOrder<K>[],
	keyFields: readonly K[],
	seed = 7143,
	route: Route = stockRoute,
	valueLabels?: readonly string[],
) {
	const addresses = new Map<string, number>();
	const labels: string[][] = [];
	const agents = new Map<string, ClientAgent>();
	function start(order: ValueOrder<K>, at: number, input: Mark) {
		const id = order.clientId ?? 'default';
		let agent = agents.get(id);
		if (!agent) {
			agent = new ClientAgent(id, {}, orders.length);
			agents.set(id, agent);
		}
		// The customer remembers the full request regardless of how little
		// of it the player stamps. A later confirmation cannot change this read.
		const subject = JSON.stringify(order.fields, Object.keys(order.fields).sort());
		const expected = 'save' in order ? order.save : 'expect' in order ? order.expect : agent.recall(subject);
		return { agent, subject, expected, visit: agent.begin(at), input };
	}
	const intents = new Map<Readonly<Demand>, ValueOrder<K>>();
	const visits = new Map<Readonly<Demand>, ReturnType<typeof start>>();
	const requests = orders.map((order, i): Demand => {
		const tuple = keyFields.map(field => order.fields[field]);
		const signature = JSON.stringify(tuple);
		let key = addresses.get(signature);
		if (key === undefined) {
			key = labels.length;
			addresses.set(signature, key);
			labels.push(tuple);
		}
		const { at } = order;
		const request = 'save' in order
			? { at, key, put: i + 1, parcel: { stamp: key, load: order.save } }
			: { at, key };
		intents.set(request, order);
		return request;
	});
	const line = new PacketLine({ requests, initial: [], valueLabels }, route, seed, {
		send(request, at, input) {
			visits.set(request, start(intents.get(request)!, at, input));
		},
		deliver({ demand, at, version, row, echoed }) {
			const { agent, subject, expected, visit } = visits.get(demand)!;
			const correct = !echoed && row?.contents === expected && (demand.put === undefined || version === demand.put);
			if (correct && demand.put !== undefined && row) agent.remember(subject, row.contents);
			visit.finish(at, correct);
		},
	}).finish();
	const arrivals = new Map(line.received.map(r => [r.demand, r]));
	const receipts = requests.map((request, i) => {
		const order = orders[i];
		const reply = arrivals.get(request);
		const value = reply?.row?.contents;
		const { visit, expected } = visits.get(request)!;
		if (!reply) visit.close(line.now);
		const { mood, issue } = visit.snapshot(line.now);
		// Trace a returned edition back to the write that actually supplied it.
		const source = reply?.row && orders[reply.row.version - 1].fields;
		return { order, address: labels[request.key], key: request.key, at: reply?.at, expected, value, source, mood, ok: issue === undefined };
	});
	const rows = line.storedRows(0).map(row => ({
		key: row.key, address: labels[row.key], value: row.contents,
	}));
	const firstMiss = receipts.findIndex(r => !r.ok);
	const latest = new Map<string, (typeof receipts)[number]>();
	for (const receipt of receipts) latest.set(receipt.order.clientId ?? 'default', receipt);
	const clients = Array.from(agents.values(), agent => ({
		id: agent.id, ...agent.record, last: latest.get(agent.id)!,
	}));
	return { rows, receipts, clients, firstMiss, complete: firstMiss < 0, line, requests, labels, arrivals, visits };
}
