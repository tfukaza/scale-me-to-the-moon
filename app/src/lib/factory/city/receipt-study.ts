import { setHandler } from './app-program';
import type { Layout } from './network';
import type { CityWave } from './state';

export const receiptHosts = ['app', 'app-2'] as const;

/** Two public write contracts on the same installed gateways and host banks. */
export const receiptTraffic = [
	{ operation: 'publish', from: 0, until: 29, perSecond: 1, promiseMs: 240, requireReplicaAck: true },
	{ operation: 'shorten', from: 0, until: 29, perSecond: 1, promiseMs: 167 },
] satisfies readonly CityWave[];

export function receiptStudy(layout: Layout) {
	for (const unit of layout.units) {
		if (unit.role !== 'app') continue;
		const fitted = receiptHosts.some(id => unit.id === id);
		if (fitted) unit.level = 3;
		for (const { operation } of receiptTraffic) unit.operations = setHandler(unit, operation, fitted);
	}
	return layout;
}
