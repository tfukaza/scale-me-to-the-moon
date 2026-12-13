import { chapterHref, chapterLocation, type Chapter } from './chapters';
import { read, write } from './progress';
import { tierAvailable } from './availability';

export const chapterKey = (chapter: Chapter) => 'chapter:v1:' + chapter.id;
export function rememberChapter(chapter: Chapter, id: string) {
	write('last-workshop', id);
	write(chapterKey(chapter) + ':last', id);
	try {
		localStorage.setItem('moon-last-workshop', 'campaign');
	} catch {
		/* Session progress is still available. */
	}
}
export function nextChapterWorkload(chapter: Chapter, current: string, passed: readonly string[]) {
	const currentIndex = chapter.workloads.indexOf(current);
	return chapter.workloads.find((id, index) => index > currentIndex && !passed.includes(id))
		?? chapter.workloads.find((id) => !passed.includes(id));
}
export function continueChapter(chapter: Chapter, fallback = chapter.workloads[0]) {
	const last = read(chapterKey(chapter) + ':last');
	const current = last && chapter.workloads.includes(last) ? last : fallback;
	const passed = passedChapterWorkloads(chapter);
	const workload = passed.includes(current) ? nextChapterWorkload(chapter, current, passed) : current;
	return chapterHref(chapter, workload);
}
export const workloadPassKey = (id: string) => 'workload:v1:' + id + ':passed';
export function passedWorkload(id: string) {
	return read(workloadPassKey(id)) === '1';
}
export function passedChapterWorkloads(chapter: Chapter) {
	return chapter.workloads.filter(passedWorkload);
}
export function chapterStatus(chapter: Chapter) {
	const passed = passedChapterWorkloads(chapter).length;
	return { passed, complete: passed === chapter.workloads.length };
}
export function lastChapterLink() {
	const location = chapterLocation(read('last-workshop') ?? '');
	if (!location || location.chapter.hidden || !tierAvailable(location.chapter.tier)) return;
	return { title: location.chapter.title, href: continueChapter(location.chapter, location.workload) };
}
