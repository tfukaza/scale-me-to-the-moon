import type { models as registry } from './models';
import type { CaseBrief } from '../factory/cases/catalog';
import type { Tool } from './equipment';
import type { Mission, PlayableModel, ScheduledAction, Settings } from './runtime';

/**
 * Recipes with no model function of their own. Their level always runs an installed plan that reads the floor
 * (the web engine, the job network, an HTTP service). The name still chooses the receiver and its bindings.
 */
export type InstalledModel = 'publishing' | 'render' | 'queue' | 'pool' | 'network' | 'guestbook' | 'edgeRouting'
	| 'httpIngress' | 'replication' | 'privateRender';
export type ModelName = keyof typeof registry;
export interface Experiment extends Omit<Mission, 'start'> {
	model: ModelName | InstalledModel | CaseBrief;
	/** Override the model's default tool for receiving requests and reading settings. */
	receiver?: Tool;
	duration: number;
	interval?: number;
	configuration?: Settings;
	events?: ScheduledAction<string>[];
}
export type Model = (settings: Settings, board?: import('../factory/topology').Board) => PlayableModel;
