import { ClickLedger } from './reporting';
import { ReportChannel, newChannel } from './report-channel';

/** Identical arrivals and two workers in every run. Allow accepted work to drain after 01:00. */
export function compareCampaign() {
	return [
		{ name: 'Baseline', buffer: 8, rate: 4 },
		{ name: 'Larger durable queue', buffer: 80, rate: 4 },
		{ name: 'Wider link', buffer: 8, rate: 16 },
	].map((layout) => {
		const ledger = new ClickLedger(),
			link = newChannel(layout.rate, 4);
		let onTime = 0;
		for (let t = 0; t < 120; t++) {
			const channel = new ReportChannel(link, true, 'Reporting store', 'test');
			const volume = t >= 60 ? 0 : t >= 48 ? 20 : 3;
			ledger.process({ mode: 'buffered', buffer: layout.buffer }, volume, 2, true, true, 1, false, {
				channels: [channel],
				route: channel,
			});
			if (t === 59) onTime = ledger.counted;
		}
		return {
			...layout,
			arrived: ledger.arrived,
			redirected: ledger.acknowledged,
			onTime,
			late: ledger.counted - onTime,
		};
	});
}
