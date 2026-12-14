import { clusterById } from '../infrastructure';
import { seasonById } from '../seasons';
import { describe, expect, it } from 'vitest';
import { availableDifficulties } from '../availability';
import { chapterHref, chapterLocation, chapters, menuChapters } from '../chapters';
import { scenarioArt } from '../../factory/scenario-art';
import { campaignScripts } from '../campaign-scripts';
import { guidedScripts } from '../guided-scripts';
import { lessons } from '../learning-lab';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

const ids = (tier: Parameters<typeof menuChapters>[0]) => menuChapters(tier).map((c) => c.id);

describe('curriculum', () => {
	it('reserves caps for tutorials and gives each campaign its own illustration', () => {
		const art = new Set<string>();
		expect(scenarioArt({ id: 'first-server', type: 'Tutorial' })).toBe('workshop-cap');
		for (const tier of availableDifficulties) {
			for (const scenario of menuChapters(tier)) {
				const image = scenarioArt(scenario);
				if (scenario.type === 'Tutorial') expect(image).toBe('workshop-cap');
				else {
					expect(image).not.toBe('workshop-cap');
					expect(art.has(image)).toBe(false);
					art.add(image);
				}
				for (const goal of scenario.workloads) {
					const calendar = seasonById.get(scenario.id);
					const cluster = clusterById.get(scenario.id);
					if (cluster) expect(cluster.goals.find(g => g.id === goal)?.demand.duration).toBeGreaterThan(0);
					else if (calendar) expect(calendar.plans[calendar.workloads.indexOf(goal)]?.days).toBeGreaterThan(0);
					else expect(Boolean(guidedScripts[goal])).toBe(scenario.type === 'Tutorial');
					if (campaignScripts[goal]) expect(scenario.type).toBe('Campaign');
				}
			}
		}
	});

	it('lists the lesson chapters for New Grad and Junior and the capstones for Senior', () => {
		expect(availableDifficulties).toEqual(['New Grad', 'Junior', 'Senior', 'Staff']);
		// A regular database comes first, then alternatives, edges, queues and access.
		expect(ids('New Grad')).toEqual(['catalog', 'guestbook', 'blog-data', 'product-catalog', 'morning-edition', 'edge-cdn', 'short-links', 'unexpected-query', 'sharding', 'dispatch', 'fulfillment', 'reading-list', 'public-market', 'blog', 'byline', 'night', 'premiere', 'seats']);
		// Scaling and design concepts, not specific stacks.
		expect(ids('Junior')).toEqual([
			'app-outages', 'breaking-news', 'request-path', 'render-farm', 'upload-intake',
			'receipts', 'indexes', 'auction-night', 'midnight-drop', 'history-store', 'people', 'hash-ring', 'growing-pains', 'viral-link', 'marketplace', 'celebrity', 'on-call',
			'shared-machine', 'keep-three', 'recover-data', 'opening-night',
			'room-to-grow', 'second-rush', 'buy-or-rent', 'hosting-bill',
		]);
		// One full interview prompt per chapter; Stay online folds into its acts.
		expect(ids('Senior')).toEqual(['video-site', 'overnight-farm', 'release-day', 'second-region', 'live-sports', 'render-platform']);
		expect(ids('Staff')).toEqual(['agent-platform','knowledge-assistant','llm-serving','hybrid-migration', 'capacity-plan', 'cloud-migration']);
	});

	it('places each workload in one chapter whose rank matches its mission', () => {
		const seen = new Set<string>();
		for (const chapter of chapters)
			for (const id of chapter.workloads) {
				expect(seen.has(id), id).toBe(false);
				seen.add(id);
				expect(chapterLocation(id)?.chapter).toBe(chapter);
				expect(installedMission(id, starterInstallation(chapter, id)).tier, id).toBe(chapter.tier);
				expect(lessons[id], id).toBeDefined();
			}
	});

	it('links each chapter under its rank', () => {
		expect(chapterLocation('edge-cdn')?.href).toBe('/workshops/new-grad/edge-cdn?workload=edge-cdn');
		expect(chapterLocation('idempotent-writes')?.href).toBe('/workshops/junior/receipts');
		expect(chapterHref(chapters.find((c) => c.id === 'blog-data')!)).toBe('/workshops/new-grad/blog-data');
	});
});

it('keeps numbered continuations in playable order with distinct campaign and tutorial identities', () => {
	const cards = [...menuChapters('New Grad'), ...menuChapters('Junior')];
	const parts = new Map<string, number>();
	for (const {title, series} of cards) {
		if (!series) continue;
		expect(series.part).toBe((parts.get(series.name) ?? 0) + 1);
		expect(title).toBe(series.name + ' · Part ' + series.part + ' — ' + series.subtitle);
		parts.set(series.name, series.part);
	}
	expect(parts.size).toBe(9);
	expect(parts.get('Moonrise Feed')).toBe(2);
});
