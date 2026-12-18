import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { showOverlay } from './overlay';
import { showNotice, showUndoToast } from './undoToast';
import { renderShoppingListView } from './shoppingListView';
import { addIngredientsToShoppingList, getShoppingList } from '../lib/shoppingListStore';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.body.innerHTML = '';
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('showOverlay', () => {
  function setup() {
    const opener = document.createElement('button');
    opener.textContent = 'open';
    document.body.appendChild(opener);
    opener.focus();

    const overlay = document.createElement('div');
    overlay.className = 'ef-overlay hidden';
    overlay.innerHTML = '<div><button id="a">A</button><button id="b">B</button></div>';
    document.body.appendChild(overlay);
    return { opener, overlay };
  }

  it('shows, focuses the first control, closes on Escape and restores focus', () => {
    const { opener, overlay } = setup();
    showOverlay(overlay);
    vi.advanceTimersByTime(10);

    expect(overlay.classList.contains('hidden')).toBe(false);
    expect(document.activeElement?.id).toBe('a');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(overlay.classList.contains('closing')).toBe(true);
    vi.advanceTimersByTime(200);

    expect(overlay.classList.contains('hidden')).toBe(true);
    expect(overlay.classList.contains('closing')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('closes when the backdrop is clicked and can remove itself', () => {
    const { overlay } = setup();
    showOverlay(overlay, { removeOnClose: true });
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    vi.advanceTimersByTime(200);
    expect(document.body.contains(overlay)).toBe(false);
  });

  it('keeps Tab inside the overlay', () => {
    const { overlay } = setup();
    showOverlay(overlay);
    vi.advanceTimersByTime(10);
    (document.getElementById('b') as HTMLElement).focus();
    // jsdom has no layout, so offsetParent is null; treat controls as visible.
    for (const el of overlay.querySelectorAll('button')) {
      Object.defineProperty(el, 'offsetParent', { value: overlay, configurable: true });
    }
    const ev = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
  });
});

describe('toasts', () => {
  it('shows a notice as a polite status message and escapes the text', () => {
    showNotice('<b>hi</b>');
    const toast = document.querySelector('.undo-toast.notice')!;
    expect(toast.getAttribute('role')).toBe('status');
    expect(toast.innerHTML).not.toContain('<b>');
    vi.advanceTimersByTime(3500);
    expect(document.querySelector('.undo-toast.notice')).toBeNull();
  });

  it('resolves false when Undo is pressed and true when it times out', async () => {
    const undone = showUndoToast('Deleted');
    document.querySelector<HTMLButtonElement>('.undo-toast-btn')!.click();
    expect(await undone).toBe(false);

    const kept = showUndoToast('Deleted', 1000);
    vi.advanceTimersByTime(1100);
    expect(await kept).toBe(true);
  });
});

describe('shopping list clear with undo', () => {
  it('clears the list straight away and restores it on Undo', async () => {
    addIngredientsToShoppingList([{ name: 'Milk', quantity: null, unit: null }], 'Test');
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderShoppingListView(container);

    container.querySelector<HTMLButtonElement>('#sl-clear-all')!.click();
    await Promise.resolve();
    expect(getShoppingList()).toHaveLength(0);

    document.querySelector<HTMLButtonElement>('.undo-toast-btn')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(getShoppingList().map(i => i.name)).toEqual(['Milk']);
  });

  it('keeps the list cleared if Undo is not pressed', async () => {
    addIngredientsToShoppingList([{ name: 'Eggs', quantity: null, unit: null }], 'Test');
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderShoppingListView(container);

    container.querySelector<HTMLButtonElement>('#sl-clear-all')!.click();
    await vi.advanceTimersByTimeAsync(5500);
    expect(getShoppingList()).toHaveLength(0);
  });

  it('gives item delete buttons an accessible name', () => {
    addIngredientsToShoppingList([{ name: 'Flour', quantity: 1, unit: 'kg' }], 'Test');
    const container = document.createElement('div');
    renderShoppingListView(container);
    expect(container.querySelector('.sl-item-delete')!.getAttribute('aria-label')).toBe('Remove Flour');
  });
});
