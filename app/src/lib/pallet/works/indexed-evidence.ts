import type { IndexedCard } from './indexed-orders';
import type { Mark, Receipt } from './types';

/** The same ID may be in flight many times. Only the order key joins a
 * delivery to its own wait. A page has several concurrent disk reservations. */
export function reviewIndexed(receipt: Receipt, orders: IndexedCard['orders']) {
	const waits = new Map<number, Mark>();
	const edits = new Map<number, number>();
	let refreshed: Mark | undefined;
	for (const m of receipt.marks) {
		const order = orders[m.key];
		if (m.op === 'wait' && m.waitingFor === 'read' && 'id' in order) waits.set(m.key, m);
		if (m.op !== 'reply' || m.pad !== 0 || !m.slip || !m.order) continue;
		if ('row' in order && order.operation === 'Update' && m.slip.complete) edits.set(order.row.id, m.at);
		if (!('id' in order)) continue;
		const actual = m.order.actual[0];
		const wanted = m.order.wanted[0];
		const id = 'ID ' + order.id;
		if (actual?.via === 'cache') {
			if (!m.slip.complete && wanted && actual.revision < wanted.revision) {
				m.diagnosis = {
					pad: 3,
					summary: id + ' · Redis v' + actual.revision + ' · need v' + wanted.revision,
				};
			}
			// The first timely hit after a confirmed edit shows that the
			// replacement can be reused. A cold miss alone cannot prove this.
			const edited = edits.get(order.id);
			if (edited !== undefined && order.at >= edited && m.slip.complete && !m.slip.late) refreshed ??= m;
			continue;
		}
		const wait = waits.get(m.key);
		if (!m.slip.complete || !m.slip.lateByMs || !wait?.until) continue;
		const ms = wait.until - wait.at;
		if (ms < m.slip.lateByMs) continue;
		const disk = wait.workerSlot === undefined ? 'DB' : 'Shard ' + (wait.workerSlot + 1);
		m.diagnosis = {
			pad: wait.pad,
			summary: id + ' · ' + disk + ' wait ' + ms + ' ms · ' + m.slip.lateByMs + ' ms late',
		};
	}
	if (refreshed) {
		const note = receipt.review?.note;
		receipt.review = { box: refreshed, note: refreshed.text + (note ? ' · ' + note : '') };
	}
}
