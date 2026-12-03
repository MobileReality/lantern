import path from 'node:path';

// Path rules of the platform asked about, not of the machine running the code.
function pathFor(platform: NodeJS.Platform) {
  return platform === 'win32' ? path.win32 : path.posix;
}

export { pathFor };
