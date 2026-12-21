// Engine kinds: how the installation builder's engine runs a machine.
// Each catalog building that can be bought there names one (`shop.kind`).
// Every fact about a kind lives here: its name, group, price, capacity,
// description and the kinds a cable from it may feed.
export const engineKinds = {
	counter: {
		name: 'Click workers',
		group: 'Compute',
		price: 0,
		capacity: 8,
		desc: 'Consumes accepted click events on allocated app slots and delivers them over a private reporting connection.',
		feeds: ['report'],
	},
	report: {
		name: 'Reporting store',
		group: 'Storage',
		price: 0,
		capacity: 0,
		desc: 'Receives click reports from connected workers. A second reporting destination can take over during an outage.',
		feeds: [],
	},
	router: {
		name: 'Router',
		group: 'Network',
		price: 5,
		capacity: 420,
		desc: 'Sends each request to a building it is cabled to: by its rules (the endpoint or any field of the request), or to each in turn.',
		feeds: ['router', 'balance', 'app', 'edge'],
	},
	client: {
		name: 'Modem',
		group: 'Traffic',
		price: 0,
		capacity: 500,
		desc: 'Public requests enter here through the provider’s fiber. Wire the socket to a router, load balancer, or app server.',
		feeds: ['router', 'balance', 'app', 'edge'],
	},
	balance: {
		name: 'Load balancer',
		group: 'Network',
		price: 4,
		capacity: 360,
		desc: 'Distributes incoming requests across connected application servers.',
		feeds: ['app'],
	},
	pooler: {
		name: 'Connection pooler',
		group: 'Storage',
		price: 3,
		capacity: 2000,
		desc: 'Keeps a few database connections open and lends one to each query, so callers share them instead of opening their own.',
		feeds: ['primary'],
	},
	app: {
		name: 'App server',
		group: 'Compute',
		price: 8,
		capacity: 88,
		desc: 'Runs the prebuilt read and update operations. Connect storage to serve records.',
		feeds: ['counter', 'primary', 'cache', 'pooler', 'datarouter', 'object', 'broker', 'stream'],
	},
	primary: {
		name: 'Primary database',
		group: 'Storage',
		price: 12,
		capacity: 60,
		desc: 'Commits edits and serves the latest version of each record. Set read-only, it takes only rows a trigger copies to it.',
		feeds: [],
	},
	cache: {
		name: 'Cache',
		group: 'Storage',
		price: 5,
		capacity: 320,
		desc: 'Keeps copies of rows in memory and answers the statements it is sent: SELECT a key (hit or miss), SET a row, DELETE a key. It never asks a database: whoever calls it fills it. Copies expire after the TTL, and the least recently used go when it is full.',
		feeds: [],
	},
	trigger: {
		name: 'Trigger',
		group: 'Data',
		price: 2,
		capacity: 2000,
		desc: 'Hears what happens at the buildings cabled to it: row changes, power lost or back, queues rising, cache keys dropped. It copies changed rows to the databases and caches it is cabled to, or sends the request it is set to.',
		feeds: ['primary', 'cache', 'app', 'balance', 'router', 'datarouter'],
	},
	datarouter: {
		name: 'Data router',
		group: 'Data',
		price: 3,
		capacity: 2000,
		desc: 'Sends each query to a database its rules name: by the statement (SELECT, INSERT or UPSERT), the table or any field of the request. A query no rule holds for goes to every database it is cabled to in turn.',
		feeds: ['primary'],
	},
	cron: {
		name: 'Cron',
		group: 'Compute',
		price: 1,
		capacity: 2000,
		desc: 'Sends a request of its own on a fixed period: an endpoint to a server platform, Router or load balancer, or a statement to a database, cache or data router.',
		feeds: ['app', 'primary', 'cache', 'balance', 'router', 'datarouter'],
	},
	edge: {
		name: 'CDN',
		group: 'Network',
		price: 5,
		capacity: 4000,
		desc: 'Answers repeat requests for large files from copies near the viewer and passes everything else to the origin.',
		feeds: ['balance', 'app'],
	},
	stream: {
		name: 'Event log',
		group: 'Data',
		price: 7,
		capacity: 5000,
		desc: 'Appends events as they arrive and hands them on in batches, once a second, to the store cabled after it.',
		feeds: ['olap', 'primary'],
	},
	olap: {
		name: 'Analytics store',
		group: 'Data',
		price: 8,
		capacity: 400,
		desc: 'Adds up batches of events in columns, so counts and rankings stay cheap however many events arrive.',
		feeds: [],
	},
	broker: {
		name: 'Job queue',
		group: 'Compute',
		price: 0,
		capacity: 2000,
		desc: 'Holds jobs until a worker is free to take one, and confirms each job to its sender as soon as it is queued.',
		feeds: ['encoder'],
	},
	encoder: {
		name: 'Job workers',
		group: 'Compute',
		price: 8,
		capacity: 60,
		desc: 'Takes jobs from a queue, one per slot, and keeps what it made in the store it is cabled to.',
		feeds: ['object', 'primary', 'cache'],
	},
	object: {
		name: 'Object storage',
		group: 'Storage',
		price: 3,
		capacity: 400,
		desc: 'Keeps large files such as videos and serves them by key. Work grows with the size of each file.',
		feeds: [],
	},
} as const;

export type EngineKind = keyof typeof engineKinds;
interface EngineKindDef {
	readonly name: string;
	readonly group: string;
	readonly price: number;
	readonly capacity: number;
	readonly desc: string;
	/** Kinds a cable from this kind may run to. Cables run one way. */
	readonly feeds: readonly EngineKind[];
}
engineKinds satisfies Record<string, EngineKindDef>;

/** Whether a cable may run from a machine of kind `a` to one of kind `b`. */
export function feeds(a: EngineKind, b: EngineKind) {
	return (engineKinds[a].feeds as readonly EngineKind[]).includes(b);
}
