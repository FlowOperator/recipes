function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Removes a toast once its exit transition ends (with a timer as a safety net). */
function removeAfterExit(toast: HTMLElement): void {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    toast.remove();
  };
  toast.addEventListener('transitionend', finish, { once: true });
  window.setTimeout(finish, 350);
}

/**
 * Shows an undo toast at the bottom of the screen.
 * Returns a promise that resolves to true if the action should proceed (no undo),
 * or false if the user tapped Undo.
 */
export function showUndoToast(message: string, durationMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    // Remove any existing toast
    document.querySelector('.undo-toast')?.remove();

    const toast = document.createElement('div');
    toast.className = 'undo-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = `
      <span class="undo-toast-msg">${escapeHtml(message)}</span>
      <button class="undo-toast-btn" type="button">Undo</button>
    `;
    document.body.appendChild(toast);

    // Animate in
    requestAnimationFrame(() => toast.classList.add('visible'));

    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        toast.classList.remove('visible');
        removeAfterExit(toast);
        resolve(true); // proceed with deletion
      }
    }, durationMs);

    toast.querySelector('.undo-toast-btn')!.addEventListener('click', () => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        toast.classList.remove('visible');
        removeAfterExit(toast);
        resolve(false); // undo: don't delete
      }
    });
  });
}

/** Brief confirmation or error message with no action. */
export function showNotice(message: string, durationMs = 3000): void {
  document.querySelector('.undo-toast.notice')?.remove();

  const toast = document.createElement('div');
  toast.className = 'undo-toast notice';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = `<span class="undo-toast-msg">${escapeHtml(message)}</span>`;
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('visible'));
  window.setTimeout(() => {
    toast.classList.remove('visible');
    removeAfterExit(toast);
  }, durationMs);
}
