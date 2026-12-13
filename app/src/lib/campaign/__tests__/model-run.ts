import { recipes } from '../catalog';
import { recipePlan } from '../installed-systems';
import { incidentSimulation, models } from '../models';
import type { Mission } from '../runtime';
import { startSimulation } from '../simulation-profile';

/**
 * Runs a recipe's model with explicit policy choices and no floor, for unit tests of the models themselves.
 * The game always reaches a model through an installed floor (`installedMission`); these runs skip the floor so
 * a test can name the policy it is checking. Each model's tests move to its scenario when the model is ported.
 */
export const modelMissions: readonly Mission[] = recipes.map((recipe) => {
	const source = recipe.model;
	return {
		...recipe,
		start: (settings, seed) => startSimulation({
			prepare(chosen: typeof settings, workloadSeed: number) {
				const policies = { ...recipe.configuration, ...chosen, workloadSeed: String(workloadSeed) };
				return recipePlan(recipe, typeof source === 'string' ? models[source](policies) : incidentSimulation(source, policies));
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
