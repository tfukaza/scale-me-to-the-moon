import { bench, describe } from 'vitest';
import { fitScenarioDeck, ScenarioDeck } from '../../factory/city/scenario-deck';
import { CityWorld } from '../../factory/city/world';
import { Factory } from '../../factory/engine';
import { offers, publishingStarter } from '../../factory/topology';
import { advanceSeconds } from '../../factory/clock';

describe('headless simulation, fresh world per sample', () => {
	bench('one minute of publishing traffic', () => {
		const factory = new Factory(publishingStarter(true), offers[0], 7143);
		advanceSeconds(factory, 60);
	}, { iterations: 5, time: 100, warmupIterations: 1 });
	bench('thirty seconds with every floor bay installed', () => {
		const deck = new ScenarioDeck(), world = fitScenarioDeck(new CityWorld(), deck);
		for (let i = 0; i < 30; i++) {
			world.tick();
			deck.tick(world);
		}
	}, { iterations: 5, time: 100, warmupIterations: 1 });
});
