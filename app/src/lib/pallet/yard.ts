import type { Fault } from '../construction/kit';
import { Receipt } from './receipts';
// Fixed costs of staging a tray, serialization, and reception. Only the middle
// four milliseconds of each send belong to the fiber, regardless of placement.
export type Side = 0 | 1;

export interface Item {
	code?: string;
	kitPart?: number;
	cargo?: string;
	key: number;
	version: number;
	expires?: number;
}
export interface Order extends Item {
	at: number;
	write?: boolean;
	editor?: boolean;
	urgent?: boolean;
	limit: number;
	min?: number;
	group?: number;
	fault?: Fault;
}

export type Leg = 'arrive' | 'sort' | 'forward' | 'wait' | 'service' | 'return' | 'miss' | 'fill' | 'done';
export interface Tray {
	order: Order;
	id: number;
	side: Side;
	stage: Leg;
	start: number;
	end: number;
	actual: number;
	reason: string;
	turn: number;
	/** Ticket at the front of the other eligible line during a contested dispatch. */
	passed?: number;
	queued: number;
	fetched: boolean;
	dispatched: number;
	droppedAt?: number;
	receipt?: Receipt;
	landing: Side;
}
