import { expect, it } from 'vitest';
import { campaign } from '../course';
import { chapterIndex, chapterMatches } from '../chapter-index';

const index = chapterIndex(campaign);
const find = (query: string, rank = 'New Grad') => chapterMatches(index, rank, query);

it('preserves campaign order, level numbers and every direct goal link when browsing', () => {
	for (const rank of new Set(campaign.map((s) => s.rank))) {
		const rows = find('  ', rank);
		expect(rows.flatMap((r) => r.goals)).toEqual(campaign.filter((s) => s.rank === rank));
		for (const row of rows) expect(row.shift).toBe(row.goals[0]);
	}
});
it('opens the advertised goal, including a later goal or a chapter with an older name', () => {
	expect(find('guestbook')[0].shift.card.title).toBe('The overnight handoff');
	expect(find('Two worker badges')[0].shift.key).toBe('kits/night/2');
	for (const term of ['worker', 'workers', 'worker slot', 'job']) {
		const found = find(term);
		expect(found[0].shift.card.title).toBe('Shuttle pickup');
		expect(found.some((r) => r.shift.card.title === 'One urgent launch')).toBe(true);
	}
	expect(find('read replicas').map((r) => r.shift.card.id)).toContain('breaking-news');
	expect(find('node.js')).toEqual(find('nodejs'));
	expect(find('no such machine')).toEqual([]);
});
it('lets a new player find the Pod boards across ranks using common names', () => {
	const boards = find('Kubernetes');
	expect(boards[0].shift.card.title).toBe('One urgent launch');
	expect(boards.some((r) => r.shift.rank === 'Senior')).toBe(true);
	for (const term of ['K8s', 'Pod', 'container']) {
		const hits = find(term);
		for (const board of boards) expect(hits.some((r) => r.shift.chapter === board.shift.chapter)).toBe(true);
	}
});
