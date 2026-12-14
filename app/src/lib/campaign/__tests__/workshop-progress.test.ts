import { afterEach, expect, it } from 'vitest';
import { remove, write } from '../progress';
import { guidedWorkshops, rememberWorkshopProgress, resumeWorkshopLink } from '../workshop-progress';
import {
	chapterKey, continueChapter, nextChapterWorkload, rememberChapter, playthrough,
	restartCompleted, scenarioLink, chapterStatus, workloadPassKey, passedWorkload,
} from '../chapter-progress';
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
	write('last-workshop', 'watch-party');
	expect(resumeWorkshopLink()).toBeUndefined();
});

it('credits the old acknowledgement exercise only on the original playthrough', () => {
	const chapter = chapters.find(c => c.id === 'receipts')!;
	write(workloadPassKey('worker-ack'), '1');
	expect(chapterStatus(chapter)).toEqual({passed:1,complete:false});
	expect(continueChapter(chapter)).toContain('dead-letters');
	remove(workloadPassKey('worker-ack'));
});

it.each(['catalog', 'guestbook', 'blog-data', 'byline', 'dispatch','fulfillment','edge-cdn','public-market','night','blog','seats','premiere','on-call', 'upload-intake', 'receipts', 'video-site'])(
	'restarts %s once and separates replay progress from historical passes', id => {
		const chapter = chapters.find(c => c.id === id)!;
		const [first, second] = chapter.workloads;
		const key = chapterKey(chapter);
		const design = key + (chapter.separateBoards ? ':' + first : '') + ':design';
		const guide = 'guide:v1:' + first + (id === 'receipts' ? ':opening' : ':looked');
		const save = playthrough(chapter);
		save.write(design, 'old board');
		save.write(guide, '1');
		restartCompleted(chapter);
		expect(playthrough(chapter).read(design)).toBe('old board');
		for (const goal of chapter.workloads) save.write(workloadPassKey(goal), '1');
		rememberChapter(chapter, chapter.workloads[chapter.workloads.length - 1]);
		expect(scenarioLink(chapter)).toMatch(/\?restart=1$/);
		restartCompleted(chapter);
		const replay = playthrough(chapter);
		expect(replay.read(design)).toBeNull();
		expect(replay.read(guide)).toBeNull();
		expect(passedWorkload(first)).toBe(true);
		expect(chapterStatus(chapter).passed).toBe(0);
		expect(scenarioLink(chapter)).not.toContain('?');
		replay.write(design, 'new board');
		replay.write(workloadPassKey(first), '1');
		expect(playthrough(chapter).read(design)).toBe('new board');
		if (second) expect(scenarioLink(chapter)).toContain('?workload=' + second);
		for (const goal of chapter.workloads) replay.write(workloadPassKey(goal), '1');
		expect(chapterStatus(chapter).complete).toBe(true);
		restartCompleted(chapter);
		expect(playthrough(chapter).read(design)).toBeNull();
		expect(chapterStatus(chapter).passed).toBe(0);
		for (const item of [design, guide, ...chapter.workloads.map(workloadPassKey)]) {
			save.remove(item);
			replay.remove(item);
		}
		remove(key + ':last');
		remove(key + ':replay');
	}
);

it('keeps previous Festival results without skipping the new publishing lessons', () => {
	const festival = chapters.find(c => c.id === 'edge-cdn')!;
	const last = chapterKey(festival) + ':last';
	write(last, 'edge-cdn');
	write('workload:v1:edge-ticket:passed', '1');
	write('workload:v1:edge-cdn:passed', '1');
	try {
		expect(passedWorkload('edge-cdn')).toBe(true);
		expect(chapterStatus(festival)).toEqual({ passed: 0, complete: false });
		expect(scenarioLink(festival)).toBe('/workshops/new-grad/edge-cdn');
	} finally {
		remove(last);
		remove('workload:v1:edge-ticket:passed');
		remove('workload:v1:edge-cdn:passed');
	}
});

it('keeps old Tiny Orbit wins in history while separating new attempts and replays', () => {
	const links = chapters.find(c => c.id === 'short-links')!;
	const shards = chapters.find(c => c.id === 'sharding')!;
	const old = [...links.workloads, ...shards.workloads].map(id => 'workload:v1:' + id + ':passed');
	const last = 'chapter:v1:short-links:last';
	try {
		for (const key of old) write(key, '1');
		write(last, 'creator-links');
		expect(passedWorkload('split-links')).toBe(true);
		expect(chapterStatus(shards).complete).toBe(false);
		expect(scenarioLink(links)).toBe('/workshops/new-grad/short-links');
		for (const id of links.workloads) write(workloadPassKey(id), '1');
		expect(scenarioLink(links)).toContain('restart=1');
		restartCompleted(links);
		expect(chapterStatus(links).passed).toBe(0);
		expect(passedWorkload('follow-link')).toBe(true);
	} finally {
		for (const key of [...old, last, ...links.workloads.map(workloadPassKey),
			chapterKey(links) + ':last', chapterKey(links) + ':replay']) remove(key);
	}
});
