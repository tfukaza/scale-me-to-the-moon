import { installedLanes, processingRoof, type ServiceLane } from './service-lanes';
import { ModuleHost } from '../../game/resources/module-host';
import { inspectOrder, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import { pairBy } from '../../game/resources/package-store';
import { messageHopMs as hop } from '../../game/traffic';
import { deck, fit, socket, type Port } from './fitting';
import { Trial, type Goal } from './records-core';
import type { Application, Mark, OrderCard, Receipt, Socket } from './types';
import { names } from './packages';
import { restoreAccess } from './access-layout';

type Host = 2 | 3;
type Module = 'filter' | 'assemble' | 'empty';
type Route = 'a' | 'b' | 'both' | 'empty' | 'unwired';
type Subject = 'Blueprint' | 'Package';
const bays = { 2: ['a1', 'a2'], 3: ['b1', 'b2'] } as const;
type Bay = (typeof bays)[Host][number];
type Output = 'reply' | 'open' | number;
type Wiring = Record<Subject, Route> &
	Record<Bay, Module> &
	Record<'aFloors' | 'bFloors', 1 | 2> &
	Partial<Record<`${Bay}Out`, Output>>;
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
		'Wire the load balancer to one or both Node.js platforms. It alternates between live platforms, even if one lacks the right module.',
		['Node.js', 'a'],
		['Node.js 2', 'b'],
		['Both', 'both'],
		['Empty', 'empty'],
		['Disconnected', 'unwired'],
	);
const slot = (host: Host, index: number) =>
	pin(
		host,
		bays[host][index],
		'CPU ' + (index + 1),
		'One installed module rents one CPU. Filter finds blueprints by stamp. Assembler joins a package to its parts. A second copy works in parallel.',
		['Empty', 'empty'],
		['Filter', 'filter'],
		['Assembler', 'assemble'],
	);
export const platforms = deck(
	['client', 'Crews'],
	['app', 'Load balancer', 'nginx'],
	['app', 'Node.js', 'nodejs'],
	['app', 'Node.js 2', 'nodejs'],
);
const engines = [2, 3] as const;
const inputs = [route('Blueprint'), route('Package')].map(port => ({ ...port, destinations: engines }));
const workers = engines.flatMap((pad) => bays[pad].map((_, index) => slot(pad, index)));
const outputs = engines.flatMap((pad) =>
	bays[pad].map((bay, cpu): Port<Wiring> => {
		const peer = 1 - cpu;
		return {
			...pin(
				pad,
				`${bay}Out`,
				'CPU ' + (cpu + 1) + ' out',
				'Send the result to the crew or feed matching blueprints into an Assembler on this platform.',
				['Reply', 'reply'],
				['CPU ' + (peer + 1), peer],
				['Disconnected', 'open'],
			),
			legacyPin: 0,
		};
	}),
);
const scales = engines.map((pad): Port<Wiring> => ({
	...pin(
		pad,
		pad === 2 ? 'aFloors' : 'bFloors',
		'Floors',
		'Each floor rents a CPU per fitted module. Both floors stop during host maintenance.',
		['1 floor', 1],
		['2 floors', 2],
	),
	floorScale: true,
	legacyPin: 0,
}));
export const sockets = [...inputs, ...workers, ...outputs, ...scales];

/** Older builds had fixed hardware that is now removable. Restore only the
 * entire declared suffix. A partially missing wiring plan stays invalid. */
export function modulePins(sockets: readonly Socket[], pins: readonly number[]): readonly number[] {
	if (pins.length === sockets.length) return pins;
	if (pins.length + 2 === sockets.length && sockets.some((s) => s.accessPolicy))
		return restoreAccess(sockets, pins);
	// A save must end at a release boundary, never midway through a
	// wiring plan or between the two floor controls.
	if (
		sockets.findIndex((s) => s.legacyPin !== undefined) !== pins.length &&
		sockets.findIndex((s) => s.floorScale) !== pins.length
	)
		return pins;
	const restored = [...pins];
	for (let i = pins.length; i < sockets.length; i++) {
		const value = sockets[i].legacyPin;
		if (value === undefined) return pins;
		restored.push(value);
	}
	return restored;
}

const same = (a: Reference, b: Reference) => a.key === b.key && a.part === b.part;
const hostName = (pad: Host) => (pad === 2 ? 'Node.js' : 'Node.js 2');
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
interface OutputTray {
	actual: Piece[];
	input: NonNullable<Mark['input']>;
	/** Local references travel with the IDs so repeated keys cannot
	 * accidentally include a row the Filter did not select. */
	blueprints?: ModuleCard['rows'];
}
function filter(card: Application<ModuleCard>, stamp: Piece): OutputTray {
	const blueprints = card.rows.filter((row) => row.refs.some((ref) => same(ref, stamp)));
	const candidates = card.rows.map((row) => row.id);
	return {
		actual: blueprints.map((row) => row.id),
		blueprints,
		input: {
			label: 'Local rows',
			text:
				names[stamp.part] +
				' stamps · ' +
				card.rows
					.map((row) => {
						const tags = row.refs.filter((ref) => ref.part === stamp.part).map((ref) => ref.key);
						return row.id.key + ' → ' + (tags.join('/') || 'none');
					})
					.join(' · '),
			order: inspectOrder(candidates, candidates).order,
		},
	};
}

function assemble(card: Application<ModuleCard>, rows: ModuleCard['rows']): OutputTray {
	const ids = rows.map((row) => row.id);
	const refs = rows.flatMap((row) => row.refs);
	const actual = pairBy(
		refs,
		card.masters,
		(r) => r.key,
		(m) => m.key,
	)
		.filter(({ left, right }) => same(left, right))
		.map(({ right }) => right);
	return {
		actual,
		input: {
			label: rows.length > 1 ? 'Blueprints' : 'Blueprint',
			text: rows.length
				? rows
						.map(
							(row) =>
								'Model ' +
								row.id.key +
								' · ' +
								row.refs.map((ref) => names[ref.part] + ' ' + ref.key).join(' + '),
						)
						.join(' / ')
				: 'No matching model',
			order: inspectOrder(ids, ids).order,
			empty: 'Missing blueprint',
		},
	};
}

function trace(mark: Mark, request: RequestSlip, stage: Mark['stage'], order = request.order) {
	mark.stage = stage;
	mark.order = order;
	mark.request = request;
}

interface Handoff {
	target: number;
	matches: RequestSlip['order'];
	blueprints: ModuleCard['rows'];
	waited: number;
}
type Reply = (at: number, detail: string, tray?: OutputTray, waited?: number) => void;

function contents(tray: OutputTray) {
	const count = tray.actual.length;
	return count + (tray.blueprints ? ' blueprint' : ' part') + (count === 1 ? '' : 's');
}

function execute(card: Application<ModuleCard>, order: Visit, link?: Handoff) {
	if (link) return assemble(card, link.blueprints);
	if (order.subject === 'Blueprint') return filter(card, order.stamp);
	const row = card.rows.find((row) => row.id.key === order.key);
	return assemble(card, row ? [row] : []);
}

/** NGINX dispatches only once. The selected host follows the physical
 * outputs and shares the same CPU lanes for local and external arrivals. */
function install(t: Trial, card: Application<ModuleCard>, wiring: Wiring, pad: Host) {
	const width = bays[pad].length;
	const lane = (bay: Bay): ServiceLane => {
		const output = wiring[`${bay}Out`] ?? 'reply';
		return { tool: wiring[bay], output: typeof output === 'number' ? 'peer' : output };
	};
	const roof = processingRoof([lane(bays[pad][0]), lane(bays[pad][1])]);
	const host = new ModuleHost(
		roof.slots,
		card.outages.filter((e) => e.pad === pad),
		pad === 2 ? wiring.aFloors : wiring.bFloors,
	);
	const name = hostName(pad);
	const cpuName = (cpu: number) =>
		name + (cpu >= width ? ' · Lower' : '') + ' · CPU ' + ((cpu % width) + 1);
	function serve(i: number, request: RequestSlip, reply: Reply) {
		const order = card.visits[i];
		function send(detail: string, tray?: OutputTray, waited?: number) {
			const actual = tray?.actual ?? [];
			const text = waited === undefined ? detail : detail + ' · Wait ' + waited + ' ms';
			trace(
				t.mark(t.now + hop, 1, 'reply', i, text, pad),
				request,
				tray ? 'Result' : 'Blocked',
				inspectOrder(actual, actual).order,
			);
			reply(t.now + 2 * hop, detail, tray, waited);
		}
		function refuse(detail: string, input: RequestSlip['order'], from?: number) {
			trace(t.mark(t.now, pad, 'drop', i, detail, from), request, 'Incoming', input);
			send(detail);
		}
		function process(link?: Handoff) {
			const arrival = t.now;
			const from = link ? undefined : 1;
			const input = link?.matches ?? request.order;
			const needed = link || order.subject === 'Package' ? 'assemble' : 'filter';
			const role = needed === 'assemble' ? 'Assembler' : 'Filter';
			const slot = host.reserve(needed, arrival, card.service, link?.target);
			if (slot === 'offline') return reply(arrival + 2 * hop, name + ' went offline in transit');
			if (slot === 'unsupported') {
				const detail = link
					? cpuName(link.target) + ' needs an Assembler'
					: name + ' has no ' + role;
				return refuse(detail, input, from);
			}
			const { cpu, start, finish, interrupted } = slot;
			const worker = cpuName(cpu) + ' · ' + role;
			if (start > arrival) {
				const wait = t.mark(
					arrival,
					pad,
					'wait',
					i,
					worker + ' · Wait ' + (start - arrival) + ' ms',
					from,
					start,
				);
				wait.cpu = cpu;
				trace(wait, request, 'Queued', input);
			}
			if (start < finish) {
				const label = link ? 'Filter → Assembler' : order.subject + ' ' + request.address;
				const work = t.mark(
					start,
					pad,
					'work',
					i,
					worker + ' · ' + label,
					start > arrival ? undefined : from,
					finish,
				);
				work.cpu = cpu;
				trace(work, request, 'Processing', input);
			}
			t.at(finish, () => {
				if (interrupted) return send(worker + ' · interrupted');
				const bay = cpu % width;
				const waited = (link?.waited ?? 0) + start - arrival;
				const result = execute(card, order, link);
				const out = roof.forward(bay, result.actual.length > 0);
				if (out === 'reply') return send(worker, result, waited);
				const output = inspectOrder(result.actual, result.actual).order;
				if (out === 'open') return refuse(worker + ' · Output disconnected', output);
				if (link) return refuse(worker + ' · Loop to CPU ' + (out + 1), output);
				if (!result.blueprints) return refuse(worker + ' · No module takes assembled parts', output);
				// The peer is on this same floor. Pass the Filter's actual
				// matches at completion, preserving earlier calls' FIFO order.
				process({ target: cpu - bay + out, matches: output, blueprints: result.blueprints, waited });
			});
		}
		process();
	}
	return { roof, size: host.size, down: (at: number) => host.down(at), serve };
}

export function runModules(card: Application<ModuleCard>, pins: readonly number[], seed: number): Receipt {
	const t = new Trial(seed);
	const wiring = fit<Wiring>(
		{ Blueprint: 'a', Package: 'a', a1: 'empty', a2: 'empty', b1: 'empty', b2: 'empty', aFloors: 1, bFloors: 1 },
		card.sockets,
		modulePins(card.sockets, pins),
	);
	const hosts = { 2: install(t, card, wiring, 2), 3: install(t, card, wiring, 3) };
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
			const missing =
				route === 'empty'
					? 'No ' + order.subject + ' Router'
					: route === 'unwired'
						? order.subject + ' Router disconnected'
						: undefined;
			const dispatch = t.mark(
				t.now,
				1,
				'work',
				i,
				name + ' · ' + context + (pad ? 'Send to ' + hostName(pad) : (missing ?? 'No live destination')),
				0,
			);
			if (pad !== undefined) dispatch.routeTo = pad;
			trace(dispatch, request, 'Incoming');
			const reply: Reply = (at, detail, output, waited) => {
				const result = inspectOrder(order.expect, output?.actual ?? [], at - order.at, card.limit);
				// A successful search can legitimately return no rows. A missing
				// worker never performed that search and cannot earn the same credit.
				if (!output) result.slip = { ...result.slip, complete: false };
				const ok = result.slip.complete && !result.slip.late;
				const metric = absent ? 'outage' : 'normal';
				t.count(metric, Number(ok));
				// Keep the folded failure ticket focused on the physical mismatch or the missed deadline.
				let text = context + detail;
				if (output && !result.slip.complete) text += ' · ' + contents(output);
				else if (waited !== undefined) text += ' · Wait ' + waited + ' ms';
				text += ' · ' + (at - order.at) + ' ms';
				if (result.slip.late) text += ' · ' + result.slip.lateByMs + ' ms late';
				if (ok) text += ' · ' + name;
				const mark = t.mark(at, 0, ok ? 'reply' : 'drop', i, text, 1);
				Object.assign(mark, result, { request, input: output?.input });
				if (!output) mark.stage = 'Blocked';
				if (!ok && !failures.has(metric)) failures.set(metric, mark);
				if (order.at === card.reviewAt && !review) review = mark;
			};
			if (!pad)
				return reply(
					t.now + hop,
					missing ?? 'No live host on ' + (route === 'both' ? 'either route' : route.toUpperCase()),
				);
			t.at(t.now + hop, () => hosts[pad].serve(i, request, reply));
		});
	}
	const receipt = t.finish(card.goals, 1);
	for (const [i, [metric]] of card.goals.entries()) {
		if (metric === 'lease') receipt.checks[i].resource = 'cpu';
		const first = failures.get(metric);
		if (first) receipt.checks[i].focus = receipt.marks.indexOf(first);
	}
	receipt.fitted = [{}, {}, ...engines.map((pad) => ({ tier: hosts[pad].size, offline: !hosts[pad].size }))];
	receipt.installedPrograms = engines.map(pad => installedLanes(receipt, pad, hosts[pad].roof));
	if (review)
		receipt.review = { box: review, note: 'Node.js · ' + hosts[2].size + ' CPU · Node.js 2 · ' + hosts[3].size + ' CPU' };
	return receipt;
}
