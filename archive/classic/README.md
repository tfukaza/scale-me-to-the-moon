# Classic source archive

[classic-source.tar.gz](classic-source.tar.gz) preserves the final source of the retired packet simulator, its renderer, agents, UI, tests, design previews and local debug tooling. It includes the former campaign and floor integrations for reference.

The included `original-game.tar` is a full snapshot of commit `8a95679`, the last revision before the standalone game moved to the Classic route. The surrounding files preserve the subsequent working-tree changes.

The archive is outside the SvelteKit application. Release builds, test discovery, playable scenarios and the Everything Floor use the code in `app/`. Sandbox is a separate, temporarily disabled mode in that application.
