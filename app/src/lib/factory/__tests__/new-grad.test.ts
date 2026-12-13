import { expect, it } from 'vitest';
import { buildReadiness, buildSignature } from '../build-readiness';
import { setCacheLifetime } from '../cache-policy';
import { forecastFactory } from '../engine';
import { scenarioById } from '../scenario-menu';
import { link, place } from '../topology';
import { tutorialBoard } from '../tutorial';
import { RenderFarm } from '../video';
import { factoryPasses } from '../workshops';

function build(appLevel: number, databaseLevel: number, ttl?: number, balance = false) {
	const board = tutorialBoard();
	const [modem] = board.nodes;
	const app = place(board, 'app', 320, 180)!;
	const primary = place(board, 'primary', 700, 180)!;
	app.level = appLevel;
	primary.level = databaseLevel;
	const apps = [app];
	if (balance) {
		const balancer = place(board, 'balance', 160, 180)!;
		apps.push(place(board, 'app', 320, 310)!);
		expect(link(board, modem, balancer)).toBe(true);
		for (const server of apps) expect(link(board, balancer, server)).toBe(true);
	} else expect(link(board, modem, app)).toBe(true);

	const cache = ttl === undefined ? undefined : place(board, 'cache', 540, 60)!;
	if (cache && ttl !== undefined) {
		setCacheLifetime(cache, ttl);
		expect(link(board, cache, primary)).toBe(true);
	}
	for (const server of apps) {
		expect(link(board, server, primary)).toBe(true);
		if (cache) expect(link(board, server, cache)).toBe(true);
	}
	return board;
}

function forecast(id: string, board = tutorialBoard()) {
	return forecastFactory(board, scenarioById.get(id)!.offer!, 7143);
}

it('fails each empty web contract and qualifies client-specific builds', () => {
	for (const id of ['blog', 'catalog', 'watch-party', 'transit-alerts'])
		expect(forecast(id).result.passed).toBe(false);

	expect(forecast('blog', build(2, 1, 8)).result.passed).toBe(true);
	expect(forecast('blog', build(2, 2)).result.goals?.lease).toBe(false);
	expect(forecast('catalog', build(2, 1, 8)).database?.waiting).toBeGreaterThan(0);
	expect(forecast('catalog', build(2, 2)).result.passed).toBe(true);

	const smallApp = forecast('watch-party', build(1, 1, 8));
	expect(smallApp.result.goals?.read).toBe(false);
	expect(smallApp.peakAppQueue).toBeGreaterThan(0);
	expect(forecast('watch-party', build(2, 1, 8)).result.passed).toBe(true);
	expect(forecast('watch-party', build(1, 1, 8, true)).result.passed).toBe(true);

	const long = forecast('transit-alerts', build(2, 1, 3)).result;
	const short = forecast('transit-alerts', build(2, 1, 1)).result;
	expect(long.deadlineScore).toBe(100);
	expect(long.passed).toBe(false);
	expect(short.passed).toBe(true);
	expect(short.metrics!.cacheMisses!).toBeGreaterThan(long.metrics!.cacheMisses!);
});

it('recognizes a complete round trip through a load balancer and detects changed routes', () => {
	const board = build(1, 1, 8, true);
	expect(buildReadiness(board)).toEqual({ ingress: true, ready: true });
	const signature = buildSignature(board);
	board.nodes[1].x += 40;
	expect(buildSignature(board)).toBe(signature);
	board.links[0][3] = 'block';
	expect(buildReadiness(board)).toEqual({ ingress: true, ready: false });
	expect(buildSignature(board)).not.toBe(signature);
});

it('shows the blog bottlenecks in matched single-change replays', () => {
	const direct = forecast('blog', build(1, 1));
	const cached = forecast('blog', build(1, 1, 8));
	const resized = forecast('blog', build(2, 1));
	expect(cached.database!.waiting).toBeLessThan(direct.database!.waiting);
	expect(cached.peakAppQueue).toBeGreaterThan(0);
	expect(cached.result.passed).toBe(false);
	expect(resized.peakAppQueue).toBe(0);
	expect(resized.database!.waiting).toBeGreaterThan(0);
	expect(resized.result.passed).toBe(false);
});

it('grades Premiere Night on working connections and every leased worker', () => {
	const run = (connected: number, leased: number, priority = true) => {
		const farm = new RenderFarm(connected, priority ? 'Previews first' : 'Arrival order', 1, leased);
		while (farm.time < 6) farm.step();
		return farm;
	};
	expect(run(0, 0).passedOpening).toBe(false);
	expect(run(0, 2).checkpoint?.previews).toBe(0);
	expect(run(2, 2, false).passedOpening).toBe(false);
	expect(run(2, 4)).toMatchObject({ checkpoint: { previews: 8 }, passedOpening: false });
	expect(run(2, 2)).toMatchObject({ hourlyLease: 16, passedOpening: true });
});

it('preserves a legacy blog pass without qualifying it under the revised lease', () => {
	expect(factoryPasses({ won: ['blog', 'catalog'] })).toEqual({ won: ['catalog'], previousWins: ['blog'] });
	expect(factoryPasses({ won: ['blog'], previousWins: ['blog'], newGradScoreVersion: 1 }))
		.toEqual({ won: ['blog'], previousWins: ['blog'] });
});
