import { describe, expect, it } from 'vitest';
import { attach, install, makeInstallation, type Installation } from '../../campaign/equipment';
import { webBoard } from '../../campaign/installed-systems';
import { Digest, withTraffic } from '../../game/__tests__/digest';
import { measureFactory, qualifyFactory } from '../engine';
import { chapterOffers, playableOffers } from '../scenario-menu';
import { offers, type Board, type Offer } from '../topology';
import type { Trace } from '../workload';

/**
 * Golden outcomes for the web engine: every offer on a spread of designs that between them use every kind of
 * web machine and every cache write policy. The fingerprint folds in every finished request in the order it
 * finished (timings, waits at each machine, replies, cache lookups) and every packet movement in the order it
 * was recorded, so it catches a change in tie order or in one request's path even when the score does not move.
 *
 * Pure refactors of the web engine must leave `golden/factory.json` untouched.
 */
function design(build: (parts: ReturnType<typeof base>) => void, appLevel = 1, dbLevel = 1) {
	const parts = base(appLevel, dbLevel);
	build(parts);
	return parts.board;
}
function base(appLevel: number, dbLevel: number) {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', 0, 160), app = install(board, 'app', 256, 160), db = install(board, 'db', 512, 160);
	app.level = appLevel;
	db.level = dbLevel;
	attach(board, fiber, app);
	attach(board, app, db);
	return { board, fiber, app, db };
}
function cached(writes: string, settings: Record<string, string> = {}) {
	return design(({ board, app, db }) => {
		const cache = install(board, 'cache', 384, 320);
		Object.assign(cache.settings, { writes }, settings);
		attach(board, app, cache);
		attach(board, cache, db);
	});
}
function unlink(board: Installation, from: string, to: string) {
	board.links = board.links.filter(([a, b]) => a !== from || b !== to);
}
const designs: Record<string, Installation> = {
	'app and database': design(() => {}),
	'larger app and database': design(() => {}, 2, 2),
	'router, gateway, two apps': design(({ board, fiber, app, db }) => {
		unlink(board, fiber.id, app.id);
		const router = install(board, 'router', 96, 32), gateway = install(board, 'gateway', 192, 32);
		const second = install(board, 'app', 256, 320);
		attach(board, fiber, router);
		attach(board, router, gateway);
		attach(board, gateway, app);
		attach(board, gateway, second);
		attach(board, second, db);
	}),
	'cache, write-around': cached('Leave copy (write-around)'),
	'cache, invalidate': cached('Delete copy (invalidate)'),
	'cache, write-through': cached('Update copy (write-through)'),
	'cache, write-behind': cached('Redis first (write-behind)'),
	'cache, short lifetime, least recently used': cached('Leave copy (write-around)', { ttl: '1', eviction: 'Least recently used' }),
	'connection pooler': design(({ board, app, db }) => {
		unlink(board, app.id, db.id);
		const pool = install(board, 'pool', 384, 32);
		attach(board, app, pool);
		attach(board, pool, db);
	}),
	'small pooler, few database connections': design(({ board, app, db }) => {
		unlink(board, app.id, db.id);
		const pool = install(board, 'pool', 384, 32);
		pool.settings.connections = '5';
		db.settings.maxConnections = '20';
		attach(board, app, pool);
		attach(board, pool, db);
	}, 2, 1),
	'gateway, two apps, cache, replica': design(({ board, fiber, app, db }) => {
		unlink(board, fiber.id, app.id);
		const gateway = install(board, 'gateway', 128, 32), second = install(board, 'app', 256, 320);
		const cache = install(board, 'cache', 384, 32), replica = install(board, 'replica', 640, 320);
		cache.settings.writes = 'Delete copy (invalidate)';
		attach(board, fiber, gateway);
		attach(board, gateway, app);
		attach(board, gateway, second);
		attach(board, second, db);
		attach(board, app, cache);
		attach(board, second, cache);
		attach(board, db, replica);
		attach(board, app, replica);
		attach(board, second, replica);
	}, 1, 2),
};
const everyOffer = [...new Map([...offers, ...playableOffers, ...Object.values(chapterOffers)].map(offer => [offer.id, offer])).values()];
/** Fault qualification replays the whole run once per fault case, so it runs on the designs where it matters. */
const qualified = new Set(['app and database', 'router, gateway, two apps', 'gateway, two apps, cache, replica']);
const seeds = [7143, 4919];

function fold(digest: Digest, t: Trace) {
	digest.num(t.id).str(t.kind).num(t.key).num(t.start).num(t.ms).flag(t.ok).num(t.version).num(t.expected)
		.flag(t.stale).flag(t.committed).str(t.dataset ?? '').str(t.failure ?? '').json(t.cacheLookup);
	for (const step of t.steps) digest.str(step.node ?? step.name).num(step.wait).flag(step.rejected).str(step.operation ?? '');
	for (const reply of t.replies ?? []) digest.str(reply.from).str(reply.to).num(reply.at).flag(reply.lost);
}
function fingerprint(board: Board, offer: Offer, seed: number) {
	const digest = new Digest();
	return withTraffic(digest, () => measured(board, offer, seed, digest));
}
function measured(board: Board, offer: Offer, seed: number, digest: Digest) {
	const trial = measureFactory(board, offer, seed);
	let step = trial.next(), finished = 0, hooked = false;
	while (!step.done) {
		if (!hooked) {
			hooked = true;
			step.value.workloadReplyObserved = (trace) => {
				finished++;
				fold(digest, trace);
			};
		}
		step = trial.next();
	}
	const { result, journal, databasePeaks, peakAppQueue, cost } = step.value;
	digest.json(result).json(journal).json(databasePeaks).num(peakAppQueue).num(cost);
	return { passed: result.passed, score: result.score, finished, digest: digest.hex() };
}

describe('golden web engine outcomes', () => {
	it('keeps every finished request on every design and offer', async () => {
		const outcomes: Record<string, unknown> = {};
		for (const [name, installation] of Object.entries(designs)) {
			const board = webBoard(installation);
			for (const offer of everyOffer) {
				for (const seed of seeds) outcomes[[name, offer.id, seed].join(' | ')] = fingerprint(board, offer, seed);
				if (offer.hazard && qualified.has(name)) {
					const digest = new Digest();
					const cases = withTraffic(digest, () => qualifyFactory(webBoard(installation), offer, seeds[0]));
					outcomes[[name, offer.id, 'fault cases'].join(' | ')] =
						{ passed: cases?.passed ?? null, tested: cases?.tested ?? null, digest: digest.json(cases).hex() };
				}
			}
		}
		await expect(JSON.stringify(outcomes, null, '\t') + '\n').toMatchFileSnapshot('./golden/factory.json');
	}, 300_000);
});
