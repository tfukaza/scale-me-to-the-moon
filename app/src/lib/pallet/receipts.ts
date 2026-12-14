import type { BrokerRules, Delivery } from '../game/resources/broker';
import { RowStore } from '../game/resources/rows';
import { insertKey, type InsertKey } from '../construction/identity';
import type { Fault } from '../construction/kit';
import type { Order } from './yard';

export interface DeliveryPolicy {
	ack: BrokerRules['ack'];
	die: Exclude<InsertKey, 'pair'>;
}

export interface Parcel extends Delivery {
	order: Order;
}

export class Receipt {
	readonly job: Parcel;
	readonly admittedAt: number;
	ackAt = Infinity;
	failedAt = Infinity;
	retryAt = Infinity;
	committedAt = Infinity;
	matched?: number;
	count = 0;
	constructor(id: number, order: Order, eligible: number) {
		this.admittedAt = eligible;
		this.job = {
			id,
			order,
			eligible,
			key: order.key,
			kind: order.urgent ? 'urgent' : 'regular',
			attempts: 0,
			state: 'waiting',
		};
	}
	interrupted(phase: Fault) {
		return (
			this.job.attempts === 1 && this.job.order.fault === phase && (phase === 'before' || this.ackAt === Infinity)
		);
	}
	get held() {
		return this.ackAt === Infinity && (this.job.state === 'working' || this.job.state === 'waiting');
	}
	outcome() {
		if (this.count > 1) return 'Double credit';
		if (this.matched !== undefined && this.matched !== this.job.id) return 'Blocked by ticket ' + this.matched;
		if (!this.count) return 'No credit';
		if (this.ackAt === Infinity) return 'Unconfirmed';
		return '';
	}
}

type Slip = { key: string; id: number; mark: number; at: number };

// A slip is the effect itself. Its key lives in the indexed store. The
// ordered output lets the printer display only rows that actually committed.
export class ReceiptBook {
	private readonly rows = new RowStore<Slip>({ id: 'key', group: 'id', order: [], buckets: 1 });
	readonly slips: Slip[] = [];
	last?: Receipt;
	constructor(readonly policy: DeliveryPolicy) {}
	private key({ job }: Receipt) {
		return insertKey(this.policy.die, job.id, job.order.group ?? job.id, 0, job.id + '/' + job.attempts);
	}
	// The disk serializes its work. Inspect the current key for the lift
	// before it moves, then check at commit as well.
	match(r: Receipt) {
		return this.rows.primary.get(this.key(r))?.id;
	}
	commit(r: Receipt, at: number) {
		this.last = r;
		r.committedAt = at;
		const slip = { key: this.key(r), id: r.job.id, mark: r.job.order.key, at };
		r.matched = this.rows.insertIfAbsent(slip)?.id;
		if (r.matched !== undefined) return false;
		this.slips.push(slip);
		r.count++;
		return true;
	}
}
