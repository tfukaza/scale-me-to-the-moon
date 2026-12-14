import type { AssignedPod } from './cluster';

// Pod cells use origin (32,41) and dock on the host at elevation 27 in workshop.js.
export const podSpriteX = 36;
export const podSpriteY = 50;
export const podInset = 100 - 22 - 41 - podSpriteY;

export function podHeight(phase: AssignedPod['phase']) {
	return phase === 'starting' ? 14 : 16;
}

export function podStackHeight(pods: readonly AssignedPod[], count = pods.length) {
	let height = 0;
	for (let i = 0; i < count; i++) height += podHeight(pods[i].phase);
	return height;
}

function textures(workload: AssignedPod['workload']) {
	const prefix = '/machines/pods/' + workload + '-';
	return {
		ready: prefix + 'ready.png', failed: prefix + 'failed.png', draining: prefix + 'draining.png',
		starting: Array.from({ length: 6 }, (_, i) => prefix + 'starting' + (i ? '-' + i : '') + '.png'),
	};
}
export const podArt = { web: textures('web'), render: textures('render') };
export const podArtUrls = Object.values(podArt).flatMap(set => [set.ready, set.failed, set.draining, ...set.starting]);

export function podUrl(pod: AssignedPod) {
	const set = podArt[pod.workload];
	return pod.phase === 'starting' ? set.starting[Math.round(5 * Math.max(0, Math.min(1, pod.startProgress ?? 0)))] : set[pod.phase];
}

export function podOpacity(phase: AssignedPod['phase'], now: number, still: boolean) {
	if (phase !== 'draining') return 1;
	if (still) return 0.55;
	return now % 500 < 275 ? 1 : 0.12;
}
