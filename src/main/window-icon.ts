import { pathFor } from './platform-path';

// Only Linux needs it: macOS takes the dock icon and Windows the executable's, but a Linux window has no icon of its own.
function windowIconPath(platform: NodeJS.Platform, packaged: boolean, resourcesPath: string, mainDirectory: string) {
  if (platform !== 'linux') return undefined;
  const p = pathFor(platform);
  return packaged ? p.join(resourcesPath, 'icon.png') : p.join(mainDirectory, 'assets', 'appicon.png');
}

export { windowIconPath };
