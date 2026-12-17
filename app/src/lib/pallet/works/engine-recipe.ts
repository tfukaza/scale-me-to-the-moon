// The two mixed pairs share a finished housing. A press stroke needs
// the exact ingredients until the ram closes over them.
export const engineRecipes = [
	{ tank: 1, nozzle: 1, housing: 0 },
	{ tank: 1, nozzle: 2, housing: 1 },
	{ tank: 2, nozzle: 1, housing: 1 },
	{ tank: 2, nozzle: 2, housing: 2 },
] as const;
