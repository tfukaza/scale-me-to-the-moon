import { recipes } from '../catalog';
import { recipePlan } from '../installed-systems';
import { incidentSimulation, modelFor } from '../models';
import type { Mission } from '../runtime';
import { startSimulation } from '../simulation-profile';

/**
 * Runs a recipe's model with explicit policy choices and no floor, for unit tests of the models themselves.
 * The game always reaches a model through an installed floor (`installedMission`); these runs skip the floor so
 * a test can name the policy it is checking. Each model's tests move to its scenario when the model is ported.
 */
export const modelMissions: readonly Mission[] = recipes.flatMap((recipe) => {
	const source = recipe.model;
	const model = typeof source === 'string' ? modelFor(source) : undefined;
	// A recipe without a model function runs only on an installed floor.
	if (typeof source === 'string' && !model) return [];
	return {
		...recipe,
		start: (settings, seed) => startSimulation({
			prepare(chosen: typeof settings, workloadSeed: number) {
				const policies = { ...recipe.configuration, ...chosen, workloadSeed: String(workloadSeed) };
				return recipePlan(recipe, model ? model(policies) : incidentSimulation(source as Exclude<typeof source, string>, policies));
			},
		}, settings, seed),
	};
});
const byId = new Map(modelMissions.map(mission => [mission.id, mission]));

export function modelMission(id: string): Mission {
	const mission = byId.get(id);
	if (!mission) throw new Error('Unknown recipe ' + id);
	return mission;
}
