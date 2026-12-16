import { vaultMounts } from '../../vault-mounts';
import { expect, it, vi } from 'vitest';
import { fps } from '../../../ui/animation-rate.json';
import { campaign } from '../course';
import { Playback } from '../playback';
import { dispatchCopy } from '../replication-floor';
import { builds } from './course-fixture';

function run(key: string) {
	return new Playback(campaign.find((s) => s.key === 'kits/' + key)!, builds[key]);
}

it('crosses the cache socket before publishing stock, with no second lift after commit', () => {
	for (const key of ['edge-cdn/1', 'viral-link/2', 'midnight-drop/2']) {
		const p = run(key);
		const cache = p.stations[3];
		const fill = p.receipt.marks.find((m) => m.cacheWork && m.op === 'copy' && !m.purge)!;
		const { start, end } = fill.cacheWork!;
		expect(end - start).toBe(1);
		expect(p.pace.screenAt(end) - p.pace.screenAt(start)).toBeCloseTo(640);
		for (const offset of [0, 0.125, 0.5, 0.875, 1, -0.01, 0.5, 1]) {
			p.seek(start + offset);
			expect(cache.shelf.length).toBe(offset === 1 ? 1 : 0);
			if (offset < 0 || offset === 1) expect(cache.cachePose).toBeUndefined();
			else {
				expect(cache.cachePose?.mark).toBe(fill);
				expect(cache.cacheProgress).toBeCloseTo(offset);
				expect(cache.last).not.toBe(fill);
			}
		}
	}
});

it('can show a sustained cam between matching hits without extending an actual reservation', () => {
	const p = run('auction-night/2');
	const cache = p.stations[3];
	p.seek(400);
	const angle = cache.cacheProgress;
	expect(cache.work?.mark.at).toBe(400);
	p.seek(425);
	expect(cache.work).toBeUndefined();
	expect(cache.cachePose?.mark.at).toBe(400);
	expect(cache.cacheProgress).toBeGreaterThan(angle);
	p.seek(137);
	expect(cache.cachePose?.mark.purge).toBe(true);
	expect(cache.shelf).toHaveLength(0);
	p.seek(400);
	expect(cache.cacheProgress).toBeCloseTo(angle);
});

it('feeds the dispatch jaw one committed copy at a time, separately from incoming disk waits', () => {
	const p = run('breaking-news/1');
	const writer = p.stations[2];
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	const ctx = {
		drawImage, save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(),
	} as unknown as CanvasRenderingContext2D;
	const body = {} as HTMLImageElement;
	function position(at: number, still = false) {
		p.seek(at);
		expect(writer.waiting).toHaveLength(0);
		drawImage.mockClear();
		dispatchCopy(ctx, body, vaultMounts({ x: 0, y: 0 }), writer.outgoing, p.pace.screenAt(at), p.pace, still);
		expect(drawImage.mock.calls[0][0]).toBe(body);
		return drawImage.mock.calls[1]?.[6];
	}
	expect(position(45)).toBeUndefined();
	const seated = position(60);
	expect(seated).toBeDefined();
	expect(position(110)).toBe(seated);
	expect(writer.outgoing?.mark.at).toBe(45);
	expect(position(125)).toBeUndefined();
	expect(writer.outgoing?.mark.at).toBe(110);
	expect(position(125, true)).toBe(seated);
	expect(position(190)).toBeUndefined();
	expect(position(110)).toBe(seated);
	const start = p.pace.screenAt(45);
	let previous = position(45);
	let poses = 0;
	for (let frame = 1; frame <= 10; frame++) {
		const top = position(p.pace.simulatedAt(start + (1000 * frame) / fps));
		if (previous !== undefined && top !== undefined) {
			expect(previous - top).toBeLessThanOrEqual(4);
			if (previous > top) poses++;
		}
		previous = top;
	}
	expect(poses).toBeGreaterThanOrEqual(7);
	const contact = (frame: number) => p.pace.simulatedAt(start + 300 + (frame + 0.5) * 1000 / fps);
	for (const frame of [0, 1, 2, 3, 4, 5, 6, 1, 0]) {
		expect(position(contact(frame))).toBe(seated! + [0, -2, -1, 0, 1, 0, 0][frame]);
		expect(position(contact(frame), true)).toBe(seated);
	}
});

it('shows the complete receiving stroke while retaining the three-ms disk reservation', () => {
	for (const key of ['morning-edition/2', 'breaking-news/1']) {
		const p = run(key);
		const [copy] = p.receipt.marks.filter((m) => m.op === 'copy' && m.diskLane === 0);
		const finish = copy.until!;
		expect(finish - copy.at).toBe(3);
		const start = p.pace.screenAt(copy.at);
		expect(p.pace.screenAt(finish) - start).toBeCloseTo(1200);
		for (const frame of [1, 2, 3, 4, 32, 33, 34, 35]) {
			p.seek(p.pace.simulatedAt(start + frame * 1000 / fps));
			expect(p.stations[copy.pad].work?.mark).toBe(copy);
		}
		p.seek(finish);
		expect(p.stations[copy.pad].work).toBeUndefined();
	}
});
