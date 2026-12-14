import * as replicas from './replicas-design';
import * as links from './links-design';
import * as feeds from './feeds-design';
import { chapters } from './chapters';

export const dataDesigns = [replicas, links, feeds];
export const designFor = new Map<string, typeof dataDesigns[number]>();
for (const chapter of chapters) {
	const design = dataDesigns.find(entry => entry.profiles[chapter.id]);
	if (design) for (const id of chapter.workloads) designFor.set(id, design);
}
