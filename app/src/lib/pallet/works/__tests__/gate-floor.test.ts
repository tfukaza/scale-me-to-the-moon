import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { stampWins } from './kit-stamps-fixture';

function gate(key: string, pins?: readonly number[]) {
	const shift = campaign.find(s => s.key === 'kits/' + key)!;
	const p = new Playback(shift, pins ?? shift.card.start);
	const visits = p.receipt.marks.filter(m => m.gate);
	return { p, visits };
}

it('does not move the NGINX gate on the direct path, even for a later refusal at Node.js', () => {
	const id = 'public-market/1';
	const strict = [1, 1, 3, 0, 0];
	const partial = gate(id, strict);
	expect(partial.p.passed).toBe(false);
	expect(partial.visits.map(m => [m.at, m.gate])).toEqual([[4, 'forward'], [28, 'return'], [49, 'refuse']]);
	const closed = gate(id, stampWins[id]);
	expect(closed.p.passed).toBe(true);
	expect(closed.visits.slice(3).map(m => [m.at, m.gate])).toEqual([[94, 'forward'], [118, 'return'], [139, 'refuse']]);
	const atApp = gate(id, [3, 1, 1, 0, 0]);
	expect(atApp.p.passed).toBe(true);
	expect(atApp.visits.map(m => m.gate)).toEqual(['forward', 'return', 'forward', 'return']);
});

it('distinguishes an unplugged destination from pre-queue refusal on the regular counter', () => {
	const missing = gate('night/1', [2, 0, 0, 0, 3]);
	expect(missing.visits.filter(m => m.gate === 'unwired')).toHaveLength(4);
	const wired = gate('night/1', stampWins['night/1']);
	expect(wired.p.passed).toBe(true);
	expect(wired.visits.filter(m => m.gate === 'return')).toHaveLength(8);
	const split = gate('night/3', stampWins['night/3']);
	expect(split.visits.filter(m => m.gate === 'split')).toHaveLength(10);
});
