import { insertKey } from '../../construction/identity';
import { ConfirmationJoin, recordEffect } from '../../game/resources/workflow';
import { PublishedAssets } from '../../game/resources/published-assets';
import type { Batch, StationPlan, Tape, Work } from './line-core';

/** Effects run only as a job leaves a real worker slot. The next attempt sees the same commits. */
export class Effects {
	private readonly inventory = new Set<number>();
	private readonly receipts = new Map<string, Set<string>>();
	private readonly balances = new Map<number, number>();
	private readonly files = new PublishedAssets(false);
	readonly confirmations: ConfirmationJoin;
	private readonly required = new ConfirmationJoin(true, ['Payment', 'Stock']);
	private readonly cleared = new Set<number>();
	private serial = 0;
	constructor(
		private readonly batch: Batch,
		private readonly plan: StationPlan,
		private readonly tape: Tape,
	) {
		this.confirmations = new ConfirmationJoin(plan.durable, plan.fields);
	}

	remember(key: number, field: string, at: number) {
		if (this.required.commit({ key, field })) this.cleared.add(key);
		const release = this.confirmations.commit({ key, field });
		const medium = this.plan.durable ? 'PostgreSQL' : 'RAM';
		this.tape.record(
			at,
			this.plan.durable ? 4 : 0,
			'write',
			key,
			medium + ' · ' + field + ' for #' + key + (release ? ' · release' : ' · held'),
			this.plan.durable ? 0 : undefined,
		);
		return release;
	}

	save(job: Work, at: number, pad: number) {
		if (!job.unavailable) this.inventory.add(job.key);
		const status = job.unavailable ? 'Sold out' : job.operation === 'edit' ? 'New address' : 'Reserved';
		this.tape.record(at, pad, job.unavailable ? 'drop' : 'write', job.key, status + ' · #' + job.key);
		return !job.unavailable;
	}

	send(job: Work, at: number, pad: number) {
		const { key, unavailable } = job;
		const print = job.operation === 'print';
		const ready = this.batch.signals ? this.cleared.has(key) : this.inventory.has(key);
		const reason = unavailable
			? 'Sold out'
			: print
				? 'Old address'
				: this.batch.signals
					? 'Missing confirmation'
					: 'No reservation';
		const onTime = at <= (job.expiry ?? Infinity);
		this.tape.record(
			at,
			0,
			ready && onTime ? 'reply' : 'drop',
			key,
			job.kind + ' #' + key + ' · ' + (!ready ? reason : onTime ? 'Ready' : 'Missed pickup'),
			pad,
		);
		if (!ready) this.tape.count(unavailable ? 'soldOut' : 'early');
		else if (onTime) this.tape.count('correct');
	}

	output(job: Work, at: number, pad: number) {
		const { key, kind } = job;
		const label = kind + ' #' + key;
		const onTime = at <= (job.expiry ?? Infinity);
		if (onTime) this.tape.count(kind === this.batch.priority ? 'priority' : 'other');
		this.tape.record(
			at,
			pad,
			onTime ? 'reply' : 'drop',
			key,
			label + ' · ' + (onTime ? 'Finished' : 'Late') + ' in ' + (at - job.at) + ' ms',
		);
		if (!this.batch.publish) return;
		const cable = pad === 2 ? this.plan.privateA : this.plan.privateB;
		if (!cable) {
			this.tape.record(at, pad, 'drop', key, label + ' · No private route to S3');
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
