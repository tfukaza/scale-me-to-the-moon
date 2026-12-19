import { intake, lookupGrid, reply, roofGrid } from '../../game/resources/node-program';
import type { Block } from '../../game/resources/module-grid';
import type { Row } from '../../game/resources/rows';
import { tileSize } from '../topology';
import { fitRoofFootprint, setHandler } from './app-program';
import type { RecordItem, RecordOffer } from './linked-tables';
import { install, wire, type Layout } from './network';
import type { CityWave } from './state';

const engineFields = ['id', 'tank', 'nozzle', 'pipe', 'chamberA', 'chamberB', 'valve'];
const planFields = ['name', 'body', 'cone'];
const moth = {
	request: { address: { id: 17 }, root: planFields, related: engineFields },
	expected: { root: { name: 'Moth', body: 'Standard', cone: 'Reinforced' },
		related: { id: 7, tank: 'Standard', nozzle: 'Reinforced', pipe: 'Purple × 1', chamberA: 'Standard' } },
} satisfies RecordOffer;
const kite: RecordOffer = {
	request: { address: { id: 23 }, root: planFields, related: engineFields },
	expected: { root: { name: 'Kite', body: 'Reinforced', cone: 'Standard' },
		related: { id: 2, tank: 'Standard', nozzle: 'Standard', pipe: 'Orange × 1', chamberA: 'Standard', valve: 'Green × 1' } },
};
const skiff: RecordOffer = {
	request: { address: { id: 31 }, root: planFields, related: engineFields },
	expected: { root: { name: 'Skiff', body: 'Standard', cone: 'Standard' }, related: null },
};
const cones: RecordOffer[] = [
	{ request: { address: { id: 17 }, root: ['cone'], related: [] }, expected: { root: { cone: 'Reinforced' } } },
	{ request: { address: { id: 23 }, root: ['cone'], related: [] }, expected: { root: { cone: 'Standard' } } },
];

export const linkedStudyTraffic = [
	{ operation: 'linked-read', from: 1, until: 29, perSecond: 2, promiseMs: 315, records: [moth, kite, skiff],
		readers: ['Rae', 'Ari', 'Dev'] },
	{ operation: 'linked-read', from: 1, until: 29, perSecond: 2, promiseMs: 200, records: cones,
		readers: ['Bea', 'Lin', 'Sam'] },
] satisfies CityWave[];

const beacon: RecordItem = { root: { name: 'Beacon', body: 'Reinforced', cone: 'Reinforced' },
	related: { ...moth.expected.related, id: 17, pipe: 'Green × 1' } };
const arrow: RecordItem = { root: { name: 'Arrow', body: 'Standard', cone: 'Standard' }, related: moth.expected.related };
const frame: RecordItem = { root: { name: 'Frame', body: 'Reinforced', cone: 'Standard' }, related: null };
function recent(take: number, items: readonly RecordItem[]): RecordOffer {
	return { request: { address: { owner: 'Rae' }, root: planFields, related: engineFields, take }, expected: { items } };
}
export const batchStudyTraffic = [
	{ operation: 'linked-read', from: 1, until: 29, perSecond: 3, promiseMs: 365,
		records: [recent(4, [beacon, arrow, frame, moth.expected])], readers: ['Rae', 'Paulo', 'Dev'] },
	{ operation: 'linked-read', from: 1, until: 29, perSecond: 1, promiseMs: 325,
		records: [recent(1, [beacon])], readers: ['Bea', 'Lin', 'Sam'] },
] satisfies CityWave[];

const refits: Row[] = [
	{ id: 52, name: 'Arrow', owner: 'Rae', saved: 7, body: 'Standard', cone: 'Reinforced' },
	{ id: 41, name: 'Frame', owner: 'Rae', saved: 8, body: 'Reinforced', cone: 'Standard', engine_id: 7 },
	{ id: 17, name: 'Moth', owner: 'Rae', saved: 9, body: 'Standard', cone: 'Reinforced', engine_id: 17 },
	{ id: 15, name: 'Vane', owner: 'Rae', saved: 10, body: 'Reinforced', cone: 'Standard', engine_id: 17 },
];
// Both visits have the same address. The library promises these components
// independently of which writes actually reach the vault.
const beforeRefit = recent(4, [beacon, arrow, frame, moth.expected]);
const afterRefit = recent(4, [
	{ root: { name: 'Vane', body: 'Reinforced', cone: 'Standard' }, related: beacon.related },
	{ root: moth.expected.root, related: beacon.related },
	{ root: frame.root, related: moth.expected.related },
	{ root: { name: 'Arrow', body: 'Standard', cone: 'Reinforced' }, related: null },
]);
export const refitPromises = { readMs: 240, saveMs: 80 };
const page = { operation: 'linked-read', perSecond: 1, promiseMs: refitPromises.readMs, readers: ['Rae'] } satisfies CityWave;
export const refitTraffic = [
	{ ...page, from: 1, until: 8, records: [beforeRefit] },
	// A single client submits four edits together, competing for the same SQL slots.
	...refits.map((edit): CityWave => ({ operation: 'linked-write', from: 8, until: 9, perSecond: 1, arrivalMs: 500,
		promiseMs: refitPromises.saveMs, readers: ['Rae'], edits: [edit] })),
	{ ...page, from: 9, until: 29, records: [afterRefit] },
] satisfies CityWave[];

function schematicRoof(guard: boolean, from: 'row' | 'ticket', page = false) {
	const fittings: Record<number, Block> = {
		0: { kind: 'read', direction: 3, source: 'root-table', found: guard ? 0 : 2 },
		4: page ? { kind: 'query', direction: 3, lookup: { field: 'owner', from: 'ticket', key: 'owner' } } : intake,
		6: { kind: 'query', direction: 0, lookup: { field: 'id', from, key: from === 'row' ? 'engine_id' : 'id' } },
		7: { kind: 'read', direction: 0, source: 'related-table', miss: 1, refusalOnMiss: true },
		9: reply,
		10: { kind: 'pack', direction: 2 },
	};
	if (page) fittings[8] = intake;
	if (guard) fittings[5] = { kind: 'filter', direction: 1, source: 'stamp', match: 'related', found: 0, miss: 1 };
	return roofGrid(fittings);
}

const mixedSize = { width: 4, height: 5 };
const mixedRoof = roofGrid({
	1: { ...intake, direction: 0 },
	2: { kind: 'query', direction: 0, lookup: { field: 'owner', from: 'ticket', key: 'owner' } },
	3: { kind: 'read', direction: 0, source: 'root-table', found: 3, miss: 3 },
	10: { kind: 'filter', direction: 2, condition: 'multiple-rows', found: 2, miss: 1 },
	9: { kind: 'query', direction: 2, lookup: { field: 'id', from: 'row', key: 'engine_id', mode: 'batch' } },
	8: { kind: 'read', direction: 2, source: 'related-table', miss: 3, refusalOnMiss: true },
	5: { kind: 'pack', direction: 0 }, 6: reply,
	14: { kind: 'query', direction: 1, lookup: { field: 'id', from: 'row', key: 'engine_id' } },
	18: { kind: 'read', direction: 1, source: 'related-table', miss: 2, refusalOnMiss: true },
	13: { kind: 'pack', direction: 2 }, 12: reply,
}, mixedSize);

/** Like the other roof studies, this supplies equipment, fittings and offered data. */
export function linkedTableStudy(layout: Layout, pages = false) {
	const locations = layout.units.find(unit => unit.id === 'locations')!;
	const site = layout.sites.find(site => site.id === locations.site)!;
	const plans = install(layout, site, 'writer', { x: locations.x, y: locations.y + 6 * tileSize }, 'plans');
	const engines = install(layout, site, 'writer', { x: locations.x, y: locations.y + 12 * tileSize }, 'engines');
	if (!plans || !engines) throw new Error('The schematic tables need two clear building plots.');
	layout.linkedSchema = {
		ticketFields: pages ? ['owner'] : ['id'], reference: 'engine_id', optional: true,
		...(pages && { pageOrder: [{ field: 'saved', descending: true }, { field: 'id', descending: true }] }),
		root: { id: plans.id, title: 'Plans', primary: 'id', columns: ['id', 'owner', 'saved', 'engine_id', ...planFields], rows: [
			{ id: 17, owner: 'Rae', name: 'Moth', body: 'Standard', cone: 'Reinforced', engine_id: 7, saved: 1 },
			{ id: 23, owner: 'Ari', name: 'Kite', body: 'Reinforced', cone: 'Standard', engine_id: 2, saved: 6 },
			{ id: 31, owner: 'Dev', name: 'Skiff', body: 'Standard', cone: 'Standard', saved: 3 },
			...(pages ? [
				{ id: 41, owner: 'Rae', name: 'Frame', body: 'Reinforced', cone: 'Standard', saved: 2 },
				{ id: 52, owner: 'Rae', name: 'Arrow', body: 'Standard', cone: 'Standard', engine_id: 7, saved: 4 },
				{ id: 39, owner: 'Rae', name: 'Beacon', body: 'Reinforced', cone: 'Reinforced', engine_id: 17, saved: 5 },
				{ id: 15, owner: 'Rae', name: 'Vane', body: 'Standard', cone: 'Standard', engine_id: 7, saved: 0 },
			] : []),
		] },
		related: { id: engines.id, title: 'Engines', primary: 'id', columns: ['owner', ...engineFields], rows: [
			{ id: 7, owner: 'Rae', tank: 'Standard', nozzle: 'Reinforced', pipe: 'Purple × 1', chamberA: 'Standard' },
			{ id: 2, owner: 'Ari', tank: 'Standard', nozzle: 'Standard', pipe: 'Orange × 1', chamberA: 'Standard', valve: 'Green × 1' },
			{ id: 17, owner: 'Rae', tank: 'Standard', nozzle: 'Reinforced', pipe: 'Green × 1', chamberA: 'Standard' },
		] },
	};
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const fitted = ['app', 'app-2', 'app-4'].includes(host.id);
		host.operations = setHandler(host, 'linked-read', fitted);
		if (!fitted) continue;
		if (host.id === 'app') host.level = 2;
		let grid = schematicRoof(host.id === 'app-4', !pages && host.id === 'app-2' ? 'ticket' : 'row', pages);
		if (pages && host.id === 'app-4') {
			fitRoofFootprint(layout, host, mixedSize);
			grid = mixedRoof;
		}
		host.programs = { ...host.programs, 'linked-read': grid };
		wire(layout, host, plans);
		wire(layout, host, engines);
	}
	return layout;
}

/** Keep the two ordinary tables and their cables. Older designs occupy real
 * rows in the same vault and each indexed save maintains the ordered lookup. */
export function refitStudy(layout: Layout) {
	linkedTableStudy(layout, true);
	// The single-site edition also needs physical processor floors so the
	// player can separate CPU contention from database work.
	layout.sites[0].hosting ??= 'owned';
	const schema = layout.linkedSchema!;
	const archive = Array.from({ length: 32 }, (_, i) => ({
		id: 100 + i, name: 'Orbiter ' + (i + 1), owner: 'Ari', saved: 11 + i,
		body: 'Standard', cone: 'Reinforced', engine_id: 2,
	}));
	layout.linkedSchema = {
		...schema,
		root: {
			...schema.root, rows: [...schema.root.rows, ...archive],
			storable: { id: 'number', name: 'string', owner: 'string', saved: 'number', body: 'string', cone: 'string', engine_id: 'number' },
			optionalColumns: ['engine_id'],
			index: { group: 'owner', order: schema.pageOrder! },
		},
	};
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const read = host.programs?.['linked-read'];
		host.operations = setHandler(host, 'linked-write', !!read);
		if (!read) continue;
		// A ready batch circuit keeps the first decision at the Plans vault.
		const batched = read.map(block => block?.lookup?.from === 'row'
			? { ...block, lookup: { ...block.lookup, mode: 'batch' as const } } : block);
		host.programs = {
			...host.programs, 'linked-read': batched,
			'linked-write': lookupGrid('root-table', undefined, false, host.roofSize),
		};
	}
	return layout;
}

const flightSize = { width: 6, height: 5 };
const flightSaveRoof = roofGrid({
	2: { ...intake, direction: 1 },
	8: { kind: 'filter', direction: 1, source: 'stamp', match: 'related', found: 0, miss: 1 },
	9: { kind: 'turn', direction: 0 }, 10: { kind: 'turn', direction: 0 },
	11: { kind: 'read', direction: 0, source: 'related-table', found: 1, miss: 1 },
	16: reply,
	14: { kind: 'filter', direction: 1, source: 'stamp', match: 'as-submitted', found: 2, miss: 1 },
	13: { kind: 'turn', direction: 2 },
	12: { kind: 'read', direction: 2, source: 'root-table', found: 3, miss: 3 },
	7: reply,
	20: { kind: 'turn', direction: 1 },
	26: { kind: 'read', direction: 1, source: 'root-table', found: 2, miss: 2 },
	19: reply,
}, flightSize);

const flightPlan = refits.find(row => row.id === 17)!;
const draftPlan = refits.find(row => row.id === 15)!;
const flownEngine = { owner: 'Rae', ...beacon.related! };
const revisedEngine = { ...flownEngine, pipe: 'Purple × 1' };

function pickup(plan: Row, engine: Row): RecordOffer {
	const { owner, ...related } = engine;
	return { request: { address: { id: plan.id }, root: planFields, related: engineFields },
		expected: { root: { name: plan.name, body: plan.body, cone: plan.cone }, related } };
}

const flightSave = { operation: 'linked-write', perSecond: 1, arrivalMs: 500,
	promiseMs: 240, readers: ['Rae'] } satisfies CityWave;
const flightPickup = { operation: 'linked-read', perSecond: 1, arrivalMs: 500,
	promiseMs: 240, readers: ['Rae'] } satisfies CityWave;
export const flightRecordTraffic = [
	{ ...flightSave, from: 5, until: 6, writes: [
		{ edit: flightPlan, target: 'root', retention: 'as-submitted', component: flownEngine },
	] },
	{ ...flightSave, from: 6, until: 7, writes: [
		{ edit: draftPlan, target: 'root', retention: 'follow', component: flownEngine },
	] },
	{ ...flightPickup, from: 7, until: 8, arrivalMs: 250, records: [pickup(flightPlan, flownEngine)] },
	{ ...flightPickup, from: 7, until: 8, arrivalMs: 750, records: [pickup(draftPlan, flownEngine)] },
	{ ...flightSave, from: 12, until: 13, writes: [{ edit: revisedEngine, target: 'related' }] },
	{ ...flightPickup, from: 16, until: 29, arrivalMs: 250, records: [pickup(flightPlan, flownEngine)] },
	{ ...flightPickup, from: 16, until: 29, arrivalMs: 750, records: [pickup(draftPlan, revisedEngine)] },
] satisfies CityWave[];

/** Start from the saved designs of the previous crew. Preserving a submitted
 * version, following a shared part and revising that part are public intents. */
export function flightRecordStudy(layout: Layout) {
	refitStudy(layout);
	const schema = layout.linkedSchema!;
	const relatedTypes = { id: 'number', owner: 'string', tank: 'string', nozzle: 'string', pipe: 'string',
		chamberA: 'string', chamberB: 'string', valve: 'string' } as const;
	const embedded = Object.fromEntries(engineFields.map(field => [field, 'engine_copy_' + field]));
	const root = schema.root;
	layout.linkedSchema = {
		...schema, ticketFields: ['id'], embedded,
		root: { ...root, rows: root.rows.map(row => refits.find(edit => edit.id === row.id) ?? row),
			columns: [...root.columns, ...Object.values(embedded)], storable: {
				...root.storable,
				...Object.fromEntries(engineFields.map(field => [embedded[field], field === 'id' ? 'number' : 'string'] as const)),
			}, optionalColumns: [...root.optionalColumns!, ...Object.values(embedded)],
		},
		related: { ...schema.related, storable: relatedTypes, optionalColumns: ['chamberB', 'valve'] },
	};
	for (const host of layout.units) {
		if (host.role !== 'app' || !host.programs?.['linked-read']) continue;
		const save = host.id === 'app-4';
		host.operations = setHandler(host, save ? 'linked-read' : 'linked-write', false);
		if (save) {
			fitRoofFootprint(layout, host, flightSize);
			host.level = 2;
			delete host.programs['linked-read'];
			host.programs['linked-write'] = flightSaveRoof;
			for (const gateway of layout.units.filter(unit => unit.role === 'gateway')) {
				if (layout.cables.some(cable => cable.from === gateway.id && cable.to === host.id)) continue;
				const issue = wire(layout, gateway, host);
				if (issue) throw new Error(issue);
			}
		} else host.programs['linked-read'] = schematicRoof(false, 'row');
	}
	return layout;
}
