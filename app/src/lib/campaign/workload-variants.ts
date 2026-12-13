import { blogProfiles } from './blog-workloads';

export interface WorkloadVariant {
	readonly key: string;
	readonly label: string;
	readonly graded: string;
	readonly choices: readonly string[];
}

const packetArrivals = { key: 'arrivals', label: 'Arrival pattern', graded: 'Sharp burst', choices: ['Sharp burst', 'Paced'] };
export const workloadVariants: Readonly<Partial<Record<string, WorkloadVariant>>> = {
	'blog-schema-design': { key: 'profile', label: 'Blog traffic', graded: 'Read surge', choices: blogProfiles },
	'edge-cdn': { key: 'regions', label: 'Audience', graded: 'Two locations', choices: ['Two locations', 'One location'] },
	'send-buffer': packetArrivals,
	'packet-budget': packetArrivals,
	'shared-workers': { key: 'rush', label: 'Premiere web rush', graded: 'Overlaps rendering', choices: ['Overlaps rendering', 'At opening'] },
};

export function variantSettings(variant: WorkloadVariant | undefined, choice: string | undefined) {
	return variant ? { [variant.key]: choice !== undefined && variant.choices.includes(choice) ? choice : variant.graded } : {};
}
