import { recipes } from './catalog';
import type { Experiment } from './experiment';
import type { Dial } from './runtime';
export const recipeById = new Map(recipes.map((r) => [r.id, r]));
export function policyKey(recipe: Experiment, dial: Dial) {
	if (recipe.model === 'uploadIntake' && dial.key === 'cleanup')
		return 'uploadIntake/cleanup/Interrupted transfer';
	if (recipe.model === 'uploadIntake' && dial.key === 'mode') return 'queue/mode/Processing';
	return String(typeof recipe.model === 'string' ? recipe.model : recipe.id) + '/' + dial.key + '/' + dial.label;
}
export function recipeControl(id: string, key: string) {
	const recipe = recipeById.get(id);
	const dial = recipe?.dials.find((d) => d.key === key);
	if (!recipe || !dial) throw new Error('Unknown workshop policy ' + id + '/' + key);
	return policyKey(recipe, dial);
}
