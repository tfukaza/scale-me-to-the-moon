declare const __RELEASE_VERSION__: string;

export const releaseLabel = 'v' + __RELEASE_VERSION__.replace(/^(\d+\.\d+)\.0$/, '$1');
export const sandboxEnabled = false;
