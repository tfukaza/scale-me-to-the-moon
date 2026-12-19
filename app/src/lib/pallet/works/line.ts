import type { Line } from './types';
import { Tape, configure, type LineCard } from './line-core';
import { withServerPool, dispatch, fulfillment, premiere, renderFarm, receipts } from './line-cards';
import { runJobs } from './line-jobs';
import { runFeed, readingList, celebrity, growth } from './line-feed';
import { runUpload, uploads } from './line-upload';

export type { LineCard };
export const line: Line<LineCard> = {
	extra: new Map([[celebrity[1], growth]]),
	cards: [
		withServerPool(dispatch),
		...fulfillment.map(withServerPool),
		...readingList,
		...premiere,
		...renderFarm,
		...uploads,
		...receipts.map(withServerPool),
		...celebrity,
	],
	run(card, pins, seed) {
		const plan = configure(card, pins);
		const batch = card.load;
		const tape = new Tape(batch.duration);
		switch (batch.mode) {
			case 'jobs':
				runJobs(batch, plan, seed, tape);
				break;
			case 'projection':
				runFeed(batch, plan, seed, tape);
				break;
			case 'ingest':
				runUpload(batch, plan, seed, tape);
				break;
		}
		return tape.receipt(card.goals);
	},
};
