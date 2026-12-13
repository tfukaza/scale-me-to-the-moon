import { recipes } from './catalog';
import { chapters, chaptersFor, chapterHref, chapterLocation, type Chapter } from './chapters';
import { drills } from '../redundancy/scenarios';
import { menuScenarios } from '../factory/scenario-menu';
import type { Tier } from './runtime';

const curriculumWorkloads = new Set(chapters.flatMap((c) => c.workloads));

/**
 * Curriculum chapters for a rank. Senior and Staff also list their standalone contracts and recipes,
 * one entry each, until they are organized into chapters.
 */
export function rankChapters(tier: Tier): readonly Chapter[] {
	const entries = new Map<string, Chapter>(chaptersFor(tier).map((c) => [c.id, c]));
	if (tier === 'New Grad' || tier === 'Junior') return [...entries.values()];
	for (const scenario of menuScenarios.filter((s) => s.difficulty === tier)) {
		if (curriculumWorkloads.has(scenario.id)) continue;
		const matches = recipes
			.filter((r) => r.tier === tier && r.configuration?.scenario === scenario.id && !curriculumWorkloads.has(r.id))
			.map((r) => r.id);
		entries.set(scenario.id, {
			id: scenario.id,
			tier,
			title: scenario.name,
			brief: scenario.description,
			workloads: matches.length ? matches : [scenario.id],
		});
	}
	const grouped = new Set([...entries.values()].flatMap((c) => c.workloads));
	for (const item of [...recipes, ...drills])
		if (item.tier === tier && !grouped.has(item.id) && !curriculumWorkloads.has(item.id))
			entries.set(item.id, { id: item.id, tier, title: item.title, brief: item.objective, workloads: [item.id] });
	return [...entries.values()];
}

export function rankChapterLocation(tier: Tier, id: string) {
	const location = chapterLocation(id);
	if (location) return location.chapter.tier === tier ? location : undefined;
	const chapter = rankChapters(tier).find((c) => c.id === id || c.workloads.includes(id));
	if (!chapter) return;
	const workload = chapter.workloads.includes(id) ? id : chapter.workloads[0];
	return { chapter, workload, href: chapterHref(chapter, workload) };
}
