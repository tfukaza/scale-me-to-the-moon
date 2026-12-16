import type { Mark, Receipt, SiteMap } from './types';

/** Prepare the deadline boundaries once per build. An upload that arrives
 * late can explain a miss only after it lands. Its source has already missed
 * the cut, even if a worker in a different room is doing the upload. */
export function poolReplay(site: SiteMap, receipt: Receipt) {
	const sources = new Map(receipt.rooms?.map((room) => [room.pad, room]));
	const cuts = receipt.checks.filter((check) => !check.bill);
	const deadlines = cuts.map((check) => Math.min(check.dueAt ?? receipt.duration, receipt.duration));
	const sections = site.sections.map((section) => {
		let missedAt = Infinity;
		for (const pad of section.pads) {
			const source = sources.get(pad);
			if (!source) continue;
			for (const [i, wave] of source.waves.entries()) {
				if (wave.onTime < wave.sent) missedAt = Math.min(missedAt, deadlines[i]);
			}
		}
		return { ...section, missedAt };
	});
	return { sources, cuts, sections, deadlines, first: Math.min(...deadlines), last: Math.max(...deadlines) };
}

/** Admission is visible immediately. The recorded wait belongs to pickup,
 * even though the final receipt describes it on the admission line. */
export function poolEntry(mark: Mark, now: number) {
	if (mark.op === 'wait') {
		const pickup = mark.queue ? mark.at + mark.queue.processor : mark.until;
		if (pickup !== undefined && now < pickup) return '#' + mark.deliveryId + ' · ' + mark.stage;
	}
	return mark.text;
}
