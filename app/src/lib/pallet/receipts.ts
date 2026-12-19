import type { Delivery } from '../game/resources/broker';
import type { Fault } from '../construction/kit';
import type { Order } from './yard';

interface Parcel extends Delivery {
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

// A slip is the effect itself. Its key lives in the indexed store. The
// ordered output lets the printer display only rows that actually committed.
