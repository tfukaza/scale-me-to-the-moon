import { incidentSimulation, type models as registry } from './models';
import type { CaseBrief } from '../factory/cases/catalog';
import { SimulationRun, type Mission, type ScheduledAction, type Settings, type SimulationComponent } from './runtime';

export interface Experiment extends Omit<Mission, 'start'> {
	model: keyof typeof registry | CaseBrief;
	duration: number;
	interval?: number;
	configuration?: Settings;
	events?: ScheduledAction<string>[];
}
export type Model = (settings: Settings) => SimulationComponent<string>;
export function compile(recipe: Experiment, models: Record<string, Model>): Mission {
	const source = recipe.model;
	const model: Model = typeof source === 'string' ? models[source] : settings => incidentSimulation(source,settings);
	if (!model) throw new Error('Unknown simulation model ' + recipe.model);
	return { ...recipe, start(settings, seed = 7143) {
		return new SimulationRun(model({ ...recipe.configuration, ...settings, workloadSeed: String(seed) }), recipe.interval ?? 1000, recipe.duration * 1000, recipe.events);
	} };
}
