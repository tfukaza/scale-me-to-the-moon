import { chapterHref, chapterLocation, currentGoal, type Chapter } from './chapters';
import { read, write, remove } from './progress';
import { tierAvailable } from './availability';

export const chapterKey = (chapter: Chapter) => (chapter.id === 'agent-platform' ? 'chapter:v2:' : chapter.id === 'short-links' ? 'chapter:v3:' : 'chapter:v1:') + chapter.id;
const replayKey = (chapter: Chapter) => chapterKey(chapter) + ':replay';

// Each replay reuses the same storage slots. A generation separates fresh state
// from earlier playthroughs without deleting historical passes or scorecards.
export function playthrough(chapter: Chapter) {
	const generation = read(replayKey(chapter)) ?? undefined;
	const slot = (key: string) => 'replay:' + chapter.id + ':' + key;
	const prefix = generation + ':';
	return {
		generation,
		read(key: string) {
			if (!generation) return read(key);
			const value = read(slot(key));
			return value?.startsWith(prefix) ? value.slice(prefix.length) : null;
		},
		write(key: string, value: string) {
			if (generation) write(slot(key), prefix + value);
			else write(key, value);
		},
		remove(key: string) {
			remove(generation ? slot(key) : key);
		},
	};
}

export function restartCompleted(chapter: Chapter) {
	if (!chapterStatus(chapter).complete) return;
	write(replayKey(chapter), String(Number(read(replayKey(chapter))) + 1));
	rememberChapter(chapter, chapter.workloads[0]);
}

export function scenarioLink(chapter: Chapter, fallback = chapter.workloads[0]) {
	return chapterStatus(chapter).complete ? chapterHref(chapter) + '?restart=1' : continueChapter(chapter, fallback);
}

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
	// Old Festival saves predate opening day and the gallery. Keep their history,
	// but do not resume midway through the revised sequence.
	const legacyFestival = chapter.id === 'edge-cdn' && !playthrough(chapter).read(workloadPassKey('edge-opening'));
	const current = legacyFestival ? chapter.workloads[0] : last && chapter.workloads.includes(last) ? last : fallback;
	const passed = passedChapterWorkloads(chapter);
	const workload = passed.includes(current) ? nextChapterWorkload(chapter, current, passed) : current;
	return chapterHref(chapter, workload);
}
export const workloadPassKey = (id: string) =>
	(['split-links','big-publisher','hot-link'].includes(id) ? 'workload:v4:' : id === 'keyed-order' ? 'workload:v2:' : id === 'edge-ticket' || ['edge-cdn', 'follow-link', 'creator-links', 'split-links'].includes(id) ? 'workload:v3:' : 'workload:v1:') + id + ':passed';
export function passedWorkload(id: string) {
	return read(workloadPassKey(id)) === '1' || read('workload:v1:' + id + ':passed') === '1';
}
export function passedChapterWorkloads(chapter: Chapter) {
	const current = playthrough(chapter);
	return chapter.workloads.filter(id => current.read(workloadPassKey(id)) === '1' ||
		// A previous Worker recovery pass covered the same acknowledgement and deduplication decision.
		(id === 'idempotent-writes' && current.read(workloadPassKey('worker-ack')) === '1'));
}
export function chapterStatus(chapter: Chapter) {
	const passed = passedChapterWorkloads(chapter).length;
	return { passed, complete: passed === chapter.workloads.length };
}
export function lastChapterLink() {
	const location = chapterLocation(currentGoal(read('last-workshop') ?? ''));
	if (!location || location.chapter.hidden || !tierAvailable(location.chapter.tier)) return;
	return { title: location.chapter.title, href: scenarioLink(location.chapter, location.workload) };
}
