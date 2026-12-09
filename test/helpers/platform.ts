import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const POSIX = process.platform !== 'win32';

export const NO_GIT_CONFIG = '/dev/null';

export const REDIRECT = pathToFileURL(path.join(__dirname, 'redirect-fetch.mjs')).href;
