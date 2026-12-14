import { expect, it } from 'vitest';
import { ClusterTrial, hostId } from '../../factory/cluster';
import { clusterFloor } from '../model-floors';

it('reserves unleased cloud slots on the floor without allocating hosts or attaching cables', () => {
	const sim = new ClusterTrial();
	const slot = () => clusterFloor(sim).board.nodes.find((n) => n.id === hostId(1));
	expect(slot()).toBeUndefined();
	sim.setCloudAuto(true);
	const empty = slot()!;
	expect(empty.cluster?.kind).toBe('socket');
	expect(sim.snapshot().hosts).toHaveLength(1);
	expect(clusterFloor(sim).board.links.some((link) => link.includes(empty.id))).toBe(false);
	sim.provision(1, 'cloud');
	expect(slot()).toMatchObject({ x: empty.x, y: empty.y, art: 'node-cloud', cluster: { kind: 'host' } });
	sim.release(1);
	expect(slot()).toEqual(empty);
});
