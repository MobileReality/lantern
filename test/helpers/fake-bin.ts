import fs from 'node:fs';
import path from 'node:path';
import { planLaunch } from '../../src/main/claude-bin';

// Windows starts no script by its shebang, so there the script goes beside an npm-style `.cmd` shim, the
// shape `npm install -g` gives a CLI on Windows, which the app's launcher turns into `node <script>`.
function installNodeBin(dir: string, name: string, script: string, platform = process.platform): string {
  if (platform !== 'win32') {
    const file = path.join(dir, name);
    fs.writeFileSync(file, script, { mode: 0o755 });
    return file;
  }
  fs.writeFileSync(path.join(dir, `${name}.js`), script);
  const shim = path.join(dir, `${name}.cmd`);
  fs.writeFileSync(shim, `@ECHO off\r\nnode "%~dp0\\${name}.js" %*\r\n`);
  return shim;
}

function launchFor(bin: string, args: string[]) {
  const launch = planLaunch(
    { platform: process.platform, env: process.env, home: '', exists: fs.existsSync },
    bin,
    args,
    (file) => fs.readFileSync(file, 'utf8'),
  );
  if ('error' in launch) throw new Error(launch.error);
  return launch;
}

export { installNodeBin, launchFor };
