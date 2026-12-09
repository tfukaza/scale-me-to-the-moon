/** Placement can restart only after the object index is available. Age is in sim seconds. */
export const storageRecoverySeconds = 22;
export function storageRecovery(age: number) {
	const active = age >= 0 && age < storageRecoverySeconds;
	return { index: !active || age >= 11, placement: !active };
}
