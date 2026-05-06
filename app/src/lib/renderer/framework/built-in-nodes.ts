import { defineNode } from './node-registry';
import { CONTAINER_HEADER_H, PIPELINE_BOTTOM_RESERVE } from '../../game/layout';

/**
 * Registers per-NodeType schemas at module load. Importing this module
 * (e.g. from renderer.ts) populates the registry; no exports are needed
 * — the side effect IS the registration.
 *
 * Add new node types here. Adding a new container type means adding one
 * defineNode call below and a renderer subclass — no edits to the
 * GameRenderer dispatch.
 */

// ─── Container nodes ───

defineNode('server', {
	layout: 'container',
	defaultSize: { width: 1080, height: 1300 },
	header: 'normal',
	slots: {
		header: {
			region: 'top',
			height: CONTAINER_HEADER_H,
		},
		// Bottom-reserved area for the embedded SQLite + 127.0.0.1 loopback
		// adapter visuals. Pipelines fit in the middle slot above.
		storage: {
			region: 'bottom',
			height: PIPELINE_BOTTOM_RESERVE,
		},
		pipelines: {
			region: 'middle',
			layout: 'flow-rows',
		},
		// Boundary 10.0.0.2 NIC anchor — port placement aligns with the
		// pipelines slot center via `alignWith`.
		'adapter-in': {
			region: 'left-edge',
			height: 60,
			alignWith: 'pipelines',
		},
	},
});

defineNode('internet', {
	layout: 'container',
	defaultSize: { width: 720, height: 460 },
	header: 'normal',
	slots: {
		header: { region: 'top', height: CONTAINER_HEADER_H },
		body:   { region: 'middle' },
	},
});

// ─── Simple nodes (160×120 default body) ───

const SIMPLE_DEFAULT = { width: 160, height: 120 };

defineNode('gateway',      { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('database',     { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('firewall',     { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('loadbalancer', { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('cache',        { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('queue',        { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('worker',       { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
defineNode('cdn',          { layout: 'simple', defaultSize: SIMPLE_DEFAULT, header: 'none' });
