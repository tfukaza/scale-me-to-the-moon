import { describe, expect, it } from 'vitest';
import { batches, JobNetwork, jobSampleMs } from '../job-network';
import { allChapterGoals } from '../installed-profiles';
import type { Installation } from '../equipment';
import { starterInstallation } from '../workshop-design';
import { solve } from './lab-solutions';

function boards() {
	const out: { id: string; name: string; board: Installation }[] = [];
	for (const chapter of allChapterGoals) for (const id of chapter.workloads) {
		if (!batches[id]) continue;
		const solved = starterInstallation(chapter, id);
		solve(id, solved);
		out.push({ id, name: 'starter', board: starterInstallation(chapter, id) }, { id, name: 'solved', board: solved });
	}
	return out;
}
const readings = (net: JobNetwork) => JSON.stringify([net.metrics(), net.evidence()]);

describe('JobNetwork', () => {
	it('covers every job goal', () => {
		expect(new Set(boards().map(entry => entry.id))).toEqual(new Set(Object.keys(batches)));
	});

	it('ends with the same readings however finely its clock is advanced', () => {
		for (const { id, name, board } of boards()) {
			const batch = batches[id], end = batch.end * 1000;
			const stepped = new JobNetwork(board, batch);
			for (let ms = jobSampleMs; ms <= end + jobSampleMs; ms += jobSampleMs) stepped.advanceTo(ms);
			const coarse = new JobNetwork(board, batch);
			for (let ms = 0; ms <= end; ms += 3000) coarse.advanceTo(Math.min(ms + 3000, end + jobSampleMs));
			const once = new JobNetwork(board, batch);
			once.advanceTo(end + jobSampleMs);
			expect(readings(coarse), id + ' ' + name + ' in 3 s strides').toBe(readings(stepped));
			expect(readings(once), id + ' ' + name + ' in one stride').toBe(readings(stepped));
		}
	});

	it('measures worker time exactly', () => {
		const { board } = boards().find(entry => entry.id === 'worker-capacity' && entry.name === 'solved')!;
		const net = new JobNetwork(board, batches['worker-capacity']);
		net.advanceTo(batches['worker-capacity'].end * 1000 + jobSampleMs);
		const metrics = net.metrics();
		// Eight previews of 1 s and eight HD copies of 4 s are 40 s of work, whatever the number of slots.
		const slots = board.nodes.filter(node => node.tool === 'encode').reduce((sum, node) => sum + node.level, 0);
		const clock = batches['worker-capacity'].end * 1000 + jobSampleMs;
		expect(metrics['Jobs finished']).toBe(16);
		expect(metrics['Worker utilization (%)']).toBe(Math.round(100 * 40_000 / (clock * slots)));
	});

	it('ends a job refused at the door at the moment it is refused', () => {
		const { board } = boards().find(entry => entry.id === 'private-render' && entry.name === 'solved')!;
		const net = new JobNetwork(board, batches['private-render']);
		// The second upload arrives at 3 s, while public ingress is offline.
		net.advanceTo(3000 + jobSampleMs);
		const refused = net.evidence()[0].rows[1];
		expect(refused[4]).toBe('Ingress offline');
		expect(net.traffic.stays.some(stay => stay.id === 1)).toBe(false);
	});
});
