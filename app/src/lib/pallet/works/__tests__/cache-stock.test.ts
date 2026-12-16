import { expect, it } from 'vitest';
import { campaign } from '../course';
import { juniorIndex } from '../junior-index';
import { Playback } from '../playback';
import { staffAI } from '../staff-ai';
import { staffAIWins } from './staff-ai-wins';

const play = (chapter: string, pins: readonly number[]) =>
	new Playback(
		campaign.find((s) => s.key === 'kits/' + chapter + '/2')!,
		pins,
	);
const row = (key: number, version = 1) => ({ key, version });

it('drops an expired clone between visits and keeps the two live pockets in replacement order', () => {
	const short = play('blog', [1, 1, 2, 1]);
	const fifo = play('blog', [1, 1, 0, 0]);
	const lru = play('blog', [1, 1, 0, 1]);
	const stock = (p: Playback, at: number) => {
		p.seek(at);
		return p.stations[3].shelf.map((r) => r.key);
	};
	expect(stock(short, 81.99)).toEqual([0]);
	expect(stock(short, 82)).toEqual([]);
	expect(stock(short, 94.99)).toEqual([]);
	expect(stock(short, 81)).toEqual([0]);
	expect(stock(lru, 170)).toEqual([1, 0]);
	expect(stock(fifo, 170)).toEqual([0, 1]);
	expect(stock(lru, 287)).toEqual([0, 2]);
	expect(stock(fifo, 287)).toEqual([1, 2]);
	expect([short, fifo, lru].map((p) => p.receipt.checks[1].value)).toEqual([0, 1, 2]);
	expect(short.receipt.marks[short.problem].diagnosis).toEqual({ pad: 3, summary: 'Kit 1 · expired at 232 ms · origin read' });
	expect(fifo.receipt.marks[fifo.problem].diagnosis).toEqual({ pad: 3, summary: 'Kit 1 · evicted at 287 ms · origin read' });
});

it('waits at a busy cache port with a lookup tray before the origin can supply any cargo', () => {
	const rush = campaign.find((s) => s.key === 'kits/midnight-drop/1')!;
	const p = new Playback(rush, [1, 2, 2, 1, 0]);
	const cache = p.stations[3];
	p.seek(13);
	expect(cache.waiting).toMatchObject([{ key: 1, waitingFor: 'read', from: 1, until: 14 }]);
	p.seek(14);
	expect(cache.waiting).toEqual([]);
	expect(cache.work?.mark).toMatchObject({ key: 1, op: 'read', cacheSlot: -1 });
});

it('projects the real blueprint through eviction, a cold return and a warm return in both directions', () => {
	const p = play('viral-link', [1, 1, 0, 1, 1]);
	const cache = p.stations[3];
	expect(p.receipt.checks.map((c) => c.value)).toEqual([25, 162, 1, 53]);
	for (const [at, version] of [
		[808, 0],
		[821, 0],
		[822, 1],
		[1444, 1],
		[1445, 0],
		[1808, 0],
		[1821, 0],
		[1822, 2],
		[1858, 2],
		[1445, 0],
		[858, 1],
		[1858, 2],
	]) {
		p.seek(at);
		expect(cache.shelf).toMatchObject(version ? [row(61, version)] : []);
	}
	expect(cache.work?.tray.order).toMatchObject(row(61, 2));
	const route = (key: number) =>
		p.flights.legs.filter((f) => f.mark.key === key).map((f) => [f.start, f.end, f.mark.from, f.mark.pad]);
	expect(route(107)).toEqual([
		[1800, 1804, 0, 1],
		[1804, 1808, 1, 3],
		[1809, 1813, 3, 2],
		[1817, 1821, 2, 3],
		[1822, 1826, 3, 1],
		[1826, 1830, 1, 0],
	]);
	expect(route(108)).toEqual([
		[1850, 1854, 0, 1],
		[1854, 1858, 1, 3],
		[1859, 1863, 3, 1],
		[1863, 1867, 1, 0],
	]);
});

it('shows a stale hit if the edit is kept, and one inbound trip per queued read when bypassed', () => {
	const stale = play('viral-link', [1, 1, 0, 1, 0]);
	expect(stale.receipt.checks[1].value).toBe(81);
	stale.seek(1808);
	expect(stale.stations[3].shelf).toMatchObject([row(61)]);
	expect(stale.stations[3].work?.mark).toMatchObject({ op: 'read', stockKey: 61, version: 1 });
	const direct = play('viral-link', [1, 1, 0, 0, 0]);
	expect(direct.receipt.checks[1].value).toBe(124);
	direct.seek(860);
	const pg = direct.stations[2];
	expect(pg.waiting.map((m) => m.key)).toEqual([27, 28]);
	direct.seek(862);
	expect(pg.work?.mark).toMatchObject({ key: 27, op: 'read', from: undefined, until: 866 });
	expect(pg.waiting.some((m) => m.key === 27)).toBe(false);
	expect(direct.flights.legs.filter((f) => f.mark.key === 27 && f.mark.pad === 2)).toHaveLength(1);
});

it('distinguishes two IDs with the same sprite, TTL expiry and an absent row', () => {
	const card = juniorIndex.cards[0];
	const orders = [1, 4, 1, 99, 1].map((id, i) => ({
		at: [0, 50, 100, 150, 8020][i],
		id,
		expected: card.initial[id],
	}));
	const r = juniorIndex.run({ ...card, initial: card.initial.slice(0, 5), orders }, [0, 0, 0, 1, 0], 7143);
	const cache = r.marks.filter((m) => m.pad === 3);
	expect(cache.find((m) => m.at === 108)?.shelf).toMatchObject([row(4), row(1)]);
	expect(cache.some((m) => m.stockKey === 99 && m.op === 'copy')).toBe(false);
	expect(cache.find((m) => m.at === 8028)).toMatchObject({ shelf: [row(4)], version: undefined });
});

it('removes only the edited Staff answer and separates a refusal, a fresh generation and a later hit', () => {
	const p = play('knowledge-assistant', staffAIWins[5]);
	const cache = p.stations[3];
	expect(p.receipt.checks.map((c) => c.value)).toEqual([12, 380, 2000, 0, 0, 38]);
	p.seek(1999);
	expect(cache.shelf).toMatchObject([row(2), row(3)]);
	p.seek(2000);
	expect(cache.shelf).toMatchObject([row(1), row(3)]);
	p.seek(3238);
	expect(cache.work).toBeUndefined();
	expect(p.stations[1].work?.mark).toMatchObject({ stage: 'Processing', stockKey: 1 });
	p.seek(3243);
	expect(p.stations[1].work).toBeUndefined();
	expect(p.receipt.marks.find((m) => m.key === 6 && m.slip)).toMatchObject({ stage: 'Refused', at: 3243 });
	expect(p.flights.legs.some((f) => f.mark.key === 6 && f.mark.pad === 3)).toBe(false);
	p.seek(3355);
	expect(cache.work?.mark).toMatchObject({ op: 'read', stockKey: 2, version: undefined, until: 3359 });
	p.seek(3367);
	expect(cache.work).toBeUndefined();
	p.seek(3686);
	expect(cache.shelf.some((v) => v.key === 2)).toBe(false);
	p.seek(3687);
	expect(cache.shelf).toMatchObject([row(3), row(2, 2)]);
	p.seek(6370);
	expect(cache.work?.tray.order).toMatchObject(row(2, 2));
	const kept = play('knowledge-assistant', [1, 1, 2, 0, 1, 1, 1]);
	kept.seek(3355);
	expect(kept.stations[3].work?.tray.order).toMatchObject(row(2));
	expect(kept.receipt.checks.find((c) => c.name === 'Stale citations')?.value).toBe(2);
	expect(kept.receipt.marks[kept.problem].diagnosis?.pad).toBe(3);
	const staleIndex = play('knowledge-assistant', [1, 1, 2, 1, 1, 1, 0]);
	expect(staleIndex.receipt.marks[staleIndex.problem].diagnosis?.pad).toBe(5);
	const leaked = play('knowledge-assistant', [1, 0, 2, 1, 1, 1, 1]);
	expect(leaked.receipt.marks[leaked.problem].diagnosis?.pad).toBe(1);
});

it('expires a short-lived Staff answer without another visit and preserves a hit admitted just before expiry', () => {
	const p = play('knowledge-assistant', [1, 1, 0, 0, 1, 1, 1]);
	const cache = p.stations[3];
	p.seek(2699);
	expect(cache.shelf).toMatchObject([row(2), row(3)]);
	p.seek(2700);
	expect(cache.shelf).toMatchObject([row(3)]);
	p.seek(2782);
	expect(cache.shelf).toEqual([]);
	p.seek(3176);
	expect(cache.work?.mark).toMatchObject({ op: 'read', version: undefined, stockKey: 0 });
	const card = staffAI.cards[4];
	if (card.load.kind !== 'search') throw Error('Expected a search');
	const first = card.load.orders[0];
	for (const lead of [1, 0, -27]) {
		// Clone alone fills at 460 ms. The next probe reaches Redis
		// after 5 ms of jitter, two 4 ms flights and 20 ms at Clone.
		const load = { ...card.load, orders: [first, { ...first, at: 2427 - lead }] };
		const r = staffAI.run({ ...card, load }, [0, 0, 0, 0, 1, 0, 0], 7143);
		const lookup = r.marks.find((m) => m.pad === 3 && m.key === 2 && m.op === 'read')!;
		expect(lookup.at).toBe(2460 - lead);
		expect(lookup.version).toBe(lead > 0 ? 1 : undefined);
		expect(lookup.shelf).toHaveLength(lead > 0 ? 1 : 0);
	}
});

it('does not refill Redis when an edit purges a previously reserved generation before completion', () => {
	const card = staffAI.cards[5];
	if (card.load.kind !== 'search' || !card.load.change) throw Error('Expected an edited search');
	const load = { ...card.load, change: { ...card.load.change, at: 500 } };
	const r = staffAI.run({ ...card, load }, staffAIWins[5], 7143);
	const copies = r.marks.filter((m) => m.pad === 3 && m.op === 'copy' && m.stockKey === 2);
	expect(copies.map((m) => m.version)).toEqual([2]);
});
