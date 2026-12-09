interface VerifyStore {
  load(): Set<string>;
  save(verified: ReadonlySet<string>): void;
}

const VERIFIED_KEY = 'lantern.ledger.verified';

function verifiedKey(project: string | undefined, pr: string) {
  return `${VERIFIED_KEY}.${project ?? ''}.${pr}`;
}

function parseVerified(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function browserVerifyStore(project: string | undefined, pr: string): VerifyStore {
  const key = verifiedKey(project, pr);
  return {
    load() {
      try {
        return parseVerified(localStorage.getItem(key));
      } catch {
        return new Set();
      }
    },
    save(verified) {
      try {
        if (verified.size) localStorage.setItem(key, JSON.stringify([...verified]));
        else localStorage.removeItem(key);
      } catch {
        return;
      }
    },
  };
}

const FLOW_BESIDE_KEY = 'lantern.ledger.flow';

function savedFlowBeside() {
  try {
    return localStorage.getItem(FLOW_BESIDE_KEY) === 'on';
  } catch {
    return false;
  }
}

function saveFlowBeside(on: boolean) {
  try {
    localStorage.setItem(FLOW_BESIDE_KEY, on ? 'on' : 'off');
  } catch {}
}

export { browserVerifyStore, parseVerified, saveFlowBeside, savedFlowBeside, verifiedKey };
export type { VerifyStore };
