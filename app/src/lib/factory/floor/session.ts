import { districts, type DistrictId } from './catalog';
import { FactoryDistrict } from './factory-districts';
import { GrowthDistrict } from './sandbox-district';
import { ActivityDistrict, ClickDistrict, IncidentDistrict, RenderDistrict } from './workshop-districts';
import { ClusterDistrict } from './cluster-district';
import { playSeconds, type FloorTrial } from './trial';

export function makeTrial(drill: string): FloorTrial {
	switch (drill) {
		case 'blog':
		case 'catalog':
		case 'fiber': return new FactoryDistrict(drill);
		case 'growth': return new GrowthDistrict();
		case 'render': return new RenderDistrict();
		case 'clicks': return new ClickDistrict();
		case 'activity': return new ActivityDistrict();
		case 'deployment': return new ClusterDistrict();
		default: return new IncidentDistrict(drill);
	}
}

/** A drill retains its experiment for this session while the player visits other districts. */
export class FloorSession {
	district: DistrictId = 'publishing';
	drill = 'blog';
	private readonly trials = new Map<string, FloorTrial>();
	get active() {
		return districts.find(item => item.id === this.district)!;
	}
	get current() {
		let trial = this.trials.get(this.drill);
		if (!trial) {
			trial = makeTrial(this.drill);
			this.trials.set(this.drill, trial);
		}
		return trial;
	}
	visit(district: DistrictId, drill?: string) {
		this.district = district;
		const options = this.active.drills;
		this.drill = options.find(item => item.id === drill)?.id ?? options[0].id;
	}
	reset(keep: boolean) {
		this.trials.set(this.drill, this.current.replay(keep));
	}
	compare() {
		const current = this.current;
		const baseline = makeTrial(this.drill);
		if (baseline instanceof ClusterDistrict) baseline.start();
		while (baseline.time < current.time && !baseline.done) playSeconds(baseline);
		const defaults = baseline.results?.() ?? baseline.view().stats;
		const actual = current.results?.() ?? current.view().stats;
		return actual.map((metric, index) => ({
			label: metric.label,
			baseline: String(defaults[index].value) + (defaults[index].unit ?? ''),
			current: String(metric.value) + (metric.unit ?? ''),
		}));
	}
}
