import { lastChapterLink } from './chapter-progress';
import { write } from './progress';

/** The New Grad goals that have a guided walkthrough. */
export const guidedWorkshops = ['primary-capacity', 'redis-hot-key', 'cache-eviction', 'worker-capacity', 'embedded-store'] as const;

export function rememberWorkshopProgress(mission: { readonly id: string }) {
	if (!guidedWorkshops.some(id => id === mission.id)) return;
	write('last-workshop', mission.id);
	try { localStorage.setItem('moon-last-workshop', 'campaign'); } catch { /* Session-only progress. */ }
}

export function resumeWorkshopLink() {
	return lastChapterLink();
}
