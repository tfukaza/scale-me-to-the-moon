import { afterEach, expect, it } from 'vitest';
import { remove, write } from '../progress';
import { guidedWorkshops, rememberWorkshopProgress, resumeWorkshopLink } from '../workshop-progress';
import { chapterKey, continueChapter, nextChapterWorkload, rememberChapter } from '../chapter-progress';
import { chapters } from '../chapters';

const workshop = { id: guidedWorkshops[0] };
const catalog = chapters.find((chapter) => chapter.id === 'catalog')!;

afterEach(() => {
	remove('last-workshop');
	remove(chapterKey(catalog) + ':last');
	for (const id of catalog.workloads) remove('workload:v1:' + id + ':passed');
});

it('continues the active board through its scenario URL', () => {
	rememberWorkshopProgress(workshop);
	expect(resumeWorkshopLink()).toEqual({ title: 'Catalog launch', href: '/workshops/new-grad/catalog' });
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
