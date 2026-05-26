import type { ScenarioDef } from '../types';
import { guestbookScenario } from './guestbook';
import { basicBlogScenario } from './basic-blog';
import { basicBlogScenario as intermediateBlogScenario } from './intermediate-blog';
import { blogPlatformScenario } from './blog-platform';

export const SCENARIOS: ScenarioDef[] = [
	guestbookScenario,
	basicBlogScenario,
	intermediateBlogScenario,
	blogPlatformScenario,
];

export function getScenario(id: string): ScenarioDef {
	return SCENARIOS.find((s) => s.id === id) ?? guestbookScenario;
}

export const DEFAULT_SCENARIO_ID = 'guestbook';

export { guestbookScenario, basicBlogScenario, intermediateBlogScenario, blogPlatformScenario };
