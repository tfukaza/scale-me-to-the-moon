import { describe, expect, it } from 'vitest';
import { availableDifficulties } from '../availability';
import { chapterHref, chapterLocation, chapters, menuChapters } from '../chapters';
import { lessons } from '../learning-lab';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

const ids = (tier: Parameters<typeof menuChapters>[0]) => menuChapters(tier).map((c) => c.id);

describe('curriculum', () => {
	it('lists the lesson chapters for New Grad and Junior and the capstones for Senior', () => {
		expect(availableDifficulties).toEqual(['New Grad', 'Junior', 'Senior']);
		// A regular database comes first, then alternatives, edges, queues and access.
		expect(ids('New Grad')).toEqual(['catalog', 'guestbook', 'edge-cdn', 'dispatch', 'public-market']);
		// Scaling and design concepts, not specific stacks.
		expect(ids('Junior')).toEqual([
			'app-outages', 'request-path', 'shared-workers', 'upload-intake',
			'worker-recovery', 'receipts', 'indexes', 'auction-night', 'midnight-drop', 'on-call',
		]);
		// One full interview prompt per chapter; Blog data and Stay online fold into its acts.
		expect(ids('Senior')).toEqual(['video-site']);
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
		expect(chapterHref(chapters.find((c) => c.id === 'blog-data')!)).toBe('/workshops/senior/blog-data');
	});
});
