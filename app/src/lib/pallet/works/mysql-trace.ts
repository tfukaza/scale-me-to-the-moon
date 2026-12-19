import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

export interface Claim {
	readonly stock: NonNullable<Mark['stock']>;
	readonly buyer: number;
	readonly start: number;
	readonly commit: number;
	readonly end: number;
	readonly sideGuide: boolean;
}

class Window {
	readonly visits: Claim[] = [];
	held?: Claim;
	leaving?: Claim;
	replaced?: Claim;
	exchange = 1;
	sold = false;
	soldAt = Infinity;
	departure = 0;
	recoil = 0;
	readonly active: Claim[] = [];
	stroke = 0;

	seek(now: number, screen: number, pace: ReplayScale) {
		this.held = this.leaving = this.replaced = undefined;
		this.exchange = 1;
		this.sold = false;
		this.soldAt = Infinity;
		this.departure = this.recoil = this.active.length = this.stroke = 0;
		for (const visit of this.visits) {
			const { stock, commit, start, end } = visit;
			if (start > screen) break;
			if (now < commit) {
				this.active.push(visit);
				this.stroke = Math.max(this.stroke, (screen - start) / (end - start));
			} else if (!stock.accepted) {
				const age = screen - end;
				if (age < 400) {
					this.active.push(visit);
					this.recoil = 1 - age / 400;
				}
			} else {
				this.sold = stock.sold;
				if (stock.sold) this.soldAt = end;
				if (!stock.sold) {
					// A committed replacement shares the lift with the prior
					// carton. Clear the old seat before raising the new one.
					const age = screen - end;
					this.replaced = this.held && this.held.stock.expiry > commit && age < 340 ? this.held : undefined;
					this.exchange = this.replaced ? age / 340 : 1;
					this.held = visit;
				}
				this.stroke = Math.max(this.stroke, 1 - (screen - end) / 300);
			}
		}
		// Expiry opens this row's latch even when nobody has made another
		// request. A refused claim never dislodges an existing ticket.
		if (this.held && (this.sold || now >= this.held.stock.expiry)) {
			const released = Math.min(this.soldAt, pace.screenAt(this.held.stock.expiry));
			this.departure = Math.min(1, (screen - released) / 320);
			if (this.departure < 1) this.leaving = this.held;
			this.held = undefined;
			this.replaced = undefined;
		}
	}
}

/** Two independent windows. Rows and buyers are assigned in arrival
 * order, never resolved from story labels or the sampled customer reply. */
export class MySQLTrace {
	readonly rows: Window[] = [];
	screen = 0;
	constructor(pad: number, marks: readonly Mark[], private readonly pace: ReplayScale) {
		const buyers = new Map<string, number>();
		const slots = new Map<string, Window>();
		for (const { stock, pad: target, at, until } of marks) {
			if (!stock || target !== pad || until === undefined || until <= at) continue;
			let row = slots.get(stock.row);
			if (!row) {
				if (this.rows.length === 2) continue;
				row = new Window();
				slots.set(stock.row, row);
				this.rows.push(row);
			}
			if (!buyers.has(stock.buyer)) buyers.set(stock.buyer, buyers.size % 3);
			const sideGuide = stock.action === 'pickup' || row.visits.some((v) =>
				v.commit > at || (v.stock.accepted && v.stock.expiry > at));
			row.visits.push({ stock, buyer: buyers.get(stock.buyer)!, sideGuide, start: pace.screenAt(at),
				commit: until, end: pace.screenAt(until) });
		}
	}
	seek(now: number) {
		this.screen = this.pace.screenAt(now);
		for (const row of this.rows) row.seek(now, this.screen, this.pace);
	}
}
