/** One build per shift, never loaded by the playable course. */
export const lineWins: Record<string, number[]> = {
	'render-farm/1': [1, 0, 0, 0],
	'render-farm/2': [1, 1, 0, 0],
	'render-farm/3': [1, 1, 0, 1],
	'upload-intake/1': [1, 1, 0, 0, 0, 0],
	'upload-intake/2': [1, 1, 2, 0, 0, 0],
	'upload-intake/3': [1, 1, 2, 0, 1, 1],
	'receipts/1': [1, 2, 1, 1, 0],
	'receipts/2': [1, 2, 1, 2, 2],
	'celebrity/1': [0, 0, 0, 0, 1, 0],
	'celebrity/2': [2, 1, 2, 0, 1, 1],
};
