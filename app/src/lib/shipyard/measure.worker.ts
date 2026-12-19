import { lineBuffers, runLine, type LineProgram, type LineHost } from '../game/infrastructure/service-line';
import type { Demand } from '../game/infrastructure/plan';

self.onmessage = ({
	data,
}: MessageEvent<{
	hosts: LineHost[];
	demand: Demand;
	seed: number;
	program: LineProgram;
}>) => {
	const { hosts, demand, seed, program } = data;
	const line = runLine(hosts, demand, seed, program);
	self.postMessage(line, { transfer: lineBuffers(line) });
};
