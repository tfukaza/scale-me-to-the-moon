import { ClientAgent } from '../../game/resources/client';
import { inspectOrder, piece, requestSlip, type Piece } from '../../game/resources/order';
import { stopText } from '../../game/resources/packet-line';
import { runRecipes, type RecipeTrip } from '../../game/resources/recipe-line';
import type { Assembly } from '../../game/resources/recipe-store';
import { recipes, type Kind, type Layout, type Card } from './crafting';
import { fit } from './fitting';
import { programFor, type RecordVisit, type Roof } from './roof-program';
import type { Line, Mark, OrderCard } from './types';

export interface RecipeCard extends OrderCard {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	sockets: Card['sockets'];
	roof: Roof;
	stock: Card['stock'];
	changes: Card['changes'];
	editAt: number;
	launchAt: number;
	orders: Card['orders'];
	spares?: Card['spares'];
	limits: { save: number; rocket: number; spare?: number };
}
const fields = ['cone', 'tank', 'nozzle', 'engine'] as const;
// Match the common kit catalogue. Slot order within a recipe is local
// to the assembly, but the inspector uses the part number on the slip.
const partId = { cone: 0, nozzle: 2, tank: 4 } as const;
function component(kind: Kind, id: number, revision: number): Piece {
	if (kind === 'engine' || kind === 'rocket') throw new Error('Incomplete assembly');
	return { ...piece(partId[kind], id, revision), cargo: kind };
}

function recordVisit(trip: RecipeTrip<Kind>, disk?: Mark, preparation?: Mark): RecordVisit {
	// A root may have stopped at Pack waiting for the rest of its rows.
	// Aim at the actual completing branch, including a prebuilt pickup.
	let focusAt = trip.result!.at;
	let lastAdmission: number | undefined;
	if (trip.input.op === 'write' && disk) {
		focusAt = disk.at;
	} else {
		for (const trace of trip.traces) {
			const stroke = trace.steps.find(s => s.pack && (s.pack.strokes || !s.pack.total));
			if (stroke) {
				if (stroke.pack?.total) lastAdmission = stroke.arrive;
				focusAt = (stroke.start + (stroke.blockedAt ?? stroke.end)) / 2;
				break;
			}
		}
	}
	const input = { ...trip.input, order: trip.input.request!.order };
	return { input, disk, preparation, focusAt, lastAdmission };
}

function contents(item: Assembly<Kind>): Piece[] {
	return item.parts ? item.parts.flatMap(contents) : [component(item.kind, item.id, item.revision)];
}

export const recipeProgram: Line<RecipeCard> = {
	cards: [],
	run(card, pins, seed) {
		const { stock, roof, limits } = card;
		const program = programFor(roof, pins);
		const settings = fit<Layout>({ tank: false, nozzle: false, engine: false, cone: false, prepare: false }, card.sockets, pins);
		const changes = new Map(card.changes);
		const pickups = [...card.spares ?? [], ...card.orders].map(id => ({ at: card.launchAt - card.editAt, id }));
		const { trips, marks, duration } = runRecipes({
			stock, recipes, program, pickups, edit: { at: 0, changes },
			linkLoss: card.linkLoss,
			linked: new Set(fields.filter(f => settings[f])),
			materialized: new Set<Kind>(settings.prepare ? ['engine'] : []),
		}, seed);

		// Customers hold the published recall sheet, independent of whether
		// the player's save has reached storage and of their chosen layout.
		const plans = new Map(stock.map(row => [row.id, row]));
		function requested(id: number): Piece[] {
			const row = plans.get(id)!;
			return row.inputs ? row.inputs.flatMap(requested) :
				[component(row.kind, id, changes.get(id) ?? row.revision)];
		}
		const revision = card.changes.flatMap(([id]) => requested(id));
		let problem: Mark | undefined;
		let good = 0;
		const clients = trips.map((trip, i) => {
			const save = i === 0;
			const spare = !save && i <= (card.spares?.length ?? 0);
			const name = save ? 'Dispatch' : spare ? 'Repair ' + i : 'Crew ' + (i - (card.spares?.length ?? 0));
			const label = save ? 'Save' : spare ? 'Spare engine' : 'Rocket';
			const limit = save ? limits.save : spare ? limits.spare! : limits.rocket;
			const { at } = trip.input;
			const mark = trip.result!;
			if (trip.delivered) {
				const { kind, id, revision } = trip.delivered;
				mark.parcel = { kind, id, revision };
			}
			const elapsed = mark.at - at;
			trip.input.request = mark.request = { ...requestSlip(at, save ? 'Update' : 'Read', 'Blueprint', label, save ? revision : []), recipient: name };
			const wanted = save ? revision : requested(pickups[i - 1].id);
			const actual = trip.delivered ? contents(trip.delivered) : save && !trip.fault ? revision : [];
			const check = inspectOrder(wanted, actual, elapsed, limit);
			Object.assign(mark, check);
			const { complete, late } = check.slip;
			const reason = trip.fault === 'schema' ? 'Pack the returned plan before Reply' : trip.fault ? stopText[trip.fault] :
				!complete ? 'Old ' + wanted[check.stale[0]]?.cargo + ' · pickup beat the revision' :
				trip.rows + (trip.rows === 1 ? ' row' : ' rows') + (save ? ' written' : ' read');
			mark.text = mark.deliverySummary = '#' + (i + 1) + ' ' + label + ' · ' + reason + ' · ' + elapsed + '/' + limit + ' ms';
			if (save && !trip.fault) mark.stage = 'Save receipt';
			if (complete && !late) good++;
			else problem ??= mark;
			const visit = new ClientAgent(name).begin(at, { due: at + limit });
			if (trip.fault) visit.close(mark.at);
			else visit.finish(mark.at, complete);
			return visit.reading(name, label + ' with the latest parts in ' + limit + ' ms.');
		});
		const box = problem ?? trips.at(-1)!.result!;
		const disk = new Map<number, Mark>(), preparation = new Map<number, Mark>();
		for (const mark of marks) {
			if (mark.recordWork) disk.set(mark.key, mark);
			if (mark.workerSlot === 1) preparation.set(mark.key, mark);
		}
		const tickets = trips.map(t => ({
			...t.traces[0], outcome: t.result, end: t.result!.at, stop: t.fault,
			value: t.delivered?.kind ?? t.traces[0].value,
			records: recordVisit(t, disk.get(t.input.key), preparation.get(t.input.key)),
		}));
		return {
			marks, clients, duration: Math.ceil(duration + 10),
			checks: [{ name: 'Correct in time', value: good, target: trips.length, focus: marks.indexOf(box) }],
			review: { box, note: box.text },
			program: {
				grid: program.grid, width: program.width, offset: roof.offset, options: roof.options, storage: 'Postgres', recordPad: 2,
				hosts: [{
					pad: 1, grid: program.grid, width: program.width, tickets,
					traces: trips.flatMap((t, i) => t.traces.map(trace => ({ ...trace, records: tickets[i].records }))),
				}],
			},
		};
	},
};
