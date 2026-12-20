import { ClientAgent } from '../../game/resources/client';
import { inspectPage, piece, requestSlip } from '../../game/resources/order';
import { stopText } from '../../game/resources/packet-line';
import { runQueries, type QueryTrip, type TableRequest } from '../../game/resources/query-line';
import type { TableRow } from '../../game/resources/query-table';
import { blueprintCatalog } from './blueprint-catalog';
import { fit, type Port } from './fitting';
import { programFor, type QueryOptions, type Roof } from './roof-program';
import type { Line, OrderCard } from './types';

export interface TableVisit {
	readonly pilot: string;
	readonly request: TableRequest;
	readonly label: string;
	readonly deadline: number;
	/** The independent entitlement at the customer's cutoff. Never sent to the host. */
	readonly expected: readonly TableRow[];
}
export interface TableSettings { index?: string }
export interface TableCard extends OrderCard {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	sockets: readonly Port<TableSettings>[];
	roof: Roof & { query: QueryOptions };
	indexPin: number;
	kind: string;
	part: number;
	packetMs: number;
	rows: readonly TableRow[];
	visits: readonly TableVisit[];
	target: number;
}

export const tableProgram: Line<TableCard> = {
	cards: [],
	run(card, pins, seed) {
		const { roof, visits, indexPin } = card;
		const program = programFor(roof, pins);
		const { index } = fit<TableSettings>({}, card.sockets, pins);
		const columns = roof.query.fields.map(f => f.key).filter(key => key !== '*');
		const { trips, marks, duration } = runQueries({
			program, catalog: blueprintCatalog, kind: card.kind, columns, index, packetMs: card.packetMs, linkLoss: card.linkLoss,
		}, card.rows, visits.map(v => v.request), seed);

		const people = new Map<string, ClientAgent>();
		const packed = (row: Pick<TableRow, 'id' | 'saved' | 'cargo'>) => ({
			...piece(card.part, row.id, row.saved), cargo: row.cargo,
		});
		let good = 0;
		let problem: QueryTrip | undefined;
		const clients = trips.map((trip, i) => {
			const { expected, pilot, request, label, deadline } = visits[i];
			const { at, save } = request;
			const mark = trip.result!;
			const elapsed = mark.at - at;
			const sent = { ...requestSlip(at, save ? 'Update' : 'Read', 'Blueprint', label, save ? [packed(save)] : []), recipient: pilot };
			trip.input.request = mark.request = sent;
			const ticket = 'Ticket ' + (trip.input.key + 1) + ' · ';
			trip.input.text = ticket + label;
			const actual = trip.fault ? [] : trip.accepted;
			const inspected = inspectPage(expected.map(packed), actual.map(packed), elapsed, deadline);
			Object.assign(mark, inspected);
			const { complete, matched, late, lateByMs } = inspected.slip;
			const what = save ? (complete ? 'Receipt #' : 'No receipt for #') + save.id :
				matched + '/' + expected.length + ' in order';
			const clock = late ? lateByMs + ' ms late' : elapsed + ' ms';
			const status = trip.fault ? stopText[trip.fault] : what + ' · ' + clock;
			mark.deliverySummary = ticket + status;
			// The tray already identifies the ticket next to a save or stop.
			mark.text = save || trip.fault ? status : mark.deliverySummary;
			if (save && !trip.fault) mark.stage = 'Save receipt';
			const met = !trip.fault && complete && !late;
			if (met) good++;
			else problem ??= trip;

			let client = people.get(pilot);
			if (!client) people.set(pilot, client = new ClientAgent(pilot));
			const visit = client.begin(at, { due: at + deadline });
			if (trip.fault) visit.close(mark.at);
			else visit.finish(mark.at, complete);
			const feedback = trip.fault ? 'I got no reply.' : late ? status : what;
			return {
				...visit.reading(pilot, label + ' within ' + deadline + ' ms.', met ? what : undefined, met ? undefined : feedback),
				submission: trip.input.key,
			};
		});
		const review = problem ?? trips.at(-1)!;
		const box = review.result!;
		const checked = review.checks.reduce((sum, read) => sum + read.count, 0);
		const cost = review.checks.length ? ' · ' + checked + ' checked · ' + review.packages.length + ' fetched' : '';
		return {
			marks, clients, duration: Math.ceil(duration + 10),
			checks: [{ name: 'Correct in time', value: good, target: card.target, focus: marks.indexOf(box) }],
			review: { box, note: box.deliverySummary + cost, onlyHere: true },
			program: {
				grid: program.grid, width: program.width, offset: roof.offset, storage: 'Postgres',
				hosts: [{ pad: 1, grid: program.grid, width: program.width, traces: trips.flatMap(t => t.traces).sort((a, b) => a.at - b.at) }],
				table: {
					query: roof.query, indexPin, index: pins[indexPin], indexes: card.sockets[indexPin].options,
					indexPad: card.sockets[indexPin].pad, indexKeys: card.sockets[indexPin].parts.map(p => p.index),
					trips,
				},
			},
		};
	},
};
