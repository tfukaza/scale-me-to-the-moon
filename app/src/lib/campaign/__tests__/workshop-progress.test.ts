import { afterEach, expect, it } from 'vitest';
import { newGradWorkshops } from '../catalog';
import { gradedKey, remove, write } from '../progress';
import { rememberWorkshopProgress, resumeWorkshopLink, workshopPassed } from '../workshop-progress';

const [workshop] = newGradWorkshops;
const pass = (prefix: string) => gradedKey(prefix + workshop.id, 'passed', workshop.gradingVersion);

afterEach(() => {
	remove('last-workshop');
	remove(pass('exercise:'));
	remove(pass('mission:'));
});

it('continues the active board through its scenario URL', () => {
	rememberWorkshopProgress(workshop);
	expect(resumeWorkshopLink()).toEqual({ title: workshop.title, href: '/scenarios/' + workshop.id });
});

it('counts completion from the guided board', () => {
	write(pass('mission:'), '1');
	expect(workshopPassed(workshop)).toBe(false);
	write(pass('exercise:'), '1');
	expect(workshopPassed(workshop)).toBe(true);
});

it.each(['cache-expiry', 'render-priority', 'moonberry-pi'])('does not resume retired workshop %s', id => {
	write('last-workshop', id);
	expect(resumeWorkshopLink()).toBeUndefined();
});
