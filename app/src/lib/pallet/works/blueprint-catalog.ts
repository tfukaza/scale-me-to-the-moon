export const pipeColors = ['Purple', 'Green', 'Orange'] as const;
const pipeNames = new Map<string, string>(pipeColors.map(color => [color, color + ' pipe']));

export function pipeName(cargo?: string) {
	return cargo === undefined ? undefined : pipeNames.get(cargo);
}
