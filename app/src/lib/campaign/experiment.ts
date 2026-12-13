import type { models as registry } from './models';
import type { CaseBrief } from '../factory/cases/catalog';
import type { Mission, ScheduledAction, Settings, SimulationComponent } from './runtime';

export interface Experiment extends Omit<Mission, 'start'> {
	model: keyof typeof registry | CaseBrief;
	duration: number;
	interval?: number;
	configuration?: Settings;
	events?: ScheduledAction<string>[];
}
export type Model = (settings: Settings, board?: import('../factory/topology').Board) => SimulationComponent<string>;
