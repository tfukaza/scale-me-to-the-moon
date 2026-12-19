/** Inclusive deadline for measured results. Adding fractional service
 * times can leave a tie a couple of representable values above its due
 * time. Keep the original timestamps for all scheduling and replay. */
export function missedDeadline(at: number, due: number) {
	return at > due && at - due > 2 * Number.EPSILON * Math.abs(due);
}
