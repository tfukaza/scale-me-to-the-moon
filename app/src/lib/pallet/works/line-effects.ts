import { insertKey } from '../../construction/identity';
import { ConfirmationJoin, recordEffect } from '../../game/resources/workflow';
import { PublishedAssets } from '../../game/resources/published-assets';
import { PieceBins } from '../../game/resources/piece-bins';
import { inspectOrder, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import type { Mark } from './types';
import { messageHopMs } from '../../game/traffic';
import { workClass, type Batch, type Signal, type StationPlan, type Tape, type Work } from './line-core';

export const ms = (duration: number) => Math.round(duration * 100) / 100;

/** Effects run only as a job leaves a real worker slot. The next attempt sees the same commits. */
export class Effects {
	private readonly inputs = new Map<Work, RequestSlip>();
	private readonly inventory = new Set<number>();
	private readonly receipts = new Map<string, Set<string>>();
	private readonly posted = new Map<number, Piece[]>();
	private readonly original = new Map<string, readonly Piece[]>();
	private readonly balances = new Map<number, number>();
	private readonly shardMisses = new Map<Work, number>();
	private readonly files = new PublishedAssets(false);
	private readonly confirmations?: ConfirmationJoin;
	private readonly shelf = new PieceBins<Piece['key']>();
	private readonly boxes = new PieceBins<number>();
	private readonly latest = new Map<number, Mark>();
	private readonly prior = new Map<number, Mark>();
	private readonly shared = new PieceBins<string>();
	private readonly required?: ConfirmationJoin;
	private readonly cleared = new Set<number>();
	private serial = 0;
	constructor(
		private readonly batch: Batch,
		private readonly plan: StationPlan,
		private readonly tape: Tape,
	) {
		if (batch.signals) {
			this.required = new ConfirmationJoin(true, batch.signals.required);
			if (plan.fields.length) this.confirmations = new ConfirmationJoin(plan.durable, plan.fields);
		}
		for (const item of batch.shelf ?? []) this.shelf.put(item.key, item);
		for (const { key, item } of batch.saved ?? []) this.boxes.put(key, item);
	}

	/** The intake, broker and worker all refer to the same original.
	 * Separate jobs may reuse a key, so never join them by key alone. */
	inputFor(job: Work) {
		if ((!job.product && !this.plan.producer) || !job.box) return;
		const known = this.inputs.get(job);
		if (known) return known;
		const slip: RequestSlip = {
			...requestSlip(job.at, 'Create', 'Package', String(job.key), job.box.payload),
			...(this.plan.producer && job.operation === 'produce' && {
				rendition: { media: this.batch.publish === undefined ? 'model' : 'film' },
			}),
		};
		this.inputs.set(job, slip);
		return slip;
	}

	restart(at: number) {
		this.prior.clear();
		for (const [key, entry] of this.latest) this.prior.set(key, entry);
		this.confirmations?.restart();
		if (!this.plan.durable) {
			this.boxes.clear();
			this.latest.clear();
		}
		const mark = this.tape.record(
			at,
			0,
			'off',
			0,
			this.plan.durable ? 'Restart · Saved rows survive' : 'Restart · RAM cleared',
		);
		if (mark && this.prior.size) {
			const snapshot = (entries: Map<number, Mark>) => {
				const parts = Array.from(entries.values()).flatMap((entry) => entry.order?.actual ?? []);
				return inspectOrder(parts, parts).order;
			};
			mark.stage = 'Ledger';
			mark.input = {
				label: 'Before restart',
				text: 'All recorded receipts before restart',
				order: snapshot(this.prior),
			};
			mark.order = snapshot(this.latest);
		}
	}

	arrive({ key, label, item }: Signal, at: number) {
		const mark = this.tape.record(at, 0, 'read', key, label + ' arrived · #' + key);
		if (item && mark) {
			mark.stage = 'Incoming';
			mark.request = requestSlip(at, 'Create', 'Receipt', key + ' · ' + label, [item]);
			mark.order = mark.request.order;
		}
	}

	/** Each receipt is an immutable observation. Stepping back must never
	 * borrow a later confirmation or the previous customer's shipment. */
	private trace(job: Work, mark: Mark, result: ReturnType<typeof inspectOrder>) {
		const { at, key, box } = job;
		if (!box) return;
		Object.assign(mark, result);
		const read = job.operation === 'print' || job.foreground;
		const address = box.pick
			? key + ' · reserve ' + box.pick.key
			: this.batch.signals
				? key + ' · awaiting receipts'
				: String(key);
		mark.request = this.inputFor(job) ?? requestSlip(
			at, read ? 'Read' : 'Create', 'Package', address, job.foreground ? [] : box.payload,
		);
		const before = this.prior.get(key);
		const entry = before ?? this.latest.get(key);
		if (entry?.order) {
			mark.input = {
				label: before ? 'Before restart' : 'Last save',
				text: entry.at + ' ms · ' + entry.text,
				order: entry.order,
			};
			if (before && !this.tape.review) this.tape.review = { box: mark };
		}
	}

	productionMiss(job: Work, mark: Mark) {
		if (workClass(job) === this.batch.priority) {
			this.tape.sample('priority', mark);
			this.tape.sample('quickRate', mark);
		} else this.tape.sample('other', mark);
	}

	unfinished(job: Work, pad: number, remaining?: number) {
		if (!job.box) return;
		const state =
			remaining === undefined
				? 'still queued at close · waited ' + (this.batch.duration - job.at) + ' ms'
				: 'still processing at close · ' + ms(remaining) + ' ms left';
		const text = job.kind + ' #' + job.key + ' · ' + state;
		const m = this.tape.record(this.batch.duration, pad, 'work', job.key, text);
		if (m) {
			m.completesService = true;
			m.stage = remaining === undefined ? 'Queued' : 'Processing';
			this.trace(job, m, inspectOrder(job.box.wanted, []));
			this.productionMiss(job, m);
		}
	}

	blocked(job: Work, at: number, reason: 'full' | 'offline' | 'interrupted' = 'offline') {
		const text = this.batch.host
			? job.kind + ' #' + job.key + (reason === 'full' ? ' · Server platform intake full' : ' · host offline')
			: 'Upload #' + job.key + ' never reached the queue';
		const mark = this.tape.record(at, 0, 'drop', job.key, text);
		if (mark && this.batch.host) {
			if (reason === 'full') mark.bufferFull = 'intake';
			else mark.loss = { kind: reason, at, from: 0 };
			this.productionMiss(job, mark);
		}
		if (!mark || !job.box) return;
		// The public outage kept this request outside the broker. There is
		// no worker output or late delivery to count.
		mark.stage = 'Blocked';
		mark.request = this.inputFor(job) ?? requestSlip(
			job.at, job.foreground ? 'Read' : 'Create', 'Package', String(job.key), job.foreground ? [] : job.box.payload,
		);
		mark.order = inspectOrder([], []).order;
	}

	pending(job: Work) {
		if (!job.box) return;
		const contents = this.boxes.clone(job.key);
		const result = inspectOrder(job.box.wanted, contents, this.batch.duration, job.expiry);
		const missing = result.order.wells.find((w) => !w.fits)?.wanted;
		const signal = this.batch.signals?.arrivals.find((s) => s.key === job.key && s.item?.part === missing?.part);
		const reason = (signal?.label ?? 'Receipt') + ' missing at close';
		const mark = this.tape.record(this.batch.duration, 0, 'drop', job.key, 'Held #' + job.key + ' · ' + reason);
		if (mark) {
			mark.stage = 'Held';
			this.trace(job, mark, result);
		}
	}

	remember(signal: Signal, at: number, waiting: boolean) {
		const { key, field, label, item, at: sent } = signal;
		if (item) this.boxes.put(key, item);
		else if (this.required?.commit({ key, field })) this.cleared.add(key);
		const release = this.confirmations?.commit({ key, field }) && waiting;
		const status = !this.confirmations
			? 'skipped gate'
			: !waiting
				? 'already released'
				: release
					? 'release'
					: 'held';
		const medium = this.plan.durable ? 'PostgreSQL' : 'Server platform RAM';
		const mark = this.tape.record(
			at,
			this.plan.durable ? 4 : 0,
			'write',
			key,
			medium + ' · ' + label + ' for #' + key + ' · ' + status,
			this.plan.durable ? 0 : undefined,
		);
		if (item && mark) {
			const contents = this.boxes.clone(key);
			mark.stage = 'Ledger';
			mark.request = requestSlip(sent, 'Create', 'Receipt', key + ' · ' + label, [item]);
			mark.order = inspectOrder(contents, contents).order;
			this.latest.set(key, mark);
		}
		return release;
	}

	save(job: Work, at: number, pad: number) {
		if (job.box) {
			const edit = job.operation === 'edit';
			const pick = job.box.pick;
			const item = edit ? job.box.payload[0] : pick && this.shelf.take(pick.key, pick.part);
			if (item) this.boxes.put(job.key, item);
			const status = !item ? 'Shelf empty' : edit ? 'Saved revision ' + item.revision : 'Reserved';
			const mark = this.tape.record(at, pad, item ? 'write' : 'drop', job.key, status + ' · #' + job.key);
			if (item && mark) {
				mark.stage = 'Stored';
				mark.request = requestSlip(
					job.at,
					edit ? 'Update' : 'Create',
					'Package',
					String(job.key),
					job.box.payload,
				);
				mark.order = inspectOrder([item], [item]).order;
				this.latest.set(job.key, mark);
			}
			return !!item;
		}
		if (!job.unavailable) this.inventory.add(job.key);
		const status = job.unavailable ? 'Sold out' : job.operation === 'edit' ? 'New address' : 'Reserved';
		this.tape.record(at, pad, job.unavailable ? 'drop' : 'write', job.key, status + ' · #' + job.key);
		return !job.unavailable;
	}

	send(job: Work, at: number, pad: number) {
		const { key, unavailable } = job;
		const print = job.operation === 'print';
		// Moving reserved stock consumes the contents. Reading an edit or a receipt clones it.
		const result =
			job.box &&
			inspectOrder(
				job.box.wanted,
				print || this.batch.signals ? this.boxes.clone(key) : this.boxes.takeBox(key),
				at,
				job.expiry,
			);
		const ready = result?.slip.complete ?? (this.batch.signals ? this.cleared.has(key) : this.inventory.has(key));
		const reason = unavailable
			? 'Sold out'
			: print
				? job.box
					? 'Old revision'
					: 'Old address'
				: this.batch.signals
					? 'Missing confirmation'
					: 'No reservation';
		const onTime = at <= (job.expiry ?? Infinity);
		const mark = this.tape.record(
			at,
			0,
			ready && onTime ? 'reply' : 'drop',
			key,
			job.kind + ' #' + key + ' · ' + (!ready ? reason : onTime ? 'Ready' : 'Missed pickup'),
			pad,
		);
		if (mark && result) this.trace(job, mark, result);
		if (!ready) this.tape.count(unavailable ? 'soldOut' : 'early');
		else if (onTime) this.tape.count('correct');
	}

	output(
		job: Work,
		started: number,
		at: number,
		pad: number,
		schedule: (at: number, run: (time: number) => void) => void,
		cpu?: number,
	) {
		const { key, kind } = job;
		const label = kind + ' #' + key;
		const encoder = pad === 2 ? 'A' : 'B';
		const box = job.box;
		const result = box && inspectOrder(box.wanted, box.payload, at - job.at, (job.expiry ?? Infinity) - job.at);
		const correct = result?.slip.complete ?? true;
		const onTime = at <= (job.expiry ?? Infinity);
		if (correct && onTime) this.tape.count(workClass(job) === this.batch.priority ? 'priority' : 'other');
		const output = this.tape.record(
			at,
			pad,
			correct && (onTime || !!result) ? 'reply' : 'drop',
			key,
			label + ' · ' + (!correct ? 'Wrong parts' : onTime ? 'Finished' : 'Late') + ' in ' + ms(at - job.at) + ' ms',
		);
		if (output && result) {
			this.trace(job, output, result);
			if (correct && job.product) {
				output.product = job.product;
				if (cpu !== undefined) output.cpu = cpu;
			}
			const intake = this.batch.host || this.plan.producer;
			if (intake) output.roundTripMs = at - job.at;
			const wait = started - job.at;
			const work = at - started;
			const timing = ms(wait) + (intake ? ' ms before service + ' : ' ms queued + ') + ms(work) + ' ms work';
			output.text += ' · ' + timing;
			if (!correct || !onTime) this.productionMiss(job, output);
			if (correct && !onTime) {
				// Blame the queue only when a free slot at arrival would have met the deadline.
				const queued = job.at + work <= (job.expiry ?? Infinity);
				output.diagnosis = { pad: queued && pad !== 0 ? 1 : pad, summary: label + ' · ' + timing };
			}
			if (this.batch.publish !== undefined) {
				output.stage = 'Encoded';
				output.product = 'encoded';
				output.text += ' · Encoder ' + encoder;
			} else if (this.plan.discipline === 'fifo') output.stage = 'Result';
		}
		if (!this.batch.publish) return;
		const cable = pad === 2 ? this.plan.privateA : this.plan.privateB;
		const local = result && { label: 'Local copy', text: at + ' ms · ' + output?.text, order: result.order };
		if (!cable) {
			const missed = this.tape.record(
				at,
				pad,
				'drop',
				key,
				label + (box ? ' · Local on ' + encoder : '') + ' · No private route to S3',
			);
			if (missed && box) {
				this.trace(job, missed, inspectOrder(box.wanted, []));
				missed.stage = 'Blocked';
				missed.input = local;
				this.tape.sample('published', missed);
			}
			return;
		}
		if (box) {
			const path = key + '/' + workClass(job);
			schedule(at + messageHopMs, (time) => {
				for (const item of box.payload) this.shared.put(path, item);
				const copy = inspectOrder(box.wanted, this.shared.clone(path), time, job.expiry);
				// An on-time local copy may miss the deadline on its last hop.
				// Keep the S3 observation distinct from the encode verdict.
				const { complete, late, lateByMs } = copy.slip;
				const caption = label + ' · Stored in S3' + (complete ? '' : ' · Wrong parts') +
					(lateByMs ? ' · ' + (lateByMs < 0.01 ? '<0.01' : ms(lateByMs)) + ' ms late' : '');
				const mark = this.tape.record(time, 4, 'write', key, caption, pad);
				if (mark) {
					this.trace(job, mark, copy);
					mark.stage = 'Stored';
					mark.product = 'encoded';
					mark.input = local;
					mark.deliverySummary = caption;
					if (!complete || late) this.tape.sample('published', mark);
					this.tape.review = { box: mark };
				}
				if (complete && !late) this.tape.count('published');
			});
			return;
		}
		this.files.publish(label, 1);
		this.tape.record(at, 4, 'write', key, 'Published ' + label + ' to S3', pad);
		if (this.files.read(label) === 1) this.tape.count('published');
	}

	/** The incoming stamp, the row that blocked a duplicate, and the actual
	 * balance can all refer to different orders when a key is too broad. */
	receipt(job: Work, mark: Mark, prior?: readonly Piece[]) {
		if (!job.box || !job.credit) return;
		const { key, at, box, credit } = job;
		const contents = this.posted.get(key) ?? [];
		const inspection = inspectOrder(box.wanted, contents.slice());
		if (mark.op === 'wait') {
			mark.order = inspectOrder(box.payload, box.payload).order;
			mark.stage = 'Queued';
		} else {
			Object.assign(mark, inspection);
			mark.stage = 'Ledger';
		}
		mark.request = requestSlip(at, 'Create', 'Receipt', 'Order ' + key + ' · crew ' + credit.buyer, box.payload);
		if (prior) {
			mark.input = {
				label: 'Existing row',
				text: 'Previously credited order #' + prior[0]?.key,
				order: inspectOrder(prior, prior).order,
			};
			if (prior[0]?.key === key && !this.tape.review)
				this.tape.review = { box: mark, onlyHere: true, note: 'Same order redelivered · one committed credit' };
		}
		return inspection.slip.complete;
	}

	/** Returns why the delivery failed. A duplicate-safe write may still need a new ACK. */
	credit(job: Work, at: number, pad: number, attempt: number) {
		const c = job.credit!;
		const item = job.box?.payload[0];
		if (job.box) {
			const match = job.box.payload.length === 1 && item?.part === this.plan.receiptPart && item?.key === job.key;
			if (this.plan.receiptPart !== undefined && !match) return 'Stamp rejected';
		} else if (this.plan.validate && !c.valid) return 'Malformed order';
		if (at < (c.offlineUntil ?? 0)) {
			this.shardMisses.set(job, at);
			return 'Shard unavailable';
		}
		if (attempt === 1 && c.fault === 'before') return 'Crashed before insert';
		const id = insertKey(this.plan.receipt, job.key, c.buyer, c.buyer, ++this.serial);
		const prior = this.original.get(id);
		const reused = recordEffect(this.receipts, 'balance', id, true) === 'reused';
		const previous = this.balances.get(job.key) ?? 0;
		if (!reused) {
			this.balances.set(job.key, previous + c.amount);
			if (job.box) {
				const deposits = this.posted.get(job.key) ?? [];
				deposits.push(...job.box.payload);
				this.posted.set(job.key, deposits);
				this.original.set(id, job.box.payload);
			}
			if (previous) this.tape.count('duplicate');
			if (!c.valid || (job.box && !inspectOrder(job.box.wanted, job.box.payload).slip.complete))
				this.tape.count('invalid');
		}
		const amount = this.balances.get(job.key) ?? 0;
		const lost = attempt === 1 && c.fault === 'after' && this.plan.confirm === 'commit';
		const other = prior?.[0]?.key;
		// Reusing another order's receipt suppresses a valid credit. Show
		// that collision separately from a safe replay of the same order.
		const detail = reused
			? other !== undefined && other !== job.key
				? 'Buyer ' + c.buyer + ' matched #' + other + ' · ' + amount
				: 'Already credited · ' + amount
			: previous
				? 'Duplicate credit · ' + previous + ' → ' + amount
				: 'Saved ' + amount;
		const entry = this.tape.record(
			at,
			4,
			reused ? 'read' : 'write',
			job.key,
			'#' + job.key + ' · ' + detail + ' points' + (lost ? ' · ACK lost' : ''),
			pad,
		);
		// Orders with the same carton color still occupy distinct ledger rows.
		if (entry && job.box) entry.stockKey = typeof other === 'number' ? other : job.key;
		const complete = entry && this.receipt(job, entry, prior);
		if (lost) return 'Saved but ACK lost';
		if (c.valid && amount === c.amount && complete !== false) {
			this.tape.count('settled');
			// A recovered write takes precedence over an unrelated repeat ACK.
			const missedAt = this.shardMisses.get(job);
			if (entry && complete && !reused && missedAt !== undefined)
				this.tape.review = {
					box: entry,
					onlyHere: true,
					note: 'Shard unavailable at ' + ms(missedAt) + ' ms · saved on try ' + attempt,
				};
		}
		return undefined;
	}
}
