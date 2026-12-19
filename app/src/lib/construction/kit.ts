export interface RecordSchema {
	id: number;
	group: number;
	value: number;
	target: number;
	valid: boolean;
}
export type Lane = 'publish' | 'consume' | 'query';
export type ProcessingGraph = Record<Lane, (Operation | null)[]> & {
	routes?: Partial<Record<Lane, number[]>>;
	retry?: number;
	tries?: number;
	maxGroup?: number;
	minGroup?: number;
};
interface OperationDefinition {
	label: string;
	lanes: Lane[];
	help: string;
}
function part(label: string, lanes: Lane[], help: string): OperationDefinition {
	return { label, lanes, help };
}
const parts = {
	small: part('Filter ≤', ['publish'], 'Pass records with up to the chosen number of destinations.'),
	expand: part('Expand', ['publish'], 'Emit one record for each related destination.'),
	send: part('Enqueue', ['publish'], 'Send each current record to RabbitMQ.'),
	valid: part(
		'Valid only',
		['consume'],
		'Reject malformed records. RabbitMQ quarantines them when attempts run out.',
	),
	ack: part('Ack', ['consume'], 'Confirm receipt now. A later crash cannot undo it.'),
	append: part('Insert', ['consume'], 'Add a new row on every attempt.'),
	once: part('By ID', ['consume'], 'Insert once per event ID, using a unique key.'),
	group: part('By group', ['consume'], 'Insert once per group. Different events may share a group.'),
	pair: part('By pair', ['consume'], 'Insert once per event ID and destination.'),
	copy: part('Read inbox', ['query'], 'Fetch prepared rows for this visitor.'),
	follow: part('Expand', ['query'], 'Find linked groups for this visitor.'),
	large: part('Filter >', ['query'], 'Keep groups with more than the chosen number of destinations.'),
	read: part('Read source', ['query'], 'Read each selected group. Results merge by ID, newest first.'),
};
export type Operation = keyof typeof parts;
export const operations = Object.keys(parts) as Operation[];
export type Fault = 'before' | 'after';
export interface Offer {
	at: number;
	row: RecordSchema;
	fault?: Fault;
	offlineUntil?: number;
}
export interface ConstructionScenario {
	workers?: number;
	title: string;
	duration: number;
	records: Offer[];
	links: number[][];
	visits: { at: number; target: number }[];
	starter: ProcessingGraph;
	active: Lane[];
	palette: Operation[];
	service: number;
	limit: number;
	targets: { writes: number; delay: number; deadline: number; percent: number };
	brief: string;
}
