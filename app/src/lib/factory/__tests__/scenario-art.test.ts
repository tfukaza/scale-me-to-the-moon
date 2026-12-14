import { describe, expect, it } from 'vitest';
import { availableDifficulties } from '../../campaign/availability';
import { menuChapters } from '../../campaign/chapters';
import { clusterById } from '../../campaign/infrastructure';
import { seasonById } from '../../campaign/seasons';
import { starterInstallation } from '../../campaign/workshop-design';
import { machineSprites } from '../machine-sprites';
import { scenarioArt, scenarioMachine } from '../scenario-art';
import cells from '../scenario-cells.json';

describe('scenario illustrations', () => {
	it('pairs every visible chapter with a registered subject and equipment model', () => {
		const models = new Set(machineSprites.map(sprite => sprite.art));
		for (const tier of availableDifficulties) for (const chapter of menuChapters(tier)) {
			const subject = scenarioArt(chapter);
			const machine = scenarioMachine(chapter);
			expect(cells[subject], chapter.id).toBeDefined();
			expect(cells[machine], chapter.id).toBeDefined();
			expect(models.has(machine), chapter.id).toBe(true);
			expect(cells[subject]).not.toEqual(cells[machine]);
		}
	});

	it('shows equipment from the actual workshop or the module the player installs', () => {
		for (const tier of availableDifficulties) for (const chapter of menuChapters(tier)) {
			if (seasonById.has(chapter.id)) continue;
			const cluster = clusterById.get(chapter.id);
			if (cluster) {
				const art = cluster.goals.flatMap(({ starter }) => [
					...starter.workloads.map(w => w.image), 'pod',
					...starter.hosts.map(h => h.purchase === 'owned' ? 'node-server' : 'node-cloud'),
				]);
				expect(art).toContain(scenarioMachine(chapter));
				continue;
			}
			const installed = new Set(chapter.workloads.flatMap(id =>
				starterInstallation(chapter, id).nodes.map(node => node.art ?? node.kind)));
			// Guestbook starts with a separate PostgreSQL server. Its lesson installs SQLite.
			if (chapter.workloads.includes('embedded-store')) installed.add('sqlite');
			expect(installed.has(scenarioMachine(chapter)), chapter.id).toBe(true);
		}
	});
});
