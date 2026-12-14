import { expect, it } from 'vitest';
import { chapterLocation } from '../chapters';
import { indexCampaigns } from '../index-campaign';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';

it('recovers a missed position, then distinguishes replay from duplicate suppression', () => {
	for (const id of ['location-index', 'search-index'] as const) {
		const board = starterInstallation(chapterLocation(id)!.chapter, id);
		const run = () => measure(installedMission(id, board), {}, 7143);
		const plan = installedMission(id, board).start({}, 7143).planned;
		const location = id === 'location-index';
		expect(plan?.map(event => event.at)).toEqual(location ? [0, 1, 4, 8] : [1, 2, 4, 13]);
		expect(indexCampaigns[id].independentOnly).toBe(!location);
		expect(run().passed).toBe(false);
		const reader = board.nodes.find(node => node.tool === 'index')!;
		reader.settings.resume = 'Committed offset';
		expect(run().passed).toBe(location);
		if (!location) {
			expect(run().metrics['Index writes']).toBe(0);
			board.nodes.find(node => node.tool === 'log')!.settings.storage = '20 seconds';
			expect(run().metrics['Index writes']).toBe(2);
			reader.settings.duplicate = 'Ignore indexed version';
			expect(run().passed).toBe(true);
			expect(run().metrics['Index writes']).toBe(1);
		}
	}
});
