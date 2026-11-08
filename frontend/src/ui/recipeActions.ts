import { addToMealPlan, localDateStr, MEAL_LABELS, MEAL_SLOTS, type MealPlanEntry } from '../lib/mealPlanStore';
import { updateRecipe, type RecipeRecord } from '../lib/recipeStore';

export type MoveDirection = 'top' | 'up' | 'down' | 'bottom';

export interface RecipeMenuCallbacks {
  onPlanned?: () => void;
  onEdited: (updated: RecipeRecord) => void;
  onMove: (dir: MoveDirection) => void;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function openOverlay(html: string): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'ef-overlay ra-overlay';
  overlay.innerHTML = `<div class="ra-sheet" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  return overlay;
}

function dayChipLabel(offset: number, d: Date): { top: string; sub: string } {
  const sub = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  if (offset === 0) return { top: 'Today', sub };
  if (offset === 1) return { top: 'Tomorrow', sub };
  return { top: d.toLocaleDateString('en-GB', { weekday: 'short' }), sub };
}

/** Asks which day and meal a recipe should be planned for. */
export function openPlanDialog(recipeId: string, recipeName: string, onDone?: () => void): void {
  let date = localDateStr();
  let meal: MealPlanEntry['meal'] = 'dinner';

  const today = new Date();
  const chips = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const { top, sub } = dayChipLabel(i, d);
    return `<button type="button" class="ra-chip ${i === 0 ? 'active' : ''}" data-date="${localDateStr(d)}"><strong>${top}</strong><small>${sub}</small></button>`;
  }).join('');

  const mealChips = MEAL_SLOTS.map(m =>
    `<button type="button" class="ra-chip ra-chip-meal ${m === meal ? 'active' : ''}" data-meal="${m}">${MEAL_LABELS[m]}</button>`
  ).join('');

  const overlay = openOverlay(`
    <h3>Plan "${esc(recipeName)}"</h3>
    <p class="ra-label">Which day?</p>
    <div class="ra-chip-row" id="ra-days">${chips}</div>
    <label class="ra-label" for="ra-date">Or pick another date</label>
    <input id="ra-date" type="date" value="${date}" />
    <p class="ra-label">Which meal?</p>
    <div class="ra-chip-row" id="ra-meals">${mealChips}</div>
    <div class="ra-actions">
      <button type="button" id="ra-cancel" class="btn-secondary">Cancel</button>
      <button type="button" id="ra-confirm" class="btn-primary">Add to planner</button>
    </div>
  `);

  const dateInput = overlay.querySelector<HTMLInputElement>('#ra-date')!;
  const dayBtns = overlay.querySelectorAll<HTMLButtonElement>('#ra-days .ra-chip');

  const syncDayChips = () =>
    dayBtns.forEach(b => b.classList.toggle('active', b.dataset.date === date));

  dayBtns.forEach(b => b.addEventListener('click', () => {
    date = b.dataset.date!;
    dateInput.value = date;
    syncDayChips();
  }));
  dateInput.addEventListener('change', () => {
    if (dateInput.value) {
      date = dateInput.value;
      syncDayChips();
    }
  });
  overlay.querySelectorAll<HTMLButtonElement>('#ra-meals .ra-chip').forEach(b => b.addEventListener('click', () => {
    meal = b.dataset.meal as MealPlanEntry['meal'];
    overlay.querySelectorAll<HTMLButtonElement>('#ra-meals .ra-chip')
      .forEach(x => x.classList.toggle('active', x === b));
  }));

  overlay.querySelector<HTMLButtonElement>('#ra-cancel')!.addEventListener('click', () => overlay.remove());
  overlay.querySelector<HTMLButtonElement>('#ra-confirm')!.addEventListener('click', () => {
    addToMealPlan(date, { recipeId, recipeName, meal });
    overlay.remove();
    onDone?.();
  });
}

/** Small form for the most common edits without opening the full recipe form. */
export function openQuickEdit(recipe: RecipeRecord, onSaved: (updated: RecipeRecord) => void): void {
  const ratingOpts = [0, 1, 2, 3, 4, 5].map(n =>
    `<option value="${n}" ${(recipe.rating ?? 0) === n ? 'selected' : ''}>${n === 0 ? 'Not rated' : '★'.repeat(n)}</option>`
  ).join('');

  const overlay = openOverlay(`
    <h3>Quick edit</h3>
    <label class="ra-label" for="qe-name">Name</label>
    <input id="qe-name" type="text" maxlength="120" value="${esc(recipe.name)}" />
    <div class="ra-row">
      <div><label class="ra-label" for="qe-time">Time (min)</label>
        <input id="qe-time" type="number" min="0" inputmode="numeric" value="${recipe.time_to_cook_minutes ?? ''}" /></div>
      <div><label class="ra-label" for="qe-servings">Servings</label>
        <input id="qe-servings" type="number" min="1" inputmode="numeric" value="${recipe.servings ?? ''}" /></div>
    </div>
    <label class="ra-label" for="qe-rating">Rating</label>
    <select id="qe-rating">${ratingOpts}</select>
    <label class="ra-check"><input id="qe-fav" type="checkbox" ${recipe.is_favorite ? 'checked' : ''} /> Favourite</label>
    <p id="qe-error" class="form-error" role="alert"></p>
    <div class="ra-actions">
      <button type="button" id="qe-cancel" class="btn-secondary">Cancel</button>
      <button type="button" id="qe-save" class="btn-primary">Save</button>
    </div>
  `);

  const val = (id: string) => overlay.querySelector<HTMLInputElement | HTMLSelectElement>(id)!;
  const errEl = overlay.querySelector<HTMLElement>('#qe-error')!;
  const numOrNull = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.round(Number(s))));

  overlay.querySelector<HTMLButtonElement>('#qe-cancel')!.addEventListener('click', () => overlay.remove());
  const saveBtn = overlay.querySelector<HTMLButtonElement>('#qe-save')!;
  saveBtn.addEventListener('click', async () => {
    const name = val('#qe-name').value.trim();
    if (!name) {
      errEl.textContent = 'Name is required.';
      return;
    }
    const rating = Number(val('#qe-rating').value);
    const fields = {
      name,
      time_to_cook_minutes: numOrNull(val('#qe-time').value),
      servings: numOrNull(val('#qe-servings').value),
      rating: rating === 0 ? null : rating,
      is_favorite: (val('#qe-fav') as HTMLInputElement).checked,
    };
    if (fields.servings === 0) {
      errEl.textContent = 'Servings must be at least 1.';
      return;
    }
    saveBtn.disabled = true;
    const result = await updateRecipe(recipe.id, fields);
    if (!result.ok) {
      saveBtn.disabled = false;
      errEl.textContent = navigator.onLine === false
        ? 'You appear to be offline. Try again when connected.'
        : (result.error ?? 'Could not save.');
      return;
    }
    overlay.remove();
    onSaved({ ...recipe, ...fields });
  });
}

/** Long-press menu for a recipe in the main list. */
export function openRecipeMenu(recipe: RecipeRecord, cb: RecipeMenuCallbacks): void {
  const overlay = openOverlay(`
    <h3>${esc(recipe.name)}</h3>
    <div class="ra-menu">
      <button type="button" data-act="plan">📅 Plan for a day…</button>
      <button type="button" data-act="edit">✏️ Quick edit</button>
      <button type="button" data-act="top">⤒ Move to top</button>
      <button type="button" data-act="up">↑ Move up</button>
      <button type="button" data-act="down">↓ Move down</button>
      <button type="button" data-act="bottom">⤓ Move to bottom</button>
    </div>
    <div class="ra-actions"><button type="button" data-act="cancel" class="btn-secondary">Cancel</button></div>
  `);

  overlay.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act!;
      overlay.remove();
      if (act === 'plan') openPlanDialog(recipe.id, recipe.name, cb.onPlanned);
      else if (act === 'edit') openQuickEdit(recipe, cb.onEdited);
      else if (act === 'top' || act === 'up' || act === 'down' || act === 'bottom') cb.onMove(act);
    });
  });
}
