import type { Keying, PackageIndex } from '../../game/resources/package-store';
import type { Piece } from '../../game/resources/order';
import { fit as configurePins, socket, type Port } from './fitting';
export { deck as bench } from './fitting';
import type { InsertKey } from '../../construction/identity';
import type { Application, Mark, Fitted, OrderCard, Receipt } from './types';
import type { DispatchPolicy } from '../../game/work-queue';
import type { GridProgram } from '../../game/resources/module-grid';
import { programFor, type Roof } from './roof-program';
import type { UploadFile } from '../../game/upload-service';
import type { FeedLoad } from '../../factory/feed-service';

export type ReadTool = 'empty' | 'filter' | 'clone';

export interface StationPlan {
	balancer?: number;
	routing?: 'round-robin' | 'first' | 'last';
	upstream?: boolean;
	serverA?: boolean;
	serverB?: boolean;
	producer?: GridProgram & Roof;
	brokerCapacity?: number;
	inline?: boolean;
	hostFloors?: number;
	cpuSpeed?: number;
	subscribed?: boolean;
	identity: Keying;
	boxIndex: PackageIndex;
	distribute: readonly number[];
	fetch: readonly number[];
	first: boolean;
	second: boolean;
	third: boolean;
	discipline: DispatchPolicy['discipline'];
	slots: number;
	extra: number;
	reserved: number;
	lend: boolean;
	borrow: boolean;
	privateA: boolean;
	privateB: boolean;
	chain: boolean;
	group: 'request' | 'global' | 'record';
	durable: boolean;
	fields: readonly string[];
	receipt: InsertKey;
	confirm: 'commit' | 'handoff';
	tries: number;
	delay: number;
	validate: boolean;
	/** Shape accepted by a receipt worker. Leave open to pass all cargo. */
	receiptPart?: number;
	expandThrough: number;
	readAbove: number;
	/** Explicit reach filters can also select non-contiguous audiences. */
	copySizes?: readonly number[];
	readSizes?: readonly number[];
	leftReader?: ReadTool;
	rightReader?: ReadTool;
	leftReply?: 'reply' | 'open' | 'peer';
	rightReply?: 'reply' | 'open' | 'peer';
	list: boolean;
	cache: 'none' | 'ttl' | 'invalidate';
	ticket: 'early' | 'queued' | 'done';
	poll: number;
	backoff: boolean;
	update: boolean;
	stream: boolean;
	discard: boolean;
}
const installed: StationPlan = {
	identity: 'revision',
	boxIndex: 'owner',
	distribute: [],
	fetch: [],
	first: true,
	second: true,
	third: true,
	discipline: 'fifo',
	slots: 2,
	extra: 0,
	reserved: 0,
	lend: false,
	borrow: false,
	privateA: false,
	privateB: false,
	chain: false,
	group: 'request',
	durable: false,
	fields: [],
	receipt: 'append',
	confirm: 'commit',
	tries: 1,
	delay: 0,
	validate: true,
	expandThrough: 0,
	readAbove: Infinity,
	list: false,
	cache: 'none',
	ticket: 'queued',
	poll: 500,
	backoff: false,
	update: true,
	stream: false,
	discard: false,
};
export const fit = socket<StationPlan>();
export function configure(card: Application<LineCard>, pins: readonly number[]): StationPlan {
	const plan = configurePins<StationPlan>({ ...installed, ...card.fixed }, card.sockets, pins);
	if (card.roof) plan.producer = { ...card.roof, ...programFor(card.roof, pins) };
	return plan;
}
export interface Work {
	/** One submission is one visit. The same person may request several outputs. */
	customer?: { readonly id: string; readonly name: string };
	/** A successful transformation produces one item from the complete input. */
	product?: Mark['product'];
	/** Foreground work always runs on the app, alongside any attached tool. */
	foreground?: boolean;
	/** Independent request and actual payload. An empty payload requests a clone from storage. */
	box?: { wanted: readonly Piece[]; payload: readonly Piece[]; pick?: Piece };
	/** Customer-facing name. Pickup rules read cargo or an explicit class. */
	kind: string;
	queueClass?: 'express' | 'standard';
	operation: 'produce' | 'reserve' | 'edit' | 'ship' | 'print' | 'credit';
	at: number;
	key: number;
	work: number;
	expiry?: number;
	unavailable?: boolean;
	credit?: {
		buyer: number;
		amount: number;
		valid: boolean;
		fault?: 'before' | 'after';
		offlineUntil?: number;
	};
}
/** Physical production jobs use the stamp on their first piece for pickup priority. */
export function workClass(job: Work) {
	const first = job.box?.payload[0];
	return first ? String(first.part) : job.queueClass ?? job.operation;
}
export interface Signal {
	key: number;
	field: string;
	label: string;
	at: number;
	item?: Piece;
}
export interface Batch {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	host?: { machine: 'blender' | 'celery'; intakeMs: number; cpuRent: number; waiting: number };
	/** A worker pays this processing time for each input on a production job. */
	msPerPiece?: number;
	shelf?: readonly Piece[];
	saved?: readonly { key: number; item: Piece }[];
	mode: 'jobs';
	duration: number;
	work: readonly Work[];
	priority?: string;
	lease: number;
	base?: number;
	incident?: { start: number; end: number };
	publish?: boolean;
	/** The customer requires these fields. The player's gate may wait for a different subset. */
	signals?: { required: readonly string[]; writeMs: number; arrivals: readonly Signal[] };
	restart?: number;
}
export interface Upload {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	mode: 'ingest';
	/** Payload and requested chunks per upload. The service stages 2 MiB per piece. */
	boxes?: readonly { wanted: readonly Piece[]; payload: readonly Piece[] }[];
	files: UploadFile[];
	clients: number;
	duration: number;
	due: number;
}
export interface Feed {
	mode: 'projection';
	/** At most one lookup of each source per request, even with duplicate tools. */
	firstReader?: 'filter' | 'clone';
	chainFault?: { output: number; reason: string };
	readers?: Partial<Record<Exclude<ReadTool, 'empty'>, { output: number; connected: boolean }>>;
	stock?: readonly string[];
	/** Show the input envelope and the actual pieces pulled from the saved box. */
	orders?: boolean;
	load: FeedLoad;
	duration: number;
}
export type Metric =
	| 'confirmed'
	| 'priority'
	| 'other'
	| 'quickRate'
	| 'lease'
	| 'published'
	| 'early'
	| 'soldOut'
	| 'correct'
	| 'settled'
	| 'duplicate'
	| 'quarantine'
	| 'invalid'
	| 'lost'
	| 'onTime'
	| 'writes'
	| 'longest'
	| 'pending'
	| 'ids'
	| 'ready'
	| 'seen'
	| 'memory'
	| 'orphan'
	| 'partial';
export type Goal = readonly [Metric, string, number, boolean?, string?];
export interface LineCard extends OrderCard {
	roof?: Roof;
	sockets: readonly Port<StationPlan>[];
	fixed?: Partial<StationPlan>;
	load: Batch | Upload | Feed;
	goals: readonly Goal[];
}

/** Collect only observations. Targets are never passed to the operation scheduling work. */
export class Tape {
	program?: Receipt['program'];
	clients?: Receipt['clients'];
	readonly marks: Mark[] = [];
	private readonly samples = new Map<Metric, Mark>();
	review?: Receipt['review'];
	fitted?: Fitted[];
	readonly values: Partial<Record<Metric, number>> = {};
	constructor(readonly duration: number) {}
	count(field: Metric, amount = 1) {
		this.values[field] = (this.values[field] ?? 0) + amount;
	}
	/** Jobs can be recorded out of time order. Resolve each sample after sorting. */
	sample(metric: Metric, mark: Mark) {
		const previous = this.samples.get(metric);
		if (!previous || mark.at < previous.at) this.samples.set(metric, mark);
	}
	record(at: number, pad: number, op: Mark['op'], key: number, text: string, from?: number, until?: number) {
		if (at > this.duration) return;
		const mark: Mark = {
			at,
			pad,
			op,
			key,
			text,
			from,
			until: until !== undefined && until > at ? Math.min(this.duration, until) : undefined,
		};
		this.marks.push(mark);
		return mark;
	}
	receipt(goals: readonly Goal[]): Receipt {
		return {
			...(this.program && { program: this.program }),
			duration: this.duration,
			clients: this.clients,
			fitted: this.fitted,
			review: this.review,
			marks: this.marks.sort((a, b) => a.at - b.at),
			checks: goals.map(([metric, name, target, max, unit]) => ({
				name,
				value: this.values[metric] ?? 0,
				...(this.samples.has(metric) && { focus: this.marks.indexOf(this.samples.get(metric)!) }),
				target,
				max,
				unit,
			})),
		};
	}
}
