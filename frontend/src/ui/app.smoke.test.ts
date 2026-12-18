import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const recipes = [
  { id: 'r1', name: 'Soup <b>', ingredients: [{ name: 'Leek', quantity: 2, unit: null }], method: '', filter_categories: ['dinner', 'a"b'], is_favorite: true, rating: 4, servings: 4, time_to_cook_minutes: 30, calories_per_serving: null, protein_per_serving: null, photo_path: null, cook_notes: '', sort_order: 1 },
  { id: 'r2', name: 'Toast', ingredients: [], method: '', filter_categories: ['breakfast'], is_favorite: false, rating: null, servings: 1, time_to_cook_minutes: null, calories_per_serving: null, protein_per_serving: null, photo_path: null, cook_notes: '', sort_order: 2 },
];

vi.mock('../lib/supabaseClient', () => ({ supabase: { auth: {}, from: vi.fn() } }));
vi.mock('../lib/pexelsImages', () => ({ getPexelsImageUrl: vi.fn().mockResolvedValue(null) }));
vi.mock('../lib/auth', () => ({ signOut: vi.fn() }));
vi.mock('../lib/recipeStore', () => ({
  listRecipes: vi.fn(async () => recipes),
  getRecipe: vi.fn(async (id: string) => recipes.find(r => r.id === id) ?? null),
  deleteRecipe: vi.fn(async () => ({ ok: true })),
  setFavorite: vi.fn(async () => ({ ok: true })),
  persistRecipeOrder: vi.fn(async () => undefined),
  updateRecipe: vi.fn(async () => ({ ok: true })),
  createRecipe: vi.fn(async () => ({ ok: true })),
  getAllTags: vi.fn(async () => []),
}));

import { renderApp } from './app';
import { renderRecipeForm } from './recipeForm';

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.body.innerHTML = '';
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  // jsdom has no Web Animations API
  (HTMLElement.prototype as unknown as { animate: () => void }).animate = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('home screen', () => {
  async function mount() {
    const root = document.createElement('div');
    document.body.appendChild(root);
    renderApp(root, () => undefined);
    await flush();
    return root;
  }

  it('renders recipe cards with real buttons, escaped text and accessible names', async () => {
    const root = await mount();
    const cards = root.querySelectorAll('.recipe-card');
    expect(cards).toHaveLength(2);

    expect(cards[0].getAttribute('role')).toBeNull();
    expect(cards[0].querySelector('.card-title-btn')!.textContent).toBe('Soup <b>');
    expect(cards[0].querySelector('b')).toBeNull(); // text, not injected markup
    expect(cards[0].querySelector('.card-fav')!.getAttribute('aria-pressed')).toBe('true');
    expect(cards[1].querySelector('.card-fav')!.getAttribute('aria-pressed')).toBe('false');
    expect(cards[0].querySelector('.card-menu-btn')!.getAttribute('aria-label')).toContain('Soup');
    expect(root.querySelector('#recipe-search')!.getAttribute('aria-label')).toBe('Search recipes');
  });

  it('marks the active tab with aria-current', async () => {
    const root = await mount();
    expect(root.querySelector('#nav-browse')!.getAttribute('aria-current')).toBe('page');
    root.querySelector<HTMLButtonElement>('#nav-shop')!.click();
    await flush();
    expect(root.querySelector('#nav-browse')!.hasAttribute('aria-current')).toBe(false);
    expect(root.querySelector('#nav-shop')!.getAttribute('aria-current')).toBe('page');
  });

  it('opens the actions menu from the ⋯ button and closes it with Escape', async () => {
    const root = await mount();
    root.querySelector<HTMLButtonElement>('.card-menu-btn')!.click();
    const dialog = document.querySelector('.ra-sheet')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect([...dialog.querySelectorAll('[data-act]')].map(b => (b as HTMLElement).dataset.act))
      .toEqual(['plan', 'edit', 'top', 'up', 'down', 'bottom', 'delete', 'cancel']);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.advanceTimersByTimeAsync(250);
    expect(document.querySelector('.ra-sheet')).toBeNull();
  });

  it('shows the favourite filter as a pressed toggle', async () => {
    const root = await mount();
    const btn = root.querySelector<HTMLButtonElement>('#filter-fav')!;
    btn.click();
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('.recipe-card')).toHaveLength(1);
  });

  it('Delete in the menu hides the card, and Undo brings it back', async () => {
    const root = await mount();
    root.querySelector<HTMLButtonElement>('.card-menu-btn')!.click();
    document.querySelector<HTMLButtonElement>('[data-act="delete"]')!.click();
    await flush();
    expect(root.querySelector('.swipe-container')!.classList.contains('pending-delete')).toBe(true);
    document.querySelector<HTMLButtonElement>('.undo-toast-btn')!.click();
    await flush();
    expect(root.querySelector('.swipe-container')!.classList.contains('pending-delete')).toBe(false);
  });

  it('adds pull-to-refresh listeners once, not on every visit to Home', async () => {
    const add = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    const root = await mount();
    const initial = add.mock.calls.filter(c => c[0] === 'touchstart' && (c[2] as { passive?: boolean } | undefined)?.passive === true).length;
    root.querySelector<HTMLButtonElement>('#nav-shop')!.click();
    root.querySelector<HTMLButtonElement>('#nav-browse')!.click();
    await flush();
    const afterVisits = add.mock.calls.filter(c => c[0] === 'touchstart' && (c[2] as { passive?: boolean } | undefined)?.passive === true).length;
    // Visiting Home again re-renders the cards (each card adds its own touchstart),
    // but nothing is added to <main> itself.
    const mainListeners = add.mock.contexts.filter((ctx, i) => (ctx as HTMLElement).id === 'app-main' && add.mock.calls[i][0] === 'touchstart').length;
    expect(mainListeners).toBe(1);
    expect(afterVisits).toBeGreaterThan(initial);
  });
});

describe('recipe form accessibility', () => {
  it('exposes tabs with aria-selected, real row buttons, and closes the tag picker with Escape', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    await renderRecipeForm(container, null, null, { onSaved: () => undefined, onCancel: () => undefined });

    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs).toHaveLength(5);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    tabs[2].click();
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');

    expect(container.querySelector('#row-courses')!.tagName).toBe('BUTTON');
    expect(container.querySelector('label[for="rf-servings"]')).not.toBeNull();

    container.querySelector<HTMLButtonElement>('#row-courses')!.click();
    const overlay = container.querySelector<HTMLElement>('#tag-picker-overlay')!;
    expect(overlay.classList.contains('hidden')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.advanceTimersByTimeAsync(250);
    expect(overlay.classList.contains('hidden')).toBe(true);
  });

  it('sends the user to the field that failed validation', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    await renderRecipeForm(container, null, null, { onSaved: () => undefined, onCancel: () => undefined });

    container.querySelector<HTMLButtonElement>('#ef-save')!.click();
    await flush();
    expect(container.querySelector('#rf-error')!.textContent).toContain('Recipe name is required');
    expect(document.activeElement?.id).toBe('rf-name');
  });
});
