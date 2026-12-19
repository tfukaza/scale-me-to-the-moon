import type { Playback } from './playback';

/** The physical queue is the common entry point for a press and a
 * batch Job. Leave other installations on their existing instruments. */
export function assemblyFloor(play: Playback) {
	const { assembly, receipt, shift, stations } = play;
	if (!assembly) return;
	const broker = stations.findIndex(s => s.broker);
	if (broker < 0) return;
	const { sockets } = shift.card;
	const job = sockets.find(s => s.podControl === 'parallel');
	const host = sockets.find(s => s.podControl === 'hardware');
	const terminal = assembly.kits.find(v => v.product === 'rendered')?.queued.from;
	if (job && host && terminal !== undefined && receipt.fitted?.[host.pad]?.host)
		return { controller: job.pad, rack: host.pad, broker, terminal };

	if (receipt.fitted?.some(f => f?.fixedPods)) return;
	const controller = sockets.find(s => s.podGauge?.axis === 'copies');
	const rack = sockets.find(s => s.podGauge?.axis === 'units');
	if (controller && rack && sockets.every(s => s === controller || s === rack))
		return { controller: controller.pad, rack: rack.pad, broker };
}
