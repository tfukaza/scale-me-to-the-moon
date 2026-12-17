import type { Line, Mark, OrderCard, Receipt } from './types';
import { Trial, wiring, type Goal, type Port, type Wiring } from './records-core';
import { readRequests, type Queries } from './records-queries';
import { conditional, insertRows, replay, type Changes, type Inserts, type Updates } from './records-events';
import { route, type Access } from './records-access';
import { shelves } from './records-shelves';
import { counters } from './records-counters';

export interface RecordCard extends OrderCard {
	sockets: readonly Port[];
	fixed?: Partial<Wiring>;
	work: Queries | Inserts | Changes | Updates | Access;
	targets: readonly Goal[];
	minimum?: number;
}

export const records: Line<RecordCard> = {
	cards: [...shelves, ...counters],
	run(card, pins, seed) {
		const w = wiring(card.sockets, pins, card.fixed);
		const t = new Trial(seed);
		const work = card.work;
		let writes: Mark[] | undefined;
		switch (work.op) {
			case 'read':
				writes = readRequests(t, w, work);
				break;
			case 'insert':
				insertRows(t, w, work);
				break;
			case 'guard':
				conditional(t, w, work);
				break;
			case 'replay':
				replay(t, w, work);
				break;
			case 'route':
				route(t, w, work);
				break;
		}
		const receipt = t.finish(card.targets, card.minimum ?? 1);
		const count = (k: string) => t.metrics.get(k) ?? 0;
		if (work.op === 'insert' && work.kit?.group !== undefined) {
			const box = receipt.marks.find((m) => m.op === 'reply' && m.request);
			if (box?.request) {
				const listing = receipt.marks.find((m) => m.op === 'copy' && m.request === box.request);
				const issued = box.request.at;
				receipt.review = {
					box,
					note:
						'Code ' +
						box.key +
						' · receipt ' +
						(box.at - issued) +
						' ms · ' +
						(listing ? 'listed ' + (listing.at - issued) + ' ms' : 'no listing'),
				};
			}
		}
		if (work.op === 'read' && work.fields?.kit) {
			// Grade the save receipt against the same bound shown in Targets.
			// Its measured time and contents are independent of the promise.
			const save = receipt.checks.find((_, i) => card.targets[i][0] === 'ack');
			if (save?.max && save.focus !== undefined) {
				const ack = receipt.marks[save.focus];
				const over = save.value - save.target;
				if (ack.slip && over > 0) ack.slip = { ...ack.slip, late: true, lateByMs: over };
				ack.deliverySummary = 'Tank ' + ack.key + ' saved · ' + save.value + ' ms' +
					(over > 0 ? ' · ' + over + ' ms late' : '');
			}
			const box = receipt.marks.find((m) => m.input);
			const notes: string[] = [];
			if (count('ownerOffered'))
				notes.push(
					'Kits ' +
						count('itemTimely') +
						'/' +
						count('itemOffered') +
						' · Lists ' +
						count('ownerTimely') +
						'/' +
						count('ownerOffered') +
						' on time',
				);
			if (work.fields.rename)
				notes.push(
					count('editWrites') +
						(count('editWrites') === 1 ? ' write' : ' writes') +
						' · ' +
						count('pendingAtAck') +
						' pending at confirmation',
				);
			if (box && notes.length) receipt.review = { box, note: notes.join(' · ') };
		}
		if (work.op === 'replay' && work.kit) {
			receipt.stops = receipt.marks.flatMap((m, i) => (m.log?.action === 'append' || m.slip ? [i] : []));
			const box = receipt.marks.find((m) => m.request?.operation === 'Read');
			const retained = count('retained') + ' retained';
			const duplicates = count('unchanged');
			if (box)
				receipt.review = {
					box,
					note: duplicates
						? retained +
							' · ' +
							duplicates +
							(duplicates === 1 ? ' duplicate ignored' : ' duplicates ignored')
						: count('expired') + ' expired · ' + retained + ' · ' + count('skipped') + ' skipped',
				};
		}
		if (work.op === 'read' && work.bundle) {
			const box = receipt.marks.find((m) => m.stage === 'Ledger');
			if (box) {
				const groups = [
					['item', 'kits'],
					['history', 'stacks'],
					['neighbors', 'fits'],
					['checkout', 'orders'],
				];
				const totals = groups
					.filter(([key]) => count(key + 'Offered'))
					.map(([key, label]) => count(key + 'Timely') + '/' + count(key + 'Offered') + ' ' + label);
				receipt.review = { box, note: 'On time · ' + totals.join(' · ') };
			}
		}
		if (work.op === 'read' && work.documents !== undefined) {
			receipt.fitted = card.pads.map((_, i) => ({
				offline:
					(i === work.documents && w.shape !== 'document') ||
					(i === 3 && w.archive === 'shared') ||
					(i === 4 && w.graph === 'shared'),
			}));
		}
		if (writes?.length) {
			const activity = [...receipt.marks, ...writes].sort((a, b) => a.at - b.at);
			receipt.fitted ??= card.pads.map(() => ({}));
			receipt.fitted[2].activity = activity;
		}
		if (work.op === 'guard') {
			receipt.fitted = card.pads.map((p) => ({ offline: p.kind === 'cache' && !w.cache }));
			if (work.kit) {
				const bell = work.initial.expires;
				const inFlight = receipt.marks.find(
					(m) => m.request?.operation === 'Update' && m.request.at < bell && m.at >= bell,
				);
				const box =
					inFlight ??
					receipt.marks.find((m) => m.op === 'reply' && m.from === 1 && m.request?.operation === 'Update');
				if (box)
					receipt.review = {
						box,
						note: work.reads
							? count('fresh') +
								'/' +
								work.reads.length +
								' current prices · ' +
								count('fetches') +
								' storage reads'
							: undefined,
					};
			}
		}
		if (work.op === 'route' && work.routes.length)
			receipt.fitted = card.pads.map((_, i) => ({ offline: i === 3 && !w.second }));
		return receipt;
	},
};
