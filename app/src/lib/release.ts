declare const __RELEASE_VERSION__: string;

export const releaseLabel = 'v' + __RELEASE_VERSION__.replace(/^(\d+\.\d+)\.0$/, '$1');
export const standaloneLevelsEnabled = false;
const sandboxReleased = false;
export const sandboxEnabled = standaloneLevelsEnabled && sandboxReleased;
