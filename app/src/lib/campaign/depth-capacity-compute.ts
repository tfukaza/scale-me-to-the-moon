import type { Model } from './experiment';

export const sharedCompute: Model = settings => {
	const reserved = Number(settings.slots);
	const flexible = settings.allocation === 'Lend idle slots';
	const total = Number(settings.pool ?? 3);
	const webDeadline = 300, premiere = 2000;
	const surgeAt = settings.rush === 'Overlaps rendering' ? 1600 : premiere;
	const profiles = [
		{ name: 'Regular', clips: 2, webRush: false },
		{ name: 'Premiere', clips: 4, webRush: true },
	].map(profile => ({ ...profile, waiting: Array.from({ length: profile.clips }, (_, index) => index + 1),
		workers: Array.from({ length: total }, () => ({ kind: 'Idle', finish: 0, id: 0, arrived: 0 })),
		readers: [] as { id: number; at: number }[], offered: 0, timely: 0, served: 0, previews: 0, opening: 0,
		atRush: [] as string[], firstLate: '', firstMissedPreview: 0 }));
	let practicing = false;
	function step(time: number) {
		for (const profile of profiles) {
			if (!practicing) {
				// Both ticket forecasts contain the same ten advance readers and 25 groups of three buyers.
				const advance = time < 2000 && time % 200 === 0 ? 1 : 0;
				const wave = time >= surgeAt && time < surgeAt + 2500 ? 3 : 0;
				const arrivals = profile.webRush ? advance + wave : Number(time < 4500);
				for (let i = 0; i < arrivals; i++)
					profile.readers.push({ id: ++profile.offered, at: time });
			}
			for (const slot of profile.workers) {
				if (slot.kind === 'Idle' || time < slot.finish) continue;
				if (slot.kind === 'Film') {
					profile.previews++;
					if (time <= premiere) profile.opening++;
				} else {
					profile.served++;
					if (time - slot.arrived <= webDeadline) profile.timely++;
					else if (!profile.firstLate) profile.firstLate = 'Reader ' + slot.id + ' arrived at ' + slot.arrived + ' ms and received a reply at ' + time + ' ms.';
				}
				slot.kind = 'Idle';
			}
			for (const [i, slot] of profile.workers.entries()) {
				if (slot.kind !== 'Idle') continue;
				const film = i < reserved ? profile.waiting.shift() : undefined;
				if (film !== undefined) {
					Object.assign(slot, { kind: 'Film', id: film, finish: time + 1000 });
				} else if (i >= reserved || flexible) {
					const browser = profile.readers.shift();
					if (browser !== undefined) Object.assign(slot, { kind: 'Web', id: browser.id, arrived: browser.at, finish: time + 100 });
				}
			}
			if (time === surgeAt) profile.atRush = profile.workers.map((slot, i) =>
				slot.kind === 'Film' ? 'Rendering preview ' + slot.id + ' until ' + slot.finish + ' ms'
					: slot.kind === 'Web' ? 'Serving reader ' + slot.id
					: i < reserved && !flexible ? 'Idle · reserved for rendering' : 'Idle · available');
			if (time === premiere && profile.opening < profile.clips)
				profile.firstMissedPreview = profile.opening + 1;
		}
	}
	return {roles: ['Web visitor','Film uploader'], practice: (role,count) => {
		practicing = true;
		for (const p of profiles) {
			p.waiting.length = 0;
			for (let i = 0; i < count; i++) {
				if (role === 'Film uploader') p.waiting.push(i + 1);
				else p.readers.push({ id: i + 1, at: 0 });
			}
		}
		for (let t = 0; t <= premiere; t += 100) step(t);
		return profiles.map(p => p.name + ' · ' + (role === 'Film uploader' ? p.opening + '/' + count + ' previews ready' : p.timely + '/' + count + ' timely replies'));
	}, step,
		apply() {},
		metrics: () => {
			const [regular, rush] = profiles;
			const pct = (grade: typeof regular) => grade.offered ? grade.timely * 100 / grade.offered : 0;
			return { 'Regular timely web replies (%)': pct(regular), 'Premiere timely web replies (%)': pct(rush),
				'Worker lease (credits)': total, 'Premiere web rush starts (s)': surgeAt / 1000,
				'Regular previews by 2 s': regular.opening, 'Premiere previews by 2 s': rush.opening,
				'Regular web requests offered': regular.offered, 'Premiere web requests offered': rush.offered,
				'Regular web replies delivered': regular.served, 'Premiere web replies delivered': rush.served,
				'Regular late or unfinished web requests': regular.offered - regular.timely,
				'Premiere late or unfinished web requests': rush.offered - rush.timely };
		},
		evidence: () => profiles.map(profile => {
			const pending = profile.readers[0];
			const issue = profile.firstMissedPreview ? 'Preview ' + profile.firstMissedPreview + ' was unfinished at the 2 s opening.'
				: profile.firstLate || (pending && 'Reader ' + pending.id + ' was still waiting at close.') || undefined;
			return { title: profile.name + ' worker schedule', issue, columns: ['Observation', 'Result'],
				rows: [
					['At rush start', surgeAt + ' ms'],
					...profile.atRush.map((status, i) => ['Worker ' + (i + 1), status]),
					['Previews by opening', profile.opening + '/' + profile.clips],
					['Readers within 300 ms', profile.timely + '/' + profile.offered],
					['First late reply', profile.firstLate || 'None recorded'],
					['Leased worker credits', String(total)],
				] };
		}).sort((a,b) => Number(!!b.issue) - Number(!!a.issue)),
		visuals: () => profiles.flatMap(profile => [
			{ label: profile.name + ' · Workers', tiles: profile.workers.map((slot, index) =>
				(index + 1) + ' ' + (slot.kind === 'Film' ? 'Film ' + slot.id : slot.kind === 'Idle' && index < reserved && !flexible ? 'Reserved' : slot.kind)),
				detail: profile.readers.length + ' web requests waiting · ' + profile.waiting.length + ' films waiting' +
					(profile.webRush ? ' · Web rush at ' + surgeAt / 1000 + ' s' : '') },
			{ label: profile.name + ' · Customers', detail: profile.timely + '/' + profile.offered + ' web replies within 300 ms · ' +
				profile.opening + '/' + profile.clips + ' previews by 2 s', status: profile.readers.length > 3 ? 'waiting' : undefined },
		]),
	};
};

