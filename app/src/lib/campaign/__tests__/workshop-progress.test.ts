import { afterEach, expect, it } from 'vitest';
import { newGradWorkshops } from '../catalog';
import { gradedKey, remove, write } from '../progress';
import { rememberWorkshopProgress, resumeWorkshopLink, workshopPassed } from '../workshop-progress';
import { chapterKey, continueChapter, nextChapterWorkload, rememberChapter } from '../chapter-progress';
import { chapters } from '../chapters';

const [workshop] = newGradWorkshops;
const pass = (prefix: string) => gradedKey(prefix + workshop.id, 'passed', workshop.gradingVersion);
const catalog = chapters.find((chapter) => chapter.id === 'catalog')!;

afterEach(() => {
	remove('last-workshop');
	remove(chapterKey(catalog) + ':last');
	for (const id of catalog.workloads) remove('workload:v1:' + id + ':passed');
	remove(pass('exercise:'));
	remove(pass('mission:'));
});

it('continues the active board through its scenario URL', () => {
	rememberWorkshopProgress(workshop);
	expect(resumeWorkshopLink()).toEqual({ title: 'Catalog launch', href: '/workshops/new-grad/catalog' });
});

it('counts completion from the guided board', () => {
	write(pass('mission:'), '1');
	expect(workshopPassed(workshop)).toBe(false);
	write(pass('exercise:'), '1');
	expect(workshopPassed(workshop)).toBe(true);
});

it('resumes at the next goal after a pass and reopens the first goal for replay after completion', () => {
	const [first, second] = catalog.workloads;
	rememberChapter(catalog, first);
	expect(continueChapter(catalog)).toBe('/workshops/new-grad/catalog');
	write('workload:v1:' + first + ':passed', '1');
	expect(continueChapter(catalog)).toBe('/workshops/new-grad/catalog?workload=connection-pool');
	expect(resumeWorkshopLink()?.href).toBe('/workshops/new-grad/catalog?workload=connection-pool');
	rememberChapter(catalog, second);
	write('workload:v1:' + second + ':passed', '1');
	expect(continueChapter(catalog)).toBe('/workshops/new-grad/catalog');
});

it('offers unfinished goals after an out-of-order pass and stops when all goals are complete', () => {
	const [first, second] = catalog.workloads;
	expect(nextChapterWorkload(catalog, second, [second])).toBe(first);
	expect(nextChapterWorkload(catalog, first, [first, second])).toBeUndefined();
});

it.each(['cache-expiry', 'render-priority', 'moonberry-pi'])('does not resume retired workshop %s', id => {
	write('last-workshop', id);
	expect(resumeWorkshopLink()).toBeUndefined();
});

it('does not resume a hidden chapter', () => {
	write('last-workshop', 'redis-hot-key');
	expect(resumeWorkshopLink()).toBeUndefined();
});
