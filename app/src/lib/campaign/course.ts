// The chapters that run on the live floor, in play order.
import type { LiveChapter, LiveLevel } from './level';
import { levelKey } from './level';
import { basics, newGrad } from './new-grad';
import { junior } from './junior';
import { dataStores } from './data-stores';
import { senior } from './senior';
import { staff } from './staff';

export const liveChapters: readonly LiveChapter[] = [basics, newGrad, junior, dataStores, senior, staff];

/** Every level with its chapter and progress key, in play order. */
export const liveCourse: readonly { chapter: LiveChapter; level: LiveLevel; key: string }[] =
	liveChapters.flatMap(chapter => chapter.levels.map(level => ({ chapter, level, key: levelKey(chapter, level) })));
