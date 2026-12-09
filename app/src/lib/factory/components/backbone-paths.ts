export const repairSeconds = [22, 14, 7, 3] as const;
/** The secondary data path and an independently advertised DNS authority survive separately. */
export function backbonePaths(
	isolated: boolean,
	externalAuthority: boolean,
	secondaryTransit: boolean,
) {
	return { dns: !isolated || externalAuthority, primary: !isolated, secondary: secondaryTransit };
}
