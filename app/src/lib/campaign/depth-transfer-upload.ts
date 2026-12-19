import type { Board, Machine } from '../factory/topology';
import type { Settings } from './runtime';
import { uploadService, type UploadFile, type UploadPlan } from '../game/upload-service';

export const uploadTick = 250;
const file = (name: string, size: number, start: number, work: number, cancelAt?: number): UploadFile => ({
	name,
	size,
	start,
	work,
	cancelAt,
});
type Installation = Pick<UploadPlan, 'api' | 'fiber' | 'workers' | 'broker' | 'db'>;
export function uploadIntake(s: Settings, board?: Board, installation?: Installation) {
	const large = s.batch === 'large',
		panel = s.batch === 'panel',
		inline = s.mode === 'Inline';
	const files: UploadFile[] = large
		? [
				file('Keynote.mov', 16, 0, 1250),
				file('Opening.mov', 12, 0, 1250),
				file('Trailer.mov', 16, 250, 1250),
				file('Retake.mov', 16, 250, 1250, 6),
			].map((file, i) => ({ ...file, clientName: 'Editor ' + (i + 1) }))
		: panel
			? [1250, 1750, 1250, 1500, 1250, 1750, 1250, 1250].map((work, i) => ({
					clientId: 'panel', clientName: 'Judge',
					...file(
						['Ada', 'Bo', 'Inez', 'Luna', 'Kai', 'Zoe', 'Mika', 'Sol'][i] + '.png',
						4,
						i < 6 ? i * 35 : 950 + (i - 6) * 60,
						work,
					),
				}))
			: ['Ada', 'Bo', 'Inez', 'Luna'].map((name, i) => ({ ...file(name + '.png', 4, i * 250, 1000), clientName: name }));
	if (panel) files[6].announcement = 'Mika and Sol start uploading';
	if (large) files[3].announcement = 'Retake.mov starts uploading';
	const machine = (kind: Machine['kind']): Machine => ({ id: kind, label: kind, kind, level: 1, x: 0, y: 0 });
	const installed = installation ?? {
		api: machine('app'),
		fiber: 'clients',
		broker: inline ? undefined : 'queue',
		db: large || panel ? machine('primary') : undefined,
		workers: [{ id: 'worker', slots: Number(s.connectedWorkers ?? 2), writes: true }],
	};
	return uploadService({
		...installed,
		board: board ?? { nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		files,
		ackMs: 500,
		delayMs: 600,
		deadline: large ? 6000 : panel ? 8000 : 4500,
		duration: panel ? 10000 : 7000,
		memoryLimit: large ? 8 : undefined,
		// An indexed lookup or status update takes 15% of a standard database operation.
		queryWork: 0.15,
		maxWait: 100,
		chunk: 2,
		tick: uploadTick,
		clients: panel ? 4 : large ? 1 : 0,
		stagger: 9,
		interval: Number(s.poll ?? 500),
		backoff: s.backoff === 'Back off',
		stream: s.transport === 'Stream chunks',
		discard: s.cleanup === 'Discard staged chunks',
		early: s.mode === 'Before handoff',
		inline,
	});
}
