import type { Installed, Tool } from './equipment';

export type WorkshopStep =
	| { kind: 'build'; tool: Tool; text: string }
	| { kind: 'inspect'; station: Installed; point: string; text: string }
	| { kind: 'measure'; text: string };

export function measureStep(text = 'Select Measure to check the customer goals.'): WorkshopStep {
	return { kind: 'measure', text };
}
