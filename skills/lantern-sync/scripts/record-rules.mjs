import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isRecordMode, RecordModeError, recordModeProblem } from './record-mode.mjs';

export const RECORD_RULES_FOLDER = 'record';

export function recordRulesFile(mode) {
    if (!isRecordMode(mode)) throw new RecordModeError(recordModeProblem(mode, 'record mode'));
    return path.join(path.dirname(fileURLToPath(import.meta.url)), '..', RECORD_RULES_FOLDER, `${mode}.md`);
}
