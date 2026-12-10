import { newGradWorkshops } from './catalog';
import { gradedKey, read, write } from './progress';
import type { Mission } from './runtime';

export function workshopPassed(mission: Mission) {
	return read(gradedKey('exercise:' + mission.id, 'passed', mission.gradingVersion)) === '1';
}

export function rememberWorkshopProgress(mission: Mission) {
	if (!newGradWorkshops.some(workshop => workshop.id === mission.id)) return;
	write('last-workshop', mission.id);
	try { localStorage.setItem('moon-last-workshop', 'campaign'); } catch { /* Session-only progress. */ }
}

export function resumeWorkshopLink() {
	const mission = resumeWorkshop();
	if (mission) return { title: mission.title, href: '/scenarios/' + mission.id };
}

export function resumeWorkshop() {
	const last = read('last-workshop');
	return newGradWorkshops.find(mission => mission.id === last);
}
