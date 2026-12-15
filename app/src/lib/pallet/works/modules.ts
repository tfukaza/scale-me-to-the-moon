import { ModuleHost } from '../../game/resources/module-host';
import { inspectOrder, requestSlip, type Piece } from '../../game/resources/order';
import { pairBy } from '../../game/resources/package-store';
import { messageHopMs as hop } from '../../game/traffic';
import { deck, fit, socket, type Port } from './fitting';
import { Trial, type Goal } from './records-core';
import type { Mark, OrderCard, Receipt } from './types';
import { names } from './packages';

type Host = 2 | 3;
type Module = 'filter' | 'assemble' | 'empty';
type Route = 'a' | 'b' | 'both';
type Subject = 'Blueprint' | 'Package';
interface Wiring {
	Blueprint: Route;
	Package: Route;
	a1: Module;
	a2: Module;
	b1: Module;
	b2: Module;
}
interface Reference {
	part: number;
	key: Piece['key'];
}
type Visit = { at: number; expect: readonly Piece[] } & (
	{ subject: 'Blueprint'; stamp: Piece } | { subject: 'Package'; key: Piece['key'] }
);
export interface ModuleCard extends OrderCard {
	sockets: readonly Port<Wiring>[];
	masters: readonly Piece[];
	rows: readonly { id: Piece; refs: readonly Reference[] }[];
	visits: readonly Visit[];
	outages: readonly { pad: Host; start: number; end: number }[];
	service: number;
	limit: number;
	/** Dispatch time of a request to inspect after success. */
	reviewAt: number;
	goals: readonly Goal[];
}

const pin = socket<Wiring>();
const route = (subject: Subject) =>
	pin(
		1,
		subject,
		subject,
		'Route these reads to one host or alternate between live hosts. A host with the wrong module can still be live.',
		['A', 'a'],
		['B', 'b'],
		['Both', 'both'],
	);
const slot = (host: Host, index: 1 | 2) =>
	pin(
		host,
		host === 2 ? (index === 1 ? 'a1' : 'a2') : index === 1 ? 'b1' : 'b2',
		'CPU ' + index,
		'One installed module rents one CPU. Filter finds blueprints by stamp. Assembler joins a package to its parts. A second copy works in parallel.',
		['Empty', 'empty'],
		['Filter', 'filter'],
		['Assembler', 'assemble'],
	);
export const platforms = deck(
	['client', 'Crews'],
	['app', 'NGINX router'],
	['app', 'Node.js A'],
	['app', 'Node.js B'],
);
function mount(port: Port<Wiring>, input: 'blueprint' | 'package' | 'cpu'): Port<Wiring> {
	return {
		...port,
		module: { input, parts: port.options, sprites: input === 'cpu' ? [0, 1, 5] : [1, 2, 4] },
	};
}
export const sockets = [
	mount(route('Blueprint'), 'blueprint'),
	mount(route('Package'), 'package'),
	mount(slot(2, 1), 'cpu'),
	mount(slot(2, 2), 'cpu'),
	mount(slot(3, 1), 'cpu'),
	mount(slot(3, 2), 'cpu'),
];

const same = (a: Reference, b: Reference) => a.key === b.key && a.part === b.part;
const hostName = (pad: Host) => (pad === 2 ? 'A' : 'B');
function read(order: Visit) {
	if (order.subject === 'Blueprint') {
		return requestSlip(
			order.at,
			'Read',
			order.subject,
			'· match ' + names[order.stamp.part] + ' ' + order.stamp.key,
			[order.stamp],
		);
	}
	return requestSlip(order.at, 'Read', order.subject, String(order.key));
}

/** Identical read-only snapshots on each host. No network or database work
 * hides inside a socket. Only workers installed on the selected host run. */
function execute(card: ModuleCard, order: Visit) {
	if (order.subject === 'Blueprint') {
		const actual = card.rows
			.filter((row) => row.refs.some((ref) => same(ref, order.stamp)))
			.map((row) => row.id);
		const candidates = card.rows.map((row) => row.id);
		return {
			actual,
			input: {
				label: 'Local rows',
				text:
					names[order.stamp.part] +
					' stamps · ' +
					card.rows
						.map((row) => {
							const tags = row.refs.filter((ref) => ref.part === order.stamp.part).map((ref) => ref.key);
							return row.id.key + ' → ' + (tags.join('/') || 'none');
						})
						.join(' · '),
				order: inspectOrder(candidates, candidates).order,
			},
		};
	}
	const row = card.rows.find((row) => row.id.key === order.key);
	const refs = row?.refs ?? [];
	const actual = pairBy(
		refs,
		card.masters,
		(r) => r.key,
		(m) => m.key,
	)
		.filter(({ left, right }) => same(left, right))
		.map(({ right }) => right);
	const id = row ? [row.id] : [];
	return {
		actual,
		input: {
			label: 'Blueprint',
			text: row
				? 'Model ' + row.id.key + ' · ' + refs.map((ref) => names[ref.part] + ' ' + ref.key).join(' + ')
				: 'No matching model',
			order: inspectOrder(id, id).order,
			empty: 'Missing blueprint',
		},
	};
}

export function runModules(card: ModuleCard, pins: readonly number[], seed: number): Receipt {
	const t = new Trial(seed);
	const wiring = fit<Wiring>(
		{ Blueprint: 'a', Package: 'a', a1: 'empty', a2: 'empty', b1: 'empty', b2: 'empty' },
		card.sockets,
		pins,
	);
	const install = (pad: Host, ...slots: Module[]) =>
		new ModuleHost(
			slots.map((m) => (m === 'empty' ? undefined : m)),
			card.outages.filter((e) => e.pad === pad),
		);
	const hosts = { 2: install(2, wiring.a1, wiring.a2), 3: install(3, wiring.b1, wiring.b2) };
	const engines: Host[] = [2, 3];
	const turns = { Blueprint: 0, Package: 0 };
	const installed = hosts[2].size + hosts[3].size;
	t.count('lease', installed);
	for (const { pad, start, end } of card.outages) {
		t.mark(start, pad, 'off', 0, 'Maintenance · ' + hostName(pad) + ' offline', undefined, end);
		t.mark(end, pad, 'work', 0, hostName(pad) + ' back online');
	}
	let review: Mark | undefined;
	const failures = new Map<string, Mark>();
	for (const [i, order] of card.visits.entries()) {
		const request = read(order);
		const name = order.subject + ' ' + request.address;
		const needed = order.subject === 'Package' ? 'assemble' : 'filter';
		const role = needed === 'assemble' ? 'Assembler' : 'Filter';
		function trace(mark: Mark, stage: Mark['stage'], order = request.order) {
			mark.stage = stage;
			mark.order = order;
			mark.request = request;
		}
		t.at(order.at + hop, () => {
			const route = wiring[order.subject];
			const live = engines.filter(
				(pad) =>
					hosts[pad].size > 0 &&
					!hosts[pad].down(t.now) &&
					(route === 'both' || route === (pad === 2 ? 'a' : 'b')),
			);
			const pad = live.length ? live[turns[order.subject]++ % live.length] : undefined;
			const absent = engines.find((pad) => hosts[pad].down(t.now));
			const context = absent ? hostName(absent) + ' down · ' : '';
			const dispatch = t.mark(
				t.now,
				1,
				'work',
				i,
				name + ' · ' + context + (pad ? 'Send to ' + hostName(pad) : 'No live destination'),
				0,
			);
			if (pad !== undefined) dispatch.routeTo = pad;
			trace(dispatch, 'Incoming');
			const reply = (at: number, detail: string, output?: ReturnType<typeof execute>) => {
				const result = inspectOrder(order.expect, output?.actual ?? [], at - order.at, card.limit);
				// A successful search can legitimately return no rows. A missing
				// worker never performed that search and cannot earn the same credit.
				if (!output) result.slip = { ...result.slip, complete: false };
				const ok = result.slip.complete && !result.slip.late;
				const metric = absent ? 'outage' : 'normal';
				t.count(metric, Number(ok));
				const mark = t.mark(
					at,
					0,
					ok ? 'reply' : 'drop',
					i,
					context +
						detail +
						' · ' +
						(at - order.at) +
						' ms' +
						(result.slip.late ? ' · late' : '') +
						' · ' +
						name,
					1,
				);
				Object.assign(mark, result, { request, input: output?.input });
				if (!output) mark.stage = 'Blocked';
				if (!ok && !failures.has(metric)) failures.set(metric, mark);
				if (order.at === card.reviewAt && !review) review = mark;
			};
			if (!pad)
				return reply(
					t.now + hop,
					'No live host on ' + (route === 'both' ? 'either route' : route.toUpperCase()),
				);
			t.at(t.now + hop, () => {
				const arrival = t.now;
				// The gateway may have admitted work just before a host went down.
				const slot = hosts[pad].reserve(needed, arrival, card.service);
				if (slot === 'offline') return reply(arrival + 2 * hop, hostName(pad) + ' went offline in transit');
				if (slot === 'unsupported') {
					const detail = hostName(pad) + ' has no ' + role;
					trace(t.mark(arrival, pad, 'drop', i, detail, 1), 'Incoming');
					trace(t.mark(arrival + hop, 1, 'reply', i, detail, pad), 'Blocked', inspectOrder([], []).order);
					return reply(arrival + 2 * hop, detail);
				}
				const { cpu, start, finish, interrupted } = slot;
				const worker = hostName(pad) + ' · CPU ' + (cpu + 1) + ' · ' + role;
				if (start > arrival) {
					const wait = t.mark(arrival, pad, 'wait', i, worker + ' · Wait ' + (start - arrival) + ' ms', 1, start);
					wait.cpu = cpu;
					trace(wait, 'Queued');
				}
				if (start < finish) {
					const work = t.mark(start, pad, 'work', i, worker + ' · ' + name, start > arrival ? undefined : 1, finish);
					work.cpu = cpu;
					trace(work, 'Processing');
				}
				t.at(finish, () => {
					const result = interrupted ? undefined : execute(card, order);
					const detail = worker + (interrupted ? ' · interrupted' : ' · Wait ' + (start - arrival) + ' ms');
					const actual = result?.actual ?? [];
					trace(
						t.mark(t.now + hop, 1, 'reply', i, detail, pad),
						result ? 'Result' : 'Blocked',
						inspectOrder(actual, actual).order,
					);
					reply(t.now + 2 * hop, detail, result);
				});
			});
		});
	}
	const receipt = t.finish(card.goals, 1);
	for (const [i, [metric]] of card.goals.entries()) {
		if (metric === 'lease') receipt.checks[i].resource = 'cpu';
		const first = failures.get(metric);
		if (first) receipt.checks[i].focus = receipt.marks.indexOf(first);
	}
	receipt.fitted = [{}, {}, ...engines.map((pad) => ({ tier: hosts[pad].size, offline: !hosts[pad].size }))];
	if (review)
		receipt.review = { box: review, note: 'A · ' + hosts[2].size + ' CPU · B · ' + hosts[3].size + ' CPU' };
	return receipt;
}
