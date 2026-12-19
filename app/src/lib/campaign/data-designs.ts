import * as returns from './returns-design';
import * as growth from './growth-design';
import * as storage from './storage-design';
import * as replicas from './replicas-design';
import * as links from './links-design';
import * as feeds from './feeds-design';
import { chapters } from './chapters';

export const dataDesigns = [replicas, links, feeds, storage, growth, returns];
export const designFor = new Map<string, typeof dataDesigns[number]>();
for (const chapter of chapters) {
	const design = dataDesigns.find(entry => entry.profiles[chapter.id]);
	if (design) for (const id of chapter.workloads) designFor.set(id, design);
}
