import { Sandbox } from '../sandbox';

export function connectedSandbox(seed: number) {
	const sim = new Sandbox(seed);
	sim.connect('clients', 'router1');
	return sim;
}
