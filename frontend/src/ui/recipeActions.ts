import { addToMealPlan, localDateStr, MEAL_LABELS, MEAL_SLOTS, type MealPlanEntry } from '../lib/mealPlanStore';
import { updateRecipe, type RecipeRecord } from '../lib/recipeStore';
import { showOverlay } from './overlay';

export type MoveDirection = 'top' | 'up' | 'down' | 'bottom';

export interface RecipeMenuCallbacks {
  onPlanned?: () => void;
  onEdited: (updated: RecipeRecord) => void;
  onMove: (dir: MoveDirection) => void;
  onDelete: () => void;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function openSheet(html: string, label: string): { overlay: HTMLElement; close: () => void } {
  const overlay = document.createElement('div');
  overlay.className = 'ef-overlay ra-overlay';
  overlay.innerHTML = `<div class="ra-sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}">${html}</div>`;
  document.body.appendChild(overlay);
  const close = showOverlay(overlay, { removeOnClose: true });
  return { overlay, close };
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
    return `<button type="button" class="ra-chip ${i === 0 ? 'active' : ''}" aria-pressed="${i === 0}" data-date="${localDateStr(d)}"><strong>${top}</strong><small>${sub}</small></button>`;
  }).join('');

  const mealChips = MEAL_SLOTS.map(m =>
    `<button type="button" class="ra-chip ra-chip-meal ${m === meal ? 'active' : ''}" aria-pressed="${m === meal}" data-meal="${m}">${MEAL_LABELS[m]}</button>`
  ).join('');

  const { overlay, close } = openSheet(`
    <h3>Plan “${esc(recipeName)}”</h3>
    <p class="ra-label" id="ra-days-label">Which day?</p>
    <div class="ra-chip-row" id="ra-days" role="group" aria-labelledby="ra-days-label">${chips}</div>
    <label class="ra-label" for="ra-date">Or pick another date</label>
    <input id="ra-date" name="plan-date" type="date" value="${date}" autocomplete="off" />
    <p class="ra-label" id="ra-meals-label">Which meal?</p>
    <div class="ra-chip-row" id="ra-meals" role="group" aria-labelledby="ra-meals-label">${mealChips}</div>
    <div class="ra-actions">
      <button type="button" id="ra-cancel" class="btn-secondary">Cancel</button>
      <button type="button" id="ra-confirm" class="btn-primary">Add to planner</button>
    </div>
  `, `Plan ${recipeName}`);

  const dateInput = overlay.querySelector<HTMLInputElement>('#ra-date')!;
  const dayBtns = overlay.querySelectorAll<HTMLButtonElement>('#ra-days .ra-chip');
  const mealBtns = overlay.querySelectorAll<HTMLButtonElement>('#ra-meals .ra-chip');

  const syncDayChips = () =>
    dayBtns.forEach(b => {
      const on = b.dataset.date === date;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });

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
  mealBtns.forEach(b => b.addEventListener('click', () => {
    meal = b.dataset.meal as MealPlanEntry['meal'];
    mealBtns.forEach(x => {
      const on = x === b;
      x.classList.toggle('active', on);
      x.setAttribute('aria-pressed', String(on));
    });
  }));

  overlay.querySelector<HTMLButtonElement>('#ra-cancel')!.addEventListener('click', close);
  overlay.querySelector<HTMLButtonElement>('#ra-confirm')!.addEventListener('click', () => {
    addToMealPlan(date, { recipeId, recipeName, meal });
    close();
    onDone?.();
  });
}

/** Small form for the most common edits without opening the full recipe form. */
export function openQuickEdit(recipe: RecipeRecord, onSaved: (updated: RecipeRecord) => void): void {
  const ratingOpts = [0, 1, 2, 3, 4, 5].map(n =>
    `<option value="${n}" ${(recipe.rating ?? 0) === n ? 'selected' : ''}>${n === 0 ? 'Not rated' : '★'.repeat(n)}</option>`
  ).join('');

  const { overlay, close } = openSheet(`
    <h3>Quick edit</h3>
    <label class="ra-label" for="qe-name">Name</label>
    <input id="qe-name" name="name" type="text" maxlength="120" autocomplete="off" value="${esc(recipe.name)}" />
    <div class="ra-row">
      <div><label class="ra-label" for="qe-time">Time (min)</label>
        <input id="qe-time" name="time" type="number" min="0" inputmode="numeric" autocomplete="off" value="${recipe.time_to_cook_minutes ?? ''}" /></div>
      <div><label class="ra-label" for="qe-servings">Servings</label>
        <input id="qe-servings" name="servings" type="number" min="1" inputmode="numeric" autocomplete="off" value="${recipe.servings ?? ''}" /></div>
    </div>
    <label class="ra-label" for="qe-rating">Rating</label>
    <select id="qe-rating" name="rating">${ratingOpts}</select>
    <label class="ra-check"><input id="qe-fav" name="favourite" type="checkbox" ${recipe.is_favorite ? 'checked' : ''} /> Favourite</label>
    <p id="qe-error" class="form-error" role="alert" aria-live="polite"></p>
    <div class="ra-actions">
      <button type="button" id="qe-cancel" class="btn-secondary">Cancel</button>
      <button type="button" id="qe-save" class="btn-primary">Save changes</button>
    </div>
  `, 'Quick edit');

  const val = (id: string) => overlay.querySelector<HTMLInputElement | HTMLSelectElement>(id)!;
  const errEl = overlay.querySelector<HTMLElement>('#qe-error')!;
  const numOrNull = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.round(Number(s))));

  overlay.querySelector<HTMLButtonElement>('#qe-cancel')!.addEventListener('click', close);
  const saveBtn = overlay.querySelector<HTMLButtonElement>('#qe-save')!;
  saveBtn.addEventListener('click', async () => {
    const name = val('#qe-name').value.trim();
    if (!name) {
      errEl.textContent = 'Add a name before saving.';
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
      errEl.textContent = 'Set servings to 1 or more.';
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    const result = await updateRecipe(recipe.id, fields);
    if (!result.ok) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save changes';
      errEl.textContent = navigator.onLine === false
        ? 'You’re offline. Reconnect and try again.'
        : `Couldn’t save (${result.error ?? 'unknown error'}). Try again.`;
      return;
    }
    close();
    onSaved({ ...recipe, ...fields });
  });
}

/** Long-press / ⋯ menu for a recipe in the main list. */
export function openRecipeMenu(recipe: RecipeRecord, cb: RecipeMenuCallbacks): void {
  const { overlay, close } = openSheet(`
    <h3>${esc(recipe.name)}</h3>
    <div class="ra-menu">
      <button type="button" data-act="plan"><span aria-hidden="true">📅</span> Plan for a day…</button>
      <button type="button" data-act="edit"><span aria-hidden="true">✏️</span> Quick edit</button>
      <button type="button" data-act="top"><span aria-hidden="true">⤒</span> Move to top</button>
      <button type="button" data-act="up"><span aria-hidden="true">↑</span> Move up</button>
      <button type="button" data-act="down"><span aria-hidden="true">↓</span> Move down</button>
      <button type="button" data-act="bottom"><span aria-hidden="true">⤓</span> Move to bottom</button>
      <button type="button" data-act="delete" class="ra-menu-danger"><span aria-hidden="true">🗑</span> Delete recipe</button>
    </div>
    <div class="ra-actions"><button type="button" data-act="cancel" class="btn-secondary">Cancel</button></div>
  `, recipe.name);

  overlay.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act!;
      close();
      if (act === 'plan') openPlanDialog(recipe.id, recipe.name, cb.onPlanned);
      else if (act === 'edit') openQuickEdit(recipe, cb.onEdited);
      else if (act === 'delete') cb.onDelete();
      else if (act === 'top' || act === 'up' || act === 'down' || act === 'bottom') cb.onMove(act);
    });
  });
}
