import type { ScenarioDef } from '../types';
import { basicBlogScenario } from './basic-blog';
import { basicBlogScenario as intermediateBlogScenario } from './intermediate-blog';
import { blogPlatformScenario } from './blog-platform';

export const SCENARIOS: ScenarioDef[] = [
	basicBlogScenario,
	intermediateBlogScenario,
	blogPlatformScenario,
];

export function getScenario(id: string): ScenarioDef {
	return SCENARIOS.find((s) => s.id === id) ?? basicBlogScenario;
}

export const DEFAULT_SCENARIO_ID = 'moonberry-pi';

export { basicBlogScenario, intermediateBlogScenario, blogPlatformScenario };
