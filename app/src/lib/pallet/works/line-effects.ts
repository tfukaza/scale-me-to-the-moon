import { insertKey } from '../../construction/identity';
import { ConfirmationJoin, recordEffect } from '../../game/resources/workflow';
import { PublishedAssets } from '../../game/resources/published-assets';
import { PieceBins } from '../../game/resources/piece-bins';
import { inspectOrder, type Piece } from '../../game/resources/order';
import { messageHopMs } from '../../game/traffic';
import { workClass, type Batch, type StationPlan, type Tape, type Work } from './line-core';

/** Effects run only as a job leaves a real worker slot. The next attempt sees the same commits. */
export class Effects {
	private readonly inventory = new Set<number>();
	private readonly receipts = new Map<string, Set<string>>();
	private readonly balances = new Map<number, number>();
	private readonly files = new PublishedAssets(false);
	private readonly confirmations?: ConfirmationJoin;
	private readonly shelf = new PieceBins<Piece['key']>();
	private readonly boxes = new PieceBins<number>();
	private readonly shared = new PieceBins<string>();
	private readonly required = new ConfirmationJoin(true, ['Payment', 'Stock']);
	private readonly cleared = new Set<number>();
	private serial = 0;
	constructor(
		private readonly batch: Batch,
		private readonly plan: StationPlan,
		private readonly tape: Tape,
	) {
		if (plan.fields.length) this.confirmations = new ConfirmationJoin(plan.durable, plan.fields);
		for (const item of batch.shelf ?? []) this.shelf.put(item.key, item);
		for (const { key, item } of batch.saved ?? []) this.boxes.put(key, item);
	}

	restart() {
		this.confirmations?.restart();
		if (!this.plan.durable) this.boxes.clear();
	}

	unfinished(job: Work, pad: number, remaining: number) {
		if (!job.box) return;
		const text = job.kind + ' #' + job.key + ' · still processing at close · ' + remaining + ' ms left';
		const m = this.tape.record(this.batch.duration, pad, 'drop', job.key, text);
		if (m) Object.assign(m, inspectOrder(job.box.wanted, []));
	}

	pending(job: Work) {
		if (!job.box) return;
		const contents = this.boxes.clone(job.key);
		const result = inspectOrder(job.box.wanted, contents, this.batch.duration, job.expiry);
		const missing = result.order.wells.find((w) => !w.fits)?.wanted;
		const signal = this.batch.signals?.find((s) => s.key === job.key && s.item?.part === missing?.part);
		const reason = (signal?.field ?? 'Receipt') + ' missing at close';
		const mark = this.tape.record(this.batch.duration, 0, 'drop', job.key, 'Held #' + job.key + ' · ' + reason);
		if (mark) Object.assign(mark, result);
	}

	remember(key: number, field: string, at: number, item?: Piece) {
		if (item) this.boxes.put(key, item);
		else if (this.required.commit({ key, field })) this.cleared.add(key);
		const release = this.confirmations?.commit({ key, field });
		const medium = this.plan.durable ? 'PostgreSQL' : 'RAM';
		this.tape.record(
			at,
			this.plan.durable ? 4 : 0,
			'write',
			key,
			medium +
				' · ' +
				field +
				' for #' +
				key +
				(release ? ' · release' : this.confirmations ? ' · held' : ' · skipped gate'),
			this.plan.durable ? 0 : undefined,
		);
		return release;
	}

	save(job: Work, at: number, pad: number) {
		if (job.box) {
			const edit = job.operation === 'edit';
			const request = job.box.wanted[0];
			const item = edit ? job.box.payload[0] : this.shelf.take(request.key, request.part);
			if (item) this.boxes.put(job.key, item);
			const status = !item ? 'Shelf empty' : edit ? 'Saved revision ' + item.revision : 'Reserved';
			this.tape.record(at, pad, item ? 'write' : 'drop', job.key, status + ' · #' + job.key);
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
		if (mark && result) Object.assign(mark, result);
		if (!ready) this.tape.count(unavailable ? 'soldOut' : 'early');
		else if (onTime) this.tape.count('correct');
	}

	output(job: Work, at: number, pad: number, schedule: (at: number, run: (time: number) => void) => void) {
		const { key, kind } = job;
		const label = kind + ' #' + key;
		const box = job.box;
		const result = box && inspectOrder(box.wanted, box.payload, at - job.at, (job.expiry ?? Infinity) - job.at);
		const correct = result?.slip.complete ?? true;
		const onTime = at <= (job.expiry ?? Infinity);
		if (correct && onTime) this.tape.count(workClass(job) === this.batch.priority ? 'priority' : 'other');
		const output = this.tape.record(
			at,
			pad,
			correct && onTime ? 'reply' : 'drop',
			key,
			label + ' · ' + (!correct ? 'Wrong parts' : onTime ? 'Finished' : 'Late') + ' in ' + (at - job.at) + ' ms',
		);
		if (output && result) Object.assign(output, result);
		if (!this.batch.publish) return;
		const cable = pad === 2 ? this.plan.privateA : this.plan.privateB;
		if (!cable) {
			const missed = this.tape.record(at, pad, 'drop', key, label + ' · No private route to S3');
			if (missed && box) Object.assign(missed, inspectOrder(box.wanted, []));
			return;
		}
		if (box) {
			const path = key + '/' + workClass(job);
			schedule(at + messageHopMs, (time) => {
				for (const item of box.payload) this.shared.put(path, item);
				const copy = inspectOrder(box.wanted, this.shared.clone(path), time, job.expiry);
				const mark = this.tape.record(time, 4, 'write', key, 'Published ' + label + ' to S3', pad);
				if (mark) Object.assign(mark, copy);
				if (copy.slip.complete && !copy.slip.late) this.tape.count('published');
			});
			return;
		}
		this.files.publish(label, 1);
		this.tape.record(at, 4, 'write', key, 'Published ' + label + ' to S3', pad);
		if (this.files.read(label) === 1) this.tape.count('published');
	}

	/** Returns why the delivery failed. A duplicate-safe write may still need a new ACK. */
	credit(job: Work, at: number, pad: number, attempt: number) {
		const c = job.credit!;
		if (this.plan.validate && !c.valid) return 'Malformed order';
		if (at < (c.offlineUntil ?? 0)) return 'Shard unavailable';
		if (attempt === 1 && c.fault === 'before') return 'Crashed before insert';
		const id = insertKey(this.plan.receipt, job.key, c.buyer, c.buyer, ++this.serial);
		const reused = recordEffect(this.receipts, 'balance', id, true) === 'reused';
		if (!reused) {
			const previous = this.balances.get(job.key) ?? 0;
			this.balances.set(job.key, previous + c.amount);
			if (previous) this.tape.count('duplicate');
			if (!c.valid) this.tape.count('invalid');
		}
		const amount = this.balances.get(job.key) ?? 0;
		this.tape.record(
			at,
			4,
			reused ? 'read' : 'write',
			job.key,
			'#' + job.key + ' · ' + (reused ? 'Matched ' : 'Saved ') + id + ' · ' + amount + ' points',
			pad,
		);
		if (attempt === 1 && c.fault === 'after' && this.plan.confirm === 'commit') return 'Saved but ACK lost';
		if (c.valid && amount === c.amount) this.tape.count('settled');
		return undefined;
	}
}
