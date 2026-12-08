const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const MOTION_MS = 200;
const MOTION_SLACK_MS = 60;

function motionAllowed() {
  return typeof window.matchMedia === 'function' && !window.matchMedia(REDUCED_MOTION).matches;
}

function afterMotion(node: HTMLElement, done: () => void) {
  const onEnd = (ev: Event) => {
    if (ev.target === node) finish();
  };
  const timer = setTimeout(finish, MOTION_MS + MOTION_SLACK_MS);
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    node.removeEventListener('animationend', onEnd);
    done();
  }
  node.addEventListener('animationend', onEnd);
}

export { afterMotion, motionAllowed };
