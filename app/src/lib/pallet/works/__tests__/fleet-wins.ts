/** One passing arrangement per fleet card, in declaration order. */
export const fleetWins: readonly (readonly number[])[] = [
	[2, 0],
	[0, 4], // Scale up, then out
	[2, 1, 0],
	[2, 1, 1], // Host and power loss
	[1, 0],
	[1, 0], // Seat 17
	[3, 0, 4, 1, 1, 1],
	[0, 1, 2, 2, 1, 1], // Timed rental and reactive scaling
	[2, 3, 0, 4],
	[3, 4, 1, 3, 2], // Opening lead and the second rush
	[2, 0, 0, 0, 0],
	[2, 2, 0, 3, 1], // Buy or rent
	[2, 0, 2, 1, 3], // Payroll
	[1, 0, 0, 0, 1, 1],
	[1, 1, 0, 0, 1, 1], // Movement and spread
	[1, 1, 0, 2, 2, 2],
	[1, 1, 0, 2, 2, 2], // Both copy schedules
];
