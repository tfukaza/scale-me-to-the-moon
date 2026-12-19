import { stackArt, stackNames, type StackArt } from '../../technologies';
import type { Shift } from './catalog';

interface Listing {
	shift: Shift;
	title: string;
	series: string;
	topics: string;
	workers: boolean;
	art: StackArt | 'pod' | 'terminal';
}

const words = (value: string) => value.toLowerCase().replaceAll('.', '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Derive the index from the actual board. A cloned chapter gets the same
 * machine matches, independent of its story, difficulty or progress key. */
function describe(shift: Shift): Listing {
	const { card } = shift;
	const pods = 'kind' in card && (card.kind === 'cluster' || card.kind === 'infrastructure');
	const tools = card.pads.map((p) => p.name);
	const installed = new Set<string | undefined>(card.pads.map(p => p.equipment === 'api-host' ? 'nodejs' : p.equipment));
	const stacks = stackArt.filter(key => installed.has(key));
	const replica = installed.has('postgresql-replica');
	const workers = pods
		? ('shipment' in card && !!card.shipment && typeof card.shipment === 'object' &&
			'kind' in card.shipment && card.shipment.kind === 'assembly') || ('batches' in card && !!card.batches)
		: card.pads.some((p) => p.kind === 'worker');
	const topics = [
		...tools,
		...card.sockets.map((s) => s.title),
		...stacks,
		...stacks.map(key => stackNames[key]),
		pods ? 'Kubernetes K8s Pods containers hosts' : '',
		replica ? 'read replicas' : '',
		workers ? 'jobs workers slots' : '',
	];
	// Prefer a distinctive machine over the common web server and database.
	const art = stacks.find((key) => key !== 'nodejs' && key !== 'postgresql');
	return {
		shift,
		workers,
		title: words(card.title),
		series: words(shift.chapter + ' ' + card.id + ' ' + (shift.premise ?? '')),
		topics: words(topics.join(' ')),
		art: pods ? 'pod' : replica ? 'postgresql-replica' : art ?? stacks[0] ?? 'terminal',
	};
}

export function chapterIndex(shifts: readonly Shift[]) {
	const byId = new Map<string, Listing[]>();
	for (const shift of shifts) {
		if (shift.rank === 'Lab') continue;
		const entries = byId.get(shift.card.id) ?? [];
		entries.push(describe(shift));
		byId.set(shift.card.id, entries);
	}
	return [...byId.values()];
}

/** Keep the numbered shortcuts. The large button must open the goal that
 * matched, even when a machine or title belongs to a later goal. */
export function chapterMatches(index: ReturnType<typeof chapterIndex>, rank: string, search: string) {
	const query = words(search);
	const terms = query.split(' ');
	function match({ title, series, topics, workers }: Listing) {
		if (!query) return 1;
		if (title === query) return 5;
		if (workers && (query === 'worker' || query === 'workers')) return 5;
		if (title.includes(query)) return 4;
		if (series.includes(query)) return 3;
		const all = title + ' ' + series + ' ' + topics;
		return terms.every((term) => all.includes(term)) ? 2 : 0;
	}

	return index
		.flatMap((entries) => {
			if (!query && entries[0].shift.rank !== rank) return [];
			let best: Listing | undefined;
			let score = 0;
			for (const entry of entries) {
				const weight = match(entry);
				if (weight > score) {
					best = entry;
					score = weight;
				}
			}
			return best ? [{ ...best, score, goals: entries.map((e) => e.shift) }] : [];
		})
		.sort((a, b) => b.score - a.score);
}
