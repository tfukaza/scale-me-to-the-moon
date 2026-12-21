// Prepared installation for each access pattern. The promises assess what the crew receives.
import type { LiveChapter, LiveLevel } from './level';
import { building } from '../game/placeables/layouts';
import { valueColumns, type Statement, type TableDef } from '../game/resources/statement';
import type { StoreConfig, StoreModel } from '../game/resources/store-model';

const parts: TableDef = {
	name: 'parts', key: 'id', rows: 128,
	columns: [valueColumns.part, valueColumns.stock, valueColumns.day, valueColumns.sequence],
	seed: { 0: { part: 'engine', stock: 8, day: 2, sequence: 0 } },
};
const graph: TableDef = {
	name: 'assemblies', key: 'id', rows: 5,
	columns: [valueColumns.part, valueColumns.label, valueColumns.relation, valueColumns.from, valueColumns.to],
	seed: {
		0: { label: 'Assembly', part: 'fuel tank' }, 1: { label: 'Assembly', part: 'nose cone' },
		2: { label: 'Part', part: 'engine' },
		3: { from: 0, to: 1, relation: 'USES' }, 4: { from: 1, to: 2, relation: 'USES' },
	},
};
const part = { field: 'part', op: '=', value: 'engine' } as const;
const day = { field: 'day', op: '=', value: 2 } as const;
const byId = { field: 'id', op: '=', from: 'id' } as const;

function floor(model: StoreModel, title: string, brief: string, hint: string, statement: Statement,
	config: StoreConfig = {}, table: TableDef = parts, expected = 0): LiveLevel {
	return {
		id: model, title, brief, hints: [hint],
		start: {
			buildings: [
				building('modem', 'modem', 0, 0),
				building('app', 'nodejs', 7, 0, 2, statement),
				{ ...building('store', model, 14, 0, 2), config: { store: config } },
			],
			cables: [
				{ id: 'ingress', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'query', type: 'cable', from: 'app', to: 'store', ports: { from: 'app/0,0' } },
			],
		},
		palette: [model, 'nodejs'],
		tables: [table], users: { count: table.rows, slots: 1 },
		workload: [{ id: 'find', label: 'Crews looking for a part', endpoint: 'GET /part', table: table.name,
			op: 'page', perSecond: 18, hot: 1, keys: table.rows, sizeMB: 0.1, promiseMs: 200,
			expectedKeys: [expected], expectedSeedValues: true }],
		timeline: { events: [] },
		meters: { windowMs: 1000 },
		goals: [{ meter: 'uptime', atLeast: 95 }], holdMs: 1600,
	};
}

export const dataStores: LiveChapter = {
	id: 'data-stores', rank: 'Junior', title: 'Data Stores',
	premise: 'The parts desk answers the same crews through several kinds of store. Follow the request to see which data each machine can find.',
	levels: [
		floor('mongodb', 'Find the engine in the catalog',
			'Crews want the first engine in the parts collection. The app searches by part, and scanning documents holds up their replies.',
			'Open MongoDB and index part. Check a returned document in View live data.',
			{ verb: 'select', table: 'parts', access: 'query', where: [part], limit: 1 }),
		floor('dynamodb', 'Look up a part by name',
			'The desk can get an item by ID, but customers ask for the first engine by name. The Query is already pointed at a secondary index.',
			'Open DynamoDB and choose part as the secondary index key.',
			{ verb: 'select', table: 'parts', access: 'index', where: [part], limit: 1 }),
		floor('cassandra', 'Open the inspection for day two',
			'Crews want the first inspection from day two. Cassandra groups inspections by day and orders them by sequence.',
			'Open the Query and add day = 2 to the existing sequence filter.',
			{ verb: 'select', table: 'parts', access: 'query', where: [{ field: 'sequence', op: '=', value: 0 }], limit: 1 },
			{ partition: 'day', sort: 'sequence' }),
		floor('neo4j', 'Find the engine in the assembly',
			'The launch crew wants the engine at the end of the assembly. It sits one relationship past the subassembly.',
			'Open Neo4j and follow two USES relationships from the assembly.',
			{ verb: 'select', table: 'assemblies', access: 'traverse', where: [byId], limit: 1 },
			{ label: 'Assembly', targetLabel: 'Part', relationship: 'USES', depth: 1 }, graph, 2),
		floor('elasticsearch', 'Search the part descriptions',
			'Crews search for an engine. The store has the part descriptions and the search needs a mapped field.',
			'Map part as Text, then check the document and its searchable version.',
			{ verb: 'select', table: 'parts', access: 'search', where: [part], limit: 1 }),
	],
};
