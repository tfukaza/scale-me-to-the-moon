import type { Row, Value, Order } from '../../game/resources/rows';

export type Fields = Record<string, 'string' | 'number' | 'boolean'>;
export type Settings = Record<string, string>;
export interface Slot {
	id: string; label: string; options: readonly (readonly [string, string])[];
	unlock?: number;
}
export type Timing = 'read' | 'commit' | 'perKey' | 'single';
export type Operand = `row.${string}` | `request.${string}` | 'clock' | number | boolean | { literal: Value };
export interface Condition {
	left: Operand; op: '=' | '>' | '<' | '<='; right: Operand;
	when?: readonly [string, string];
}
export interface Mutation {
	kind: 'write' | 'receipt';
	key: string; // Request field, or $slot containing a request field.
	when?: Condition[]; set: Record<string, Operand>;
	rejectKnownFailures?: boolean; // Once false, these conditions stay false even as the row and clock advance.
	queueSlot?: string; timing?: string; // Slot selecting read, commit or a service queue.
	match?: string[]; // Existing receipt fields to compare with the incoming request.
	result?: string; // Field returned from the saved row.
}
export interface Page {
	kind: 'page'; group: string; order: Order<Row>[]; limit: number;
	session: string; cursorSlot: string;
}
export type OperationDef = Mutation | Page;
export interface Expected {
	status: 'accepted' | 'declined' | 'conflict' | 'page';
	result?: Value[];
	reason?: 'outbid' | 'closed';
}
export interface Arrival {
	at: number; id: string; op: string; input: Row; expect: Expected; incident: string;
	after?: string; lost?: boolean; logicalId?: string; refresh?: boolean;
	/** Show this arrival on the timeline or in the decision trace. */
	announce?: boolean;
	traceDecision?: boolean;
}
export interface Wave {
	name: string; objective: string; initial: Row[]; arrivals: Arrival[];
	final: Row[]; exactCount?: number;
}
/** Select fields for a readout of competing offers. The write rule still
 * decides what was stored. These fields only explain the returned result. */
export interface BidBook {
	operation: string;
	bidder: string;
	amount: string;
	highBid: string;
	winner: string;
	closesAt: string;
	closing: readonly [slot: string, enabled: string];
}
export interface FieldVariant {
	waves?: Wave[];
	showClosing?: boolean;
	showStorageBudget?: boolean;
	observeUntilMs?: number;
}
export interface DatabaseScenario {
	id: string; number: string; name: string; client: string; storeName: string; engine?: 'mysql' | 'postgresql';
	description: string; promise: string;
	roles?: Readonly<Record<string, string>>;
	bids?: BidBook;
	sampleMs?: number;
	variants?: Readonly<Record<string, FieldVariant>>;
	progressVersion?: number;
	fields: Fields; request: Fields; idField: string;
	group?: string; order?: Order<Row>[]; orderedSlot?: string;
	slots: Slot[]; operations: Record<string, OperationDef>; waves: Wave[];
}
export function defaults(def: DatabaseScenario): Settings {
	return Object.fromEntries(def.slots.map(s => [s.id, s.options[0][0]]));
}
export function field(ref: string, settings: Settings) {
	return ref.startsWith('$') ? settings[ref.slice(1)] : ref;
}
export function expression(ref: Operand, settings: Settings) {
	if (typeof ref === 'object') return JSON.stringify(ref.literal);
	if (typeof ref !== 'string' || ref === 'clock') return String(ref);
	const [source, name] = ref.split('.');
	return source + '.' + field(name, settings);
}
export function operand(ref: Operand, row: Row | undefined, input: Row, now: number, settings: Settings) {
	if (typeof ref === 'object') return ref.literal;
	if (typeof ref !== 'string') return ref;
	if (ref === 'clock') return now;
	if (ref.startsWith('row.')) return row?.[field(ref.slice(4), settings)];
	return input[field(ref.slice(8), settings)];
}
export function allows(rule: Mutation, row: Row | undefined, input: Row, now: number, settings: Settings) {
	return rule.when?.every(c => {
		if (c.when && settings[c.when[0]] !== c.when[1]) return true;
		const a = operand(c.left, row, input, now, settings), b = operand(c.right, row, input, now, settings);
		if (a === undefined || b === undefined) return false;
		switch (c.op) {
			case '=': return a === b;
			case '>': return a > b;
			case '<': return a < b;
			case '<=': return a <= b;
		}
	}) ?? true;
}
export function validate(def: DatabaseScenario) {
	const slot = (id: string) => {
		const s = def.slots.find(s => s.id === id);
		if (!s?.options.length) throw new Error('Unknown or empty slot ' + id);
		return s;
	};
	const options = (ref: string) => ref.startsWith('$') ? slot(ref.slice(1)).options.map(o => o[0]) : [ref];
	const type = (fields: Fields, key: string) => {
		if (!Object.hasOwn(fields, key)) throw new Error('Unknown field ' + key);
		return fields[key];
	};
	const compatible = (a: string, b: string) => { if (a !== b) throw new Error('Incompatible fields: ' + a + ' and ' + b); };
	const operandType = (ref: Operand) => {
		if (typeof ref === 'object') return typeof ref.literal;
		if (typeof ref !== 'string') return typeof ref;
		if (ref === 'clock') return 'number';
		const [source, name] = ref.split('.');
		const schema = source === 'row' ? def.fields : def.request;
		const names = options(name);
		const t = type(schema, names[0]);
		for (const n of names) compatible(t, type(schema, n));
		return t;
	};
	type(def.fields, def.idField);
	if (def.bids) {
		const b = def.bids;
		if (def.operations[b.operation]?.kind !== 'write') throw new Error('Expected an offer write');
		compatible(type(def.request, b.bidder), type(def.fields, b.winner));
		compatible(type(def.request, b.amount), 'number');
		compatible(type(def.fields, b.highBid), 'number');
		compatible(type(def.fields, b.closesAt), 'number');
		if (!slot(b.closing[0]).options.some(([key]) => key === b.closing[1])) throw new Error('Unknown closing option');
	}
	for (const group of options(def.group ?? def.idField)) type(def.fields, group);
	for (const item of def.order ?? []) type(def.fields, item.field);
	if (def.orderedSlot) slot(def.orderedSlot);
	for (const rule of Object.values(def.operations)) {
		if (rule.kind === 'page') {
			compatible(type(def.fields, rule.group), type(def.request, rule.group));
			type(def.request, rule.session);
			for (const key of rule.order) type(def.fields, key.field);
			for (const [cursor] of slot(rule.cursorSlot).options)
				if (!Number.isInteger(+cursor) || +cursor < 1 || +cursor > rule.order.length) throw new Error('Invalid cursor');
			continue;
		}
		for (const key of options(rule.key)) compatible(type(def.fields, def.idField), type(def.request, key));
		for (const [key, ref] of Object.entries(rule.set)) compatible(type(def.fields, key), operandType(ref));
		for (const c of rule.when ?? []) {
			compatible(operandType(c.left), operandType(c.right));
			if (c.when && !slot(c.when[0]).options.some(o => o[0] === c.when![1])) throw new Error('Unknown condition option');
		}
		if (rule.result) type(def.fields, rule.result);
		for (const ref of rule.match ?? []) for (const key of options(ref)) compatible(type(def.fields, key), type(def.request, key));
		if (rule.queueSlot && slot(rule.queueSlot).options.some(([v]) => !['perKey','single','none'].includes(v) && !(v.startsWith('field:') && Object.hasOwn(def.request, v.slice(6))))) throw new Error('Unknown queue');
		if (rule.timing && slot(rule.timing).options.some(([v]) => !['read','commit','perKey','single'].includes(v)))
			throw new Error('Unknown write timing');
	}
	for (const wave of def.waves) {
		for (const row of wave.initial) for (const [key, t] of Object.entries(def.fields)) compatible(t, typeof row[key]);
		for (const arrival of wave.arrivals) {
			const rule = def.operations[arrival.op];
			if (!rule) throw new Error('Unknown operation ' + arrival.op);
			for (const [key, value] of Object.entries(arrival.input)) compatible(type(def.request, key), typeof value);
			const required = new Set<string>();
			if (rule.kind === 'page') { required.add(rule.session); required.add(rule.group); }
			else {
				for (const key of options(rule.key)) required.add(key);
				for (const ref of rule.match ?? []) for (const key of options(ref)) required.add(key);
				const refs = [...Object.values(rule.set), ...(rule.when ?? []).flatMap(c => [c.left, c.right])];
				for (const ref of refs) if (typeof ref === 'string' && ref.startsWith('request.')) for (const key of options(ref.slice(8))) required.add(key);
			}
			for (const key of required) if (!(key in arrival.input)) throw new Error('Missing request field ' + key);
		}
	}
}
