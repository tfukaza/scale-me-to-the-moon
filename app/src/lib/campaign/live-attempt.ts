import { footprintOccupied, growDeckFor } from '../factory/topology';
import type { Entry, LiveCommand } from '../game/resources/migration';
import { attach, install, validInstallation, type Installation } from './equipment';
import { installedMission } from './workshop-run';
import { LinkMigration } from './migration-profile';
import { sources } from './growth-design';

export class LiveAttempt {
	readonly board: Installation;
	readonly run;
	readonly migration;
	readonly entries: Entry[] = [];
	readonly spare: string;

	constructor(
		readonly id: string,
		readonly checkpoint: Installation,
		readonly seed = 7143,
	) {
		this.board = structuredClone(checkpoint);
		this.spare = 'db' + (sources(id) + 1);
		this.run = installedMission(id, this.board).start({}, seed);
		if (!(this.run.live instanceof LinkMigration)) throw new Error('Invalid live installation');
		this.migration = this.run.live;
	}
	command(command: LiveCommand) {
		if (this.run.done) return false;
		if (command.type === 'build') {
			const { x, y, id } = command;
			if (
				id !== this.spare ||
				!Number.isFinite(x + y) ||
				footprintOccupied(this.board, command) ||
				!this.migration.command(command)
			)
				return false;
			growDeckFor(this.board, x);
			install(this.board, 'db', x, y, id);
		} else if (command.type === 'wire') {
			const app = this.board.nodes.find((n) => n.tool === 'app')!;
			const db = this.board.nodes.find((n) => n.id === command.id);
			if (!db || command.id !== this.spare || !attach(this.board, app, db)) return false;
			this.migration.command(command);
		} else if (!this.migration.command(command)) return false;
		this.entries.push({ at: this.run.time, command });
		return true;
	}
	save() {
		return JSON.stringify({
			version: 1,
			id: this.id,
			seed: this.seed,
			time: this.run.time,
			entries: this.entries,
			checkpoint: this.checkpoint,
		});
	}
	static restore(id: string, json: string) {
		const saved = JSON.parse(json);
		if (
			!validInstallation(saved.checkpoint, 'Junior') ||
			!Number.isSafeInteger(saved.seed) ||
			!Number.isInteger(saved.time) ||
			saved.version !== 1 ||
			saved.id !== id ||
			!Array.isArray(saved.entries) ||
			saved.entries.length > 6
		)
			throw new Error('Invalid journal');
		const attempt = new LiveAttempt(id, saved.checkpoint, saved.seed);
		for (const entry of saved.entries) {
			if (
				!Number.isInteger(entry.at) ||
				entry.at % attempt.run.interval ||
				entry.at < attempt.run.time ||
				entry.at > saved.time
			)
				throw new Error('Invalid command time');
			attempt.run.advanceTo(entry.at);
			if (!attempt.command(entry.command)) throw new Error('Invalid live command');
		}
		attempt.run.advanceTo(saved.time);
		if (attempt.run.done || attempt.run.time !== saved.time) throw new Error('Invalid checkpoint time');
		return attempt;
	}
}
