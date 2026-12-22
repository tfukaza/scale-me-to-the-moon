// The one table of placeable types. Every fact about a building, module or
// cable type (its name, footprint, ports, art family, shop price) lives here
// and nowhere else. Other tables (campaign equipment, product names, pallet
// footprints) are views of this one.
import type { BuildingDef, CableDef, ModuleDef, Protocol, Role } from './defs';

// Roles a building type can take when its product does not fix the ports.
const rolePorts: Record<Role, { inputs: readonly Protocol[]; outputs: readonly Protocol[] }> = {
	client: { inputs: [], outputs: ['http', 'job', 'event'] },
	app: { inputs: ['http', 'job'], outputs: ['http', 'query', 'event', 'job', 'record'] },
	worker: { inputs: ['job', 'event'], outputs: ['record', 'query', 'result'] },
	queue: { inputs: ['job', 'event'], outputs: ['job'] },
	store: { inputs: ['query', 'record', 'result'], outputs: [] },
	cache: { inputs: ['http', 'query'], outputs: ['http', 'query'] },
	cron: { inputs: [], outputs: ['job'] },
};

// Footprints match the art. Every machine sheet stands on a 2-tile base (see `sheetFoot` in
// factory/machine-sprites.ts); NGINX, Kafka and Elasticsearch stand on a wider, 2.5-tile plinth, and PostgreSQL's
// vault on three tiles.
const small = { tiles: 2 } as const;
const wide = { tiles: 2.5 } as const;
const vault = { tiles: 3 } as const;
/** The server platform's module deck. Its rise is the height the deck art draws at. */
export const platformDeck = { cols: 4, rows: 4, rise: 12, storey: 29, storeys: 4 } as const;

type Entry = Omit<BuildingDef, 'inputs' | 'outputs'> & Partial<Pick<BuildingDef, 'inputs' | 'outputs'>>;
function building(entry: Entry): BuildingDef {
	const ports = rolePorts[entry.roles[0]];
	return { ...entry, inputs: entry.inputs ?? ports.inputs, outputs: entry.outputs ?? ports.outputs };
}

export const buildings = {
	// Traffic and scheduling
	modem: building({ name: 'Public fiber', category: 'Traffic', roles: ['client'], footprint: small, art: 'modem',
		shop: { kind: 'client', price: 0, tier: 'New Grad' } }),
	cron: building({ name: 'Cron', category: 'Compute', roles: ['cron'], footprint: small, art: 'cron', badge: 'cron',
		inputs: [], outputs: ['http', 'query'], shop: { kind: 'cron', price: 1, tier: 'Junior' } }),
	pgpool: building({ name: 'Pgpool-II', category: 'Storage', roles: ['app'], footprint: small, art: 'pgpool', badge: 'pgpool',
		inputs: ['query'], outputs: ['query'], shop: { kind: 'datarouter', price: 3, tier: 'Junior' } }),
	trigger: building({ name: 'Trigger', category: 'Data', roles: ['app'], footprint: small, art: 'trigger', badge: 'trigger',
		// Any building may report to a trigger, so every kind of cable plugs into it as an event cable.
		inputs: ['event', 'http', 'query', 'job', 'record', 'result'], outputs: ['http', 'query'], shop: { kind: 'trigger', price: 2, tier: 'Junior' } }),

	// Application hosts
	nodejs: building({ name: 'Server platform', category: 'Compute', roles: ['app', 'worker'], footprint: { tiles: 4 }, art: 'nodejs',
		badge: 'nodejs', deck: platformDeck, inputs: ['http', 'job'], outputs: ['http', 'query', 'event', 'job', 'record'],
		shop: { kind: 'app', price: 8, tier: 'New Grad' } }),
	'api-host': building({ name: 'Node.js API', category: 'Compute', roles: ['app', 'worker'], footprint: small, art: 'api-host' }),
	'app-server': building({ name: 'App server', category: 'Compute', roles: ['app'], footprint: small, art: 'app-server' }),
	'node-server': building({ name: 'Server', category: 'Compute', roles: ['app', 'worker'], footprint: small, art: 'node-server' }),
	'node-cloud': building({ name: 'Cloud host', category: 'Compute', roles: ['worker'], footprint: small, art: 'node-cloud' }),
	'kube-service': building({ name: 'Kubernetes', category: 'Compute', roles: ['app'], footprint: small, art: 'kube-service',
		badge: 'kube-service',
		inputs: ['http', 'job'], outputs: ['http', 'job'], shop: { kind: 'balance', price: 12, tier: 'Staff' } }),
	'pod-press': building({ name: 'Pod press', category: 'Compute', roles: ['app'], footprint: small, art: 'pod-press' }),
	'pod-template': building({ name: 'Pod template', category: 'Compute', roles: ['worker'], footprint: small, art: 'pod-template' }),
	'volume-bay': building({ name: 'Volume bay', category: 'Storage', roles: ['worker'], footprint: small, art: 'volume-bay' }),
	'renderer-host': building({ name: 'Render host', category: 'Compute', roles: ['worker'], footprint: small, art: 'renderer-host' }),
	'encoding-station': building({ name: 'Encoding station', category: 'Compute', roles: ['worker', 'app'], footprint: small, art: 'ffmpeg' }),
	gpu: building({ name: 'GPU', category: 'Compute', roles: ['worker'], footprint: small, art: 'gpu' }),
	wan: building({ name: 'WAN link', category: 'Network', roles: ['worker'], footprint: small, art: 'wan' }),
	worker: building({ name: 'Worker', category: 'Compute', roles: ['worker'], footprint: small, art: 'worker' }),

	// Network
	nginx: building({ name: 'NGINX', category: 'Network', roles: ['app'], footprint: wide, art: 'nginx', badge: 'nginx',
		inputs: ['http'], outputs: ['http'], shop: { kind: 'balance', price: 4, tier: 'New Grad' } }),
	router: building({ name: 'Router', category: 'Network', roles: ['app'], footprint: small, art: 'frr', badge: 'frr',
		inputs: ['http'], outputs: ['http'], shop: { kind: 'router', price: 5, tier: 'New Grad' } }),
	envoy: building({ name: 'Envoy', category: 'Network', roles: ['app'], footprint: small, art: 'envoy', badge: 'envoy',
		inputs: ['http'], outputs: ['http'] }),
	cloudflare: building({ name: 'Cloudflare', category: 'Network', roles: ['cache'], footprint: small, art: 'cloudflare',
		badge: 'cloudflare', inputs: ['http'], outputs: ['http'], shop: { kind: 'edge', price: 5, tier: 'New Grad' } }),
	cache: building({ name: 'Cache', category: 'Storage', roles: ['cache'], footprint: small, art: 'cache' }),

	// Caches, queues and pools
	redis: building({ name: 'Redis', category: 'Storage', roles: ['cache'], footprint: small, art: 'redis', badge: 'redis',
		inputs: ['query'], outputs: ['query'], shop: { kind: 'cache', price: 5, tier: 'New Grad' } }),
	pgbouncer: building({ name: 'PgBouncer', category: 'Storage', roles: ['app'], footprint: small, art: 'pgbouncer',
		badge: 'pgbouncer', inputs: ['query'], outputs: ['query'], shop: { kind: 'pooler', price: 3, tier: 'New Grad' } }),
	rabbitmq: building({ name: 'RabbitMQ', category: 'Compute', roles: ['queue'], footprint: small, art: 'rabbitmq',
		badge: 'rabbitmq', inputs: ['job', 'event'], outputs: ['job'], shop: { kind: 'broker', price: 0, tier: 'New Grad' } }),
	kafka: building({ name: 'Apache Kafka', category: 'Data', roles: ['queue'], footprint: wide, art: 'kafka', badge: 'kafka',
		inputs: ['event', 'record'], outputs: ['event', 'job'], shop: { kind: 'stream', price: 7, tier: 'New Grad' } }),

	// Workers
	celery: building({ name: 'Celery', category: 'Compute', roles: ['worker'], footprint: small, art: 'celery', badge: 'celery',
		inputs: ['job', 'event'], outputs: ['record', 'query', 'result'], shop: { kind: 'encoder', price: 5, tier: 'New Grad' } }),
	ffmpeg: building({ name: 'FFmpeg', category: 'Compute', roles: ['worker'], footprint: small, art: 'ffmpeg', badge: 'ffmpeg',
		inputs: ['job'], outputs: ['result'], shop: { kind: 'encoder', price: 8, tier: 'New Grad' } }),
	blender: building({ name: 'Blender', category: 'Compute', roles: ['worker'], footprint: small, art: 'printer', badge: 'blender',
		inputs: ['job'], outputs: ['result'], shop: { kind: 'encoder', price: 6, tier: 'Junior' } }),

	// Storage
	store: building({ name: 'Store', category: 'Storage', roles: ['store'], footprint: small, art: 'store' }),
	postgresql: building({ postgres: true, name: 'PostgreSQL', category: 'Storage', roles: ['store'], footprint: vault, art: 'postgresql',
		badge: 'postgresql', inputs: ['query', 'record'], outputs: ['event'], shop: { kind: 'primary', price: 12, tier: 'New Grad' } }),
	mysql: building({ name: 'MySQL', category: 'Storage', roles: ['store'], footprint: small, art: 'mysql', badge: 'mysql',
		inputs: ['query', 'record'], outputs: ['event'], shop: { kind: 'primary', price: 12, tier: 'New Grad' } }),
	sqlite: building({ name: 'SQLite', category: 'Storage', roles: ['store'], footprint: { tiles: 1 }, art: 'sqlite', badge: 'sqlite',
		inputs: ['query'], outputs: [], shop: { kind: 'primary', price: 0, tier: 'New Grad' } }),
	s3: building({ name: 'Amazon S3', category: 'Storage', roles: ['store'], footprint: small, art: 'bucket', badge: 's3',
		inputs: ['result', 'record'], outputs: [], shop: { kind: 'object', price: 3, tier: 'New Grad' } }),
	elasticsearch: building({ storeModel: 'elasticsearch', name: 'Elasticsearch', category: 'Data', roles: ['store'], footprint: wide, art: 'search',
		badge: 'elasticsearch', inputs: ['event', 'record', 'query'], outputs: [], shop: { kind: 'primary', price: 6, tier: 'New Grad' } }),
	mongodb: building({ storeModel: 'mongodb', name: 'MongoDB', category: 'Storage', roles: ['store'], footprint: small, art: 'mongodb', badge: 'mongodb',
		inputs: ['query', 'record'], outputs: [], shop: { kind: 'primary', price: 12, tier: 'New Grad' } }),
	cassandra: building({ storeModel: 'cassandra', name: 'Apache Cassandra', category: 'Storage', roles: ['store'], footprint: small, art: 'cassandra',
		badge: 'cassandra', inputs: ['record', 'query'], outputs: ['event'], shop: { kind: 'primary', price: 10, tier: 'Junior' } }),
	dynamodb: building({ storeModel: 'dynamodb', name: 'DynamoDB', category: 'Storage', roles: ['store'], footprint: small, art: 'dynamodb', badge: 'dynamodb',
		inputs: ['query', 'record'], outputs: [], shop: { kind: 'primary', price: 10, tier: 'New Grad' } }),
	neo4j: building({ storeModel: 'neo4j', name: 'Neo4j', category: 'Storage', roles: ['store'], footprint: small, art: 'neo4j', badge: 'neo4j',
		inputs: ['query', 'record'], outputs: [], shop: { kind: 'primary', price: 10, tier: 'Junior' } }),
	clickhouse: building({ name: 'ClickHouse', category: 'Data', roles: ['store'], footprint: small, art: 'clickhouse',
		badge: 'clickhouse', inputs: ['record', 'event', 'query'], outputs: [], shop: { kind: 'olap', price: 8, tier: 'Senior' } }),

	// Instruments
	terminal: building({ name: 'Terminal', category: 'Data', roles: ['store'], footprint: small, art: 'terminal', instrument: true }),
	otel: building({ name: 'OpenTelemetry', category: 'Data', roles: ['store'], footprint: small, art: 'otel', badge: 'otel', instrument: true,
		inputs: ['event'], outputs: ['event'], shop: { kind: 'counter', price: 4, tier: 'Staff' } }),
} satisfies Record<string, BuildingDef>;
export type BuildingType = keyof typeof buildings;

/**
 * Modules on a server platform, at CPU speed 1. A tray takes `moveMs` to travel onto a module from the one before and
 * `workMs` for what the module does with it there; a platform's CPU speed divides both. A belt tile is 4 ms, the same
 * as a cable hop. An Ethernet raises a tray in 4 ms and is free again once the tray has rolled off it, so it lets one
 * onto the deck every 8 ms. A Query takes 10 ms a tray, the slowest module: trays back up behind it first.
 */
export const modules = {
	ethernet: { name: 'Ethernet', moveMs: 0, workMs: 4 },
	turn: { name: 'Belt / Turn', moveMs: 4, workMs: 0 },
	reply: { name: 'Reply', moveMs: 4, workMs: 4 },
	empty: { name: 'Empty reply', moveMs: 4, workMs: 4 },
	query: { name: 'Query', moveMs: 4, workMs: 6 },
	router: { name: 'Router', moveMs: 4, workMs: 4 },
	pack: { name: 'Pack / Assembler', moveMs: 4, workMs: 4 },
	splitter: { name: 'Splitter', moveMs: 4, workMs: 4 },
	merge: { name: 'Merge', moveMs: 4, workMs: 4 },
} satisfies Record<string, ModuleDef>;
export type ModuleType = keyof typeof modules;
/** How long a Query's return lift takes to raise an answer onto the deck, at CPU speed 1. */
export const returnLiftMs = 4;

export const cables = {
	cable: { name: 'Cable', lease: 0 },
	fiber: { name: 'Public fiber', lease: 0 },
} satisfies Record<string, CableDef>;
export type CableType = keyof typeof cables;

export function isBuildingType(type: string): type is BuildingType {
	return Object.hasOwn(buildings, type);
}
export function buildingDef(type: string): BuildingDef {
	if (!isBuildingType(type)) throw new RangeError('Unknown building type ' + type);
	return buildings[type];
}
/** True when some output of `from` is an input of `to`. */
export function portsMatch(from: Pick<BuildingDef, 'outputs'>, to: Pick<BuildingDef, 'inputs'>) {
	return from.outputs.some((port) => to.inputs.includes(port));
}
