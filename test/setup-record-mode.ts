import { RECORD_MODE, RECORD_MODE_ENV } from '../skills/lantern-sync/scripts/record-mode.mjs';

process.env[RECORD_MODE_ENV] = RECORD_MODE.flow;
