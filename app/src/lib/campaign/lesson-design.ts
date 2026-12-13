import { attach, install, type Installation, type Tool } from './equipment';
import { recipeControl } from './workshop-design';

export interface Lesson {
	title: string;
	concept: string;
	setup: string;
	control: string;
	options: readonly string[];
	metric: string;
	explain: string;
	transfer: string;
	configure: (board: Installation, choice: number) => void;
	variant?: string;
	comparison?: { metric: string; label: string; unit?: string }[];
}
export interface LessonHandoff {
	tool: Tool;
	alternative?: Tool;
	field?: string;
}
export const node = (board: Installation, tool: Tool) =>
	board.nodes.find(machine => machine.tool === tool) ?? install(board, tool, 350, 390);
export function wire(board: Installation, ...path: Tool[]) {
	for (let i = 1; i < path.length; i++) attach(board, node(board, path[i - 1]), node(board, path[i]));
}
export function policy(board: Installation, id: string, tool: Tool, key: string, value: string) {
	node(board, tool).settings[recipeControl(id, key)] = value;
}
export function lab(
	title: string, concept: string, setup: string, control: string, options: string[], metric: string,
	explain: string, transfer: string, configure: Lesson['configure'], variant?: string,
): Lesson {
	return { title, concept, setup, control, options, metric, explain, transfer, configure, variant };
}
