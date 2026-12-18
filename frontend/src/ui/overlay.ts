const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const EXIT_MS = 180;

export interface OverlayOptions {
  /** Element to focus on open. Defaults to the first focusable control inside. */
  focus?: HTMLElement | null;
  /** Remove the overlay element from the DOM after closing instead of hiding it. */
  removeOnClose?: boolean;
  onClose?: () => void;
}

/**
 * Shows a modal overlay: moves focus inside, closes on Escape or backdrop tap,
 * keeps Tab inside, restores focus afterwards and plays a short exit animation.
 * Returns a function that closes the overlay.
 */
export function showOverlay(overlay: HTMLElement, options: OverlayOptions = {}): () => void {
  const previous = document.activeElement as HTMLElement | null;
  let closed = false;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...overlay.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const onBackdrop = (e: MouseEvent) => {
    if (e.target === overlay) close();
  };

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    overlay.removeEventListener('click', onBackdrop);
    overlay.classList.add('closing');
    window.setTimeout(() => {
      overlay.classList.remove('closing');
      if (options.removeOnClose) overlay.remove();
      else overlay.classList.add('hidden');
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
      options.onClose?.();
    }, EXIT_MS);
  }

  overlay.classList.remove('hidden', 'closing');
  document.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('click', onBackdrop);

  requestAnimationFrame(() => {
    const target = options.focus ?? overlay.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus({ preventScroll: true });
  });

  return close;
}
