import type { ScenarioDef } from '../types';
import { basicBlogScenario } from './basic-blog';
import { blogPlatformScenario } from './blog-platform';

export const SCENARIOS: ScenarioDef[] = [
	basicBlogScenario,
	blogPlatformScenario,
];

export function getScenario(id: string): ScenarioDef {
	return SCENARIOS.find((s) => s.id === id) ?? basicBlogScenario;
}

export { basicBlogScenario, blogPlatformScenario };
