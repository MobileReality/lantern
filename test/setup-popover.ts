import { installPopoverShim } from './support/popover-shim';

if (typeof window !== 'undefined') {
  installPopoverShim(window);
  if (!window.Element.prototype.scrollIntoView) window.Element.prototype.scrollIntoView = () => undefined;
}
