import { FieldSession } from '../../factory/field-db/session';
import type { DatabaseScenario } from '../../factory/field-db/rules';
import { inspectOrder, piece, requestSlip, type Piece } from '../../game/resources/order';
import { messageHopMs as hop } from '../../game/traffic';
import type { Goal } from './records-core';
import type { Mark, Receipt } from './types';

interface Visit {
	at: number;
	code: string;
	op: 'hold' | 'pickup';
	buyer: string;
	hold: string;
	expiry?: number;
	counter?: string;
	expect?: Piece;
}
export interface Reservation {
	mode: 'reservations';
	items: readonly Piece[];
	visits: readonly Visit[];
	final: readonly { code: string; sold: boolean; buyer?: string; hold?: string }[];
}

const nozzle = piece(2, 'A1');
const tank = piece(4, 'B7');
const capsule = (stamp: string) => piece(3, stamp);
export const stock: Reservation = {
	mode: 'reservations',
	items: [nozzle, tank],
	visits: [
		{ at: 600, code: 'A1', op: 'hold', buyer: 'Ada', hold: 'H1', expiry: 1800, expect: capsule('H1') },
		{ at: 610, code: 'A1', op: 'hold', buyer: 'Bo', hold: 'H2', expiry: 2500 },
		{ at: 2000, code: 'A1', op: 'hold', buyer: 'Bo', hold: 'H3', expiry: 4500, expect: capsule('H3') },
		{ at: 2700, code: 'A1', op: 'pickup', buyer: 'Bo', hold: 'H1' },
		{ at: 3200, code: 'A1', op: 'pickup', buyer: 'Ada', hold: 'H3' },
		{ at: 3300, code: 'A1', op: 'pickup', buyer: 'Bo', hold: 'H3', counter: 'West', expect: nozzle },
		{ at: 600, code: 'B7', op: 'hold', buyer: 'Cy', hold: 'H4', expiry: 2040, expect: capsule('H4') },
		{ at: 2000, code: 'B7', op: 'pickup', buyer: 'Cy', hold: 'H4' },
	],
	final: [
		{ code: 'A1', sold: true, buyer: 'Bo', hold: 'H3' },
		{ code: 'B7', sold: false },
	],
};

const onOff = [
	['off', 'Ignore'],
	['on', 'Require'],
] as const;
function inventory(load: Reservation): DatabaseScenario {
	return {
		id: 'pickup',
		number: '',
		name: 'Stock',
		storeName: 'Stock',
		client: 'Crew',
		engine: 'mysql',
		description: '',
		promise: '',
		idField: 'code',
		fields: {
			code: 'string',
			part: 'number',
			revision: 'number',
			counter: 'string',
			hold: 'string',
			buyer: 'string',
			expiry: 'number',
			sold: 'boolean',
		},
		request: { code: 'string', counter: 'string', hold: 'string', buyer: 'string', expiry: 'number' },
		slots: [
			{
				id: 'when',
				label: 'When',
				options: [
					['read', 'Read'],
					['commit', 'Write'],
				],
			},
			...['buyer', 'hold', 'expiry', 'counter'].map((id) => ({ id, label: id, options: onOff })),
		],
		operations: {
			hold: {
				kind: 'write',
				key: 'code',
				timing: 'when',
				when: [
					{ left: 'row.sold', op: '=', right: false },
					{ left: 'row.expiry', op: '<=', right: 'clock' },
				],
				set: {
					hold: 'request.hold',
					counter: 'request.counter',
					buyer: 'request.buyer',
					expiry: 'request.expiry',
				},
				result: 'hold',
			},
			pickup: {
				kind: 'write',
				key: 'code',
				when: [
					{ left: 'row.sold', op: '=', right: false },
					{ left: 'row.buyer', op: '=', right: 'request.buyer', when: ['buyer', 'on'] },
					{ left: 'row.hold', op: '=', right: 'request.hold', when: ['hold', 'on'] },
					{ left: 'row.counter', op: '=', right: 'request.counter', when: ['counter', 'on'] },
					{ left: 'clock', op: '<', right: 'row.expiry', when: ['expiry', 'on'] },
				],
				set: { sold: true, buyer: 'request.buyer' },
				result: 'part',
			},
		},
		waves: [
			{
				name: 'Pickup',
				objective: 'One item per claim',
				initial: load.items.map((item) => ({
					code: item.key,
					part: item.part,
					revision: item.revision,
					hold: '',
					counter: '',
					buyer: '',
					expiry: 0,
					sold: false,
				})),
				arrivals: load.visits.map(({ at, code, op, buyer, hold, expiry, counter, expect }, i) => ({
					id: String(i),
					at,
					op,
					input: { code, buyer, hold, expiry: expiry ?? 0, counter: counter ?? 'East' },
					expect: expect
						? { status: 'accepted', result: [op === 'hold' ? expect.key : expect.part] }
						: { status: 'declined' },
					incident: code,
				})),
				final: load.final.map((row) => ({ ...row })),
			},
		],
	};
}

/** A hold returns its stored stamp. A pickup returns the stored object, never the requested one.
 * The existing conditional-write engine owns all rows, ordering, timing and final-state checks. */
export function claim(
	load: Reservation,
	when: 'read' | 'commit',
	proofs: number,
	goals: readonly Goal[],
	seed: number,
): Receipt {
	const machine = new FieldSession(inventory(load), 0, {
		when,
		buyer: proofs & 1 ? 'on' : 'off',
		hold: proofs & 2 ? 'on' : 'off',
		expiry: proofs & 4 ? 'on' : 'off',
		counter: proofs & 8 ? 'on' : 'off',
	}, seed);
	machine.tick(machine.duration);
	const { receipts, stateErrors } = machine.snapshot();
	const marks: Mark[] = [];
	let right = 0;
	for (const r of receipts) {
		const { op, buyer, hold, code, expect } = load.visits[Number(r.id)];
		const title = buyer + ' · ' + op + ' ' + code + ' · ' + hold;
		const key = Number(r.before?.part);
		const prior = r.before?.hold
			? r.before.buyer + ' ' + r.before.hold + ' until ' + r.before.expiry + ' ms'
			: 'unheld';
		const compare =
			op === 'hold' && when === 'read' ? 'App saw ' + (r.read?.hold || 'free') + ' · DB ' + prior : 'DB ' + prior;
		const accepted = r.status === 'accepted';
		const contents: Piece[] = [];
		if (accepted && r.result && r.after) {
			contents.push(
				op === 'hold'
					? capsule(String(r.result[0]))
					: piece(Number(r.result[0]), String(r.after.code), Number(r.after.revision)),
			);
		}
		const inspected = inspectOrder(expect ? [expect] : [], contents, r.latency, 200);
		const ok = inspected.slip.complete && !inspected.slip.late;
		right += Number(ok);
		const result = accepted ? (op === 'hold' ? 'Held until ' + r.after?.expiry + ' ms' : 'Shipped') : 'Refused';
		const move =
			op === 'pickup' && r.before?.counter !== r.input.counter
				? r.before?.counter + ' → ' + r.input.counter + ' · '
				: '';
		const detail = title + ' · ' + compare + ' · ' + move + result + ' at ' + r.commitAt + ' ms';
		const address = code + ' · ' + buyer + ' · ' + r.input.counter;
		const request =
			op === 'hold'
				? requestSlip(r.at, 'Create', 'Receipt', address + ' · hold ' + hold)
				: requestSlip(r.at, 'Update', 'Package', address + ' · pickup', [capsule(hold)]);
		const row = r.before?.hold ? [capsule(String(r.before.hold))] : [];
		const input = {
			label: 'Before write',
			text:
				code +
				' at ' +
				r.commitAt +
				' ms · ' +
				(r.before?.sold ? 'sold · ' : '') +
				prior +
				(row.length ? ' · ' + r.before?.counter : ''),
			order: inspectOrder(row, row).order,
			empty: 'No hold on file',
		};
		marks.push(
			{ at: r.at + hop, pad: 1, op: 'work', from: 0, key, text: title },
			{
				at: r.readAt + hop,
				pad: 2,
				op: 'read',
				from: 1,
				key,
				text: title + ' · ' + (r.read?.hold || 'available'),
				until: r.commitAt,
				stock: {
					row: code, buyer, ticket: hold, action: op, accepted,
					expiry: Number(r.after?.expiry ?? 0), sold: !!r.after?.sold,
				},
			},
			{ at: r.commitAt, pad: 2, op: accepted ? 'write' : 'read', key, text: detail },
			{ at: r.commitAt + hop, pad: 1, op: 'reply', from: 2, key, text: result },
			{
				at: r.at + r.latency,
				pad: 0,
				op: ok ? 'reply' : 'drop',
				key,
				from: 1,
				text: detail,
				request,
				input,
				stage: accepted ? undefined : 'Refused',
				...inspected,
			},
		);
	}
	marks.sort((a, b) => a.at - b.at);
	const metrics = new Map([
		['right', right],
		['wrong', stateErrors],
	]);
	return {
		marks,
		review: marks.length ? { box: marks.at(-1)! } : undefined,
		checks: goals.map(([metric, name, target, max, unit]) => ({
			name,
			value: metrics.get(metric) ?? 0,
			target,
			max,
			unit,
		})),
		duration: marks.at(-1)!.at + 40,
	};
}
