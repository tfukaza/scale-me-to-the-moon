/** The publisher owns the names and contents of files. A cache can discard its
 * copies without affecting the files that are still available at the origin. */
export class PublishedAssets {
	private readonly files = new Map<string, number>();

	constructor(private readonly versioned: boolean) {}

	address(name: string, version: number) {
		return this.versioned ? name + '-v' + version : name;
	}

	publish(name: string, version: number) {
		this.files.set(this.address(name, version), version);
	}

	read(url: string) {
		return this.files.get(url);
	}
}
