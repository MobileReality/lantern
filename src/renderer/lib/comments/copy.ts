import { copyTexts } from '../../../shared/lang/fix-requests';
import { formatFixRequests } from '../fixrequests/format';
import type { FixPrInfo } from '../fixrequests/format';
import type { CopyChoice } from '../fixrequests/intent';
import type { FixItem } from '../fixrequests/model';

interface CopyRequest {
  pr: FixPrInfo;
  items: readonly FixItem[];
  order: readonly string[];
  choice: CopyChoice;
  language?: string;
  write(text: string): Promise<void>;
}

async function copyFixRequests(request: CopyRequest) {
  const { pr, items, order, choice, language, write } = request;
  try {
    await write(formatFixRequests(pr, items, { order, choice, texts: copyTexts(language) }));
  } catch {
    return false;
  }
  return true;
}

export { copyFixRequests };
export type { CopyRequest };
