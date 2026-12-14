import { groupKey } from '../game/resources/workflow';
/** The producer supplies a business key independently of each delivery ID. */
export function deliveryGroup(policy: string, order: number, task: number) {
	return groupKey(policy === 'Order ID' ? 'record' : policy === 'One group' ? 'global' : 'request', order, task, 0);
}

export interface Confirmation {
	at: number;
	key: number;
	field: 'Payment' | 'Stock';
}

