import { incidentSimulation, type models as registry } from './models';
import type { CaseBrief } from '../factory/cases/catalog';
import type { Mission, ScheduledAction, Settings, SimulationComponent } from './runtime';
import { startSimulation, type SimulationProfile } from './simulation-profile';

export interface Experiment extends Omit<Mission, 'start'> {
	model: keyof typeof registry | CaseBrief;
	duration: number;
	interval?: number;
	configuration?: Settings;
	events?: ScheduledAction<string>[];
}
export type Model = (settings: Settings, board?: import('../factory/topology').Board) => SimulationComponent<string>;
export function compile(recipe: Experiment, models: Record<string, Model>): Mission {
	const source = recipe.model;
	const model: Model = typeof source === 'string' ? models[source] : settings => incidentSimulation(source,settings);
	if (!model) throw new Error('Unknown simulation model ' + recipe.model);
	const worksheet: SimulationProfile<Settings> = {
		prepare(settings, seed) {
			return {
				component: model({ ...recipe.configuration, ...settings, workloadSeed: String(seed) }),
				interval: recipe.interval ?? 1000, duration: recipe.duration * 1000, events: recipe.events,
			};
		},
	};
	return { ...recipe, start: (settings, seed) => startSimulation(worksheet, settings, seed) };
}
