const FULL_CLASS = 'lt-pr-full';
const BUTTON_ID = 'pr-full-btn';
const reviewing = new Set<HTMLElement>();
let wired = false;

function isFull() {
  return document.body.classList.contains(FULL_CLASS);
}

function button() {
  const existing = document.getElementById(BUTTON_ID);
  if (existing instanceof HTMLButtonElement) return existing;
  const mode = document.getElementById('mode-btn');
  if (!mode) return null;
  const made = document.createElement('button');
  made.id = BUTTON_ID;
  made.type = 'button';
  made.className = 'pr-full-btn';
  made.hidden = true;
  made.dataset.tip = 'Hide the project list, platform tabs and panels to give the pull request review the whole window';
  made.addEventListener('click', () => setFull(!isFull()));
  mode.after(made);
  return made;
}

function paint() {
  const btn = button();
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(isFull()));
  btn.textContent = isFull() ? 'Exit full view' : 'Full view';
}

function setFull(on: boolean) {
  if (isFull() === on) return;
  document.body.classList.toggle(FULL_CLASS, on);
  paint();
  window.dispatchEvent(new Event('resize'));
}

function visibleReview() {
  for (const root of reviewing) if (root.isConnected && !root.closest('.hidden')) return true;
  return false;
}

function sync() {
  const btn = button();
  const on = visibleReview();
  if (btn) btn.hidden = !on;
  if (!on) setFull(false);
  paint();
}

function wire() {
  if (wired) return;
  wired = true;
  window.addEventListener('mr:lantern-front', () => queueMicrotask(sync));
}

function reportReviewing(root: HTMLElement, on: boolean) {
  wire();
  if (on) reviewing.add(root);
  else reviewing.delete(root);
  sync();
}

export { reportReviewing };
