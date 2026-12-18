import type { ExtractedRecipeFields, RecipeIngredient } from '../lib/recipeTypes';
import { validateRecipeForm, VALID_CATEGORIES, COURSES, FOOD_CATEGORIES } from '../lib/recipeValidation';
import { createRecipe, updateRecipe, getAllTags } from '../lib/recipeStore';
import { showOverlay } from './overlay';
import { showNotice } from './undoToast';

export interface RecipeFormCallbacks {
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * In-progress recipe drafts are persisted to localStorage so that an iOS
 * Safari page reload (common when returning to a backgrounded PWA tab, or
 * under memory pressure after a zoom) does not wipe data the Owner just
 * pulled from a link / Claude import or typed in manually.
 *
 * Only NEW-recipe drafts are persisted (not edits of existing records), and
 * the draft is cleared on successful save or explicit close.
 */
const DRAFT_KEY = 'recipe-site:recipe-draft';

/** Where to send the user when validation fails on a given field. */
const FIELD_TARGETS: Record<string, { tab: string; selector: string }> = {
  name: { tab: 'overview', selector: '#rf-name' },
  sourceLink: { tab: 'overview', selector: '#rf-source' },
  servings: { tab: 'overview', selector: '#rf-servings' },
  timeToCookMinutes: { tab: 'overview', selector: '#rf-time' },
  filterCategories: { tab: 'overview', selector: '#row-categories' },
  ingredients: { tab: 'ingredients', selector: '#rf-ingredients' },
  method: { tab: 'directions', selector: '#rf-method' },
};

interface RecipeDraft {
  name: string;
  sourceLink: string;
  ingredientsText: string;
  method: string;
  notes: string;
  servings: string;
  timeToCookMinutes: string;
  costPerPortion: string;
  caloriesPerServing: string;
  proteinPerServing: string;
  courses: string[];
  categories: string[];
}

function saveDraft(draft: RecipeDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage full or unavailable — drafting is best-effort */
  }
}

function loadDraft(): RecipeDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as RecipeDraft) : null;
  } catch {
    return null;
  }
}

function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/** True if a draft has any meaningful content worth restoring. */
function draftHasContent(d: RecipeDraft): boolean {
  return Boolean(
    d.name || d.sourceLink || d.ingredientsText || d.method || d.notes ||
    d.servings || d.timeToCookMinutes || d.costPerPortion ||
    d.caloriesPerServing || d.proteinPerServing ||
    d.courses.length || d.categories.length
  );
}

/**
 * Renders a tabbed recipe edit form inspired by Recipe Keeper.
 * Tabs: Overview | Ingredients | Directions | Notes | Nutrition
 */
export async function renderRecipeForm(
  container: HTMLElement,
  prefill: ExtractedRecipeFields | null,
  sourceLink: string | null,
  callbacks: RecipeFormCallbacks,
  editId?: string
): Promise<void> {
  // Fetch global custom tags
  const allExistingTags = await getAllTags();
  const customFoodTagsGlobal = [...new Set(
    allExistingTags.filter(t =>
      !VALID_CATEGORIES.includes(t) && !COURSES.includes(t) && !FOOD_CATEGORIES.includes(t)
    )
  )];

  // Restore a saved draft only for NEW recipes (not when editing an existing
  // record). A fresh prefill from a link/Claude import takes priority over an
  // older stale draft, so we only fall back to the draft when there's no prefill.
  const isNewRecipe = !editId;
  const draft = isNewRecipe && !prefill ? loadDraft() : null;
  const restored = draft && draftHasContent(draft) ? draft : null;

  const currentMealTypes = prefill?.mealType ?? [];
  const currentCourses = prefill?.course ?? restored?.courses ?? [];
  const currentCategories = prefill?.category ?? restored?.categories ?? [];

  const ingredientsText = prefill?.ingredients
    ? prefill.ingredients.map(formatIngredient).join('\n')
    : (restored?.ingredientsText ?? '');

  // Effective initial field values (prefill wins, then draft, then blank).
  const initName = prefill?.name ?? restored?.name ?? '';
  const initSource = sourceLink ?? prefill?.sourceLink ?? restored?.sourceLink ?? '';
  const initMethod = prefill?.method ?? restored?.method ?? '';
  const initNotes = restored?.notes ?? '';
  const initServings = String(prefill?.servings ?? restored?.servings ?? '');
  const initTime = String(prefill?.timeToCookMinutes ?? restored?.timeToCookMinutes ?? '');
  const initCost = String(prefill?.costPerServing ?? restored?.costPerPortion ?? '');
  const initCalories = String(prefill?.caloriesPerServing ?? restored?.caloriesPerServing ?? '');
  const initProtein = String(prefill?.proteinPerServing ?? restored?.proteinPerServing ?? '');

  container.innerHTML = `
    <section class="edit-form-shell">
      <div class="edit-form-header">
        <button id="ef-close" type="button" class="ef-close-btn" aria-label="Close">✕</button>
        <h2>${editId ? 'Edit recipe' : prefill ? 'Review recipe' : 'Add recipe'}</h2>
        <button id="ef-save" type="button" class="ef-save-btn">Save</button>
      </div>
      <div class="edit-form-tabs" role="tablist" aria-label="Recipe sections">
        <button class="ef-tab active" type="button" role="tab" aria-selected="true" data-tab="overview">Overview</button>
        <button class="ef-tab" type="button" role="tab" aria-selected="false" data-tab="ingredients">Ingredients</button>
        <button class="ef-tab" type="button" role="tab" aria-selected="false" data-tab="directions">Directions</button>
        <button class="ef-tab" type="button" role="tab" aria-selected="false" data-tab="notes">Notes</button>
        <button class="ef-tab" type="button" role="tab" aria-selected="false" data-tab="nutrition">Nutrition</button>
      </div>
      <form id="recipe-form" novalidate>
        <div class="ef-panel active" role="tabpanel" data-panel="overview">
          <input id="rf-name" name="name" type="text" maxlength="200" autocomplete="off" aria-label="Recipe name" aria-required="true" value="${escapeAttr(initName)}" placeholder="Recipe name *" class="ef-title-input" required />

          <div class="ef-row-list">
            <button type="button" class="ef-row ef-row-btn" id="row-courses" aria-haspopup="dialog">
              <span class="ef-row-label">Courses</span>
              <span class="ef-row-value" id="courses-display">${escapeHtml(currentCourses.join(', ') || '—')}</span>
              <span class="ef-row-chevron" aria-hidden="true">›</span>
            </button>
            <button type="button" class="ef-row ef-row-btn" id="row-categories" aria-haspopup="dialog">
              <span class="ef-row-label">Categories</span>
              <span class="ef-row-value" id="categories-display">${escapeHtml([...currentCategories, ...currentMealTypes].join(', ') || '—')}</span>
              <span class="ef-row-chevron" aria-hidden="true">›</span>
            </button>
            <div class="ef-row">
              <label class="ef-row-label" for="rf-source">Source</label>
              <input id="rf-source" name="sourceLink" type="url" inputmode="url" autocomplete="off" spellcheck="false" maxlength="2048" value="${escapeAttr(initSource)}" placeholder="URL" class="ef-row-input" />
            </div>
            <div class="ef-row">
              <label class="ef-row-label" for="rf-servings">Servings</label>
              <input id="rf-servings" name="servings" type="number" inputmode="numeric" autocomplete="off" min="1" max="100" value="${escapeAttr(initServings)}" placeholder="—" class="ef-row-input ef-row-short" />
            </div>
            <div class="ef-row">
              <label class="ef-row-label" for="rf-time">Cook time</label>
              <input id="rf-time" name="timeToCookMinutes" type="number" inputmode="numeric" autocomplete="off" min="1" max="1440" value="${escapeAttr(initTime)}" placeholder="mins" class="ef-row-input ef-row-short" />
            </div>
            <div class="ef-row">
              <label class="ef-row-label" for="rf-cost">Cost/portion</label>
              <input id="rf-cost" name="costPerPortion" type="number" inputmode="decimal" autocomplete="off" min="0" max="9999.99" step="0.01" value="${escapeAttr(initCost)}" placeholder="£" class="ef-row-input ef-row-short" />
            </div>
          </div>
        </div>

        <div class="ef-panel" role="tabpanel" data-panel="ingredients">
          <textarea id="rf-ingredients" name="ingredients" rows="16" aria-label="Ingredients, one per line" autocomplete="off" placeholder="One ingredient per line&#10;e.g. 200g flour&#10;2 tbsp olive oil&#10;Salt and pepper">${escapeHtml(ingredientsText)}</textarea>
        </div>

        <div class="ef-panel" role="tabpanel" data-panel="directions">
          <textarea id="rf-method" name="method" rows="16" maxlength="10000" aria-label="Method" autocomplete="off" placeholder="Write or paste the method here…">${escapeHtml(initMethod)}</textarea>
        </div>

        <div class="ef-panel" role="tabpanel" data-panel="notes">
          <textarea id="rf-notes" name="notes" rows="10" maxlength="5000" aria-label="Notes" autocomplete="off" placeholder="Cook notes, tips, variations…">${escapeHtml(initNotes)}</textarea>
        </div>

        <div class="ef-panel" role="tabpanel" data-panel="nutrition">
          <p class="ef-section-label">Amount per serving</p>
          <div class="ef-row-list">
            <div class="ef-row">
              <label class="ef-row-label" for="rf-calories">Calories</label>
              <input id="rf-calories" name="caloriesPerServing" type="number" inputmode="numeric" autocomplete="off" min="0" step="1" value="${escapeAttr(initCalories)}" placeholder="—" class="ef-row-input ef-row-short" />
            </div>
            <div class="ef-row">
              <label class="ef-row-label" for="rf-protein">Protein (g)</label>
              <input id="rf-protein" name="proteinPerServing" type="number" inputmode="decimal" autocomplete="off" min="0" step="0.1" value="${escapeAttr(initProtein)}" placeholder="—" class="ef-row-input ef-row-short" />
            </div>
          </div>
        </div>

        <!-- Hidden tag pickers (shown as modals when row is tapped) -->
        <div id="tag-picker-overlay" class="ef-overlay hidden">
          <div class="ef-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
            <div class="ef-picker-header">
              <button type="button" id="picker-close" class="ef-close-btn" aria-label="Close">✕</button>
              <h3 id="picker-title">Select</h3>
            </div>
            <div id="picker-chips" class="categories-grid"></div>
            <div class="add-tag-row"><input id="picker-new" name="new-tag" type="text" aria-label="New tag name" placeholder="Add new…" maxlength="50" autocomplete="off" /><button type="button" id="picker-add-btn" class="add-tag-btn" aria-label="Add tag">+</button></div>
          </div>
        </div>

        <p id="rf-error" class="form-error" role="alert" aria-live="polite"></p>
      </form>
    </section>
  `;

  // === Tab switching ===
  const tabs = container.querySelectorAll<HTMLButtonElement>('.ef-tab');
  const panels = container.querySelectorAll<HTMLElement>('.ef-panel');

  function switchTab(target: string) {
    tabs.forEach(t => {
      const on = t.dataset.tab === target;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
    });
    panels.forEach(p => p.classList.toggle('active', p.dataset.panel === target));
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab!));
  });

  // === Tag picker logic ===
  const overlay = container.querySelector<HTMLElement>('#tag-picker-overlay')!;
  const pickerChips = container.querySelector<HTMLElement>('#picker-chips')!;
  const pickerTitle = container.querySelector<HTMLElement>('#picker-title')!;
  const pickerNewInput = container.querySelector<HTMLInputElement>('#picker-new')!;

  // Track selected tags in state
  const selectedCourses = new Set(currentCourses);
  const selectedCategories = new Set([...currentMealTypes, ...currentCategories]);
  // Add global custom tags to the category pool for display
  const allCategoryOptions = [...new Set([...VALID_CATEGORIES, ...FOOD_CATEGORIES, ...customFoodTagsGlobal])];

  let activePicker: 'courses' | 'categories' | null = null;
  let closePicker: (() => void) | null = null;
  let dirty = false; // unsaved edits to an existing recipe

  // === Draft auto-save (new recipes only) ===
  // Captures the current form state so an unexpected page reload (iOS Safari
  // backgrounded-tab reload) does not lose the Owner's in-progress recipe.
  // Declared here, after selectedCourses/selectedCategories exist, so the
  // persist-on-import call below never hits a temporal-dead-zone error.
  const fieldVal = (sel: string) =>
    container.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel)?.value ?? '';
  function persistDraft() {
    if (!isNewRecipe) return;
    saveDraft({
      name: fieldVal('#rf-name'),
      sourceLink: fieldVal('#rf-source'),
      ingredientsText: fieldVal('#rf-ingredients'),
      method: fieldVal('#rf-method'),
      notes: fieldVal('#rf-notes'),
      servings: fieldVal('#rf-servings'),
      timeToCookMinutes: fieldVal('#rf-time'),
      costPerPortion: fieldVal('#rf-cost'),
      caloriesPerServing: fieldVal('#rf-calories'),
      proteinPerServing: fieldVal('#rf-protein'),
      courses: [...selectedCourses],
      categories: [...selectedCategories],
    });
  }

  if (isNewRecipe) {
    const formEl = container.querySelector<HTMLFormElement>('#recipe-form')!;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(persistDraft, 300);
    };
    formEl.addEventListener('input', scheduleSave);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persistDraft();
    });
    // Persist freshly-imported (link/Claude) data immediately.
    if (prefill) persistDraft();
  }

  function openPicker(type: 'courses' | 'categories') {
    activePicker = type;
    closePicker = showOverlay(overlay, { onClose: () => { activePicker = null; } });
    if (type === 'courses') {
      pickerTitle.textContent = 'Courses';
      renderPickerChips(COURSES, selectedCourses);
    } else {
      pickerTitle.textContent = 'Categories';
      renderPickerChips(allCategoryOptions, selectedCategories);
    }
  }

  function renderPickerChips(options: string[], selected: Set<string>) {
    pickerChips.innerHTML = options.map(opt =>
      `<label class="category-chip"><input type="checkbox" value="${escapeAttr(opt)}" ${selected.has(opt) ? 'checked' : ''} /> ${escapeHtml(opt)}</label>`
    ).join('');
    pickerChips.querySelectorAll<HTMLInputElement>('input').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) selected.add(cb.value);
        else selected.delete(cb.value);
        updateRowDisplays();
      });
    });
  }

  function updateRowDisplays() {
    container.querySelector<HTMLElement>('#courses-display')!.textContent =
      [...selectedCourses].join(', ') || '—';
    container.querySelector<HTMLElement>('#categories-display')!.textContent =
      [...selectedCategories].join(', ') || '—';
    persistDraft();
    if (!isNewRecipe) dirty = true;
  }

  container.querySelector<HTMLElement>('#row-courses')!.addEventListener('click', () => openPicker('courses'));
  container.querySelector<HTMLElement>('#row-categories')!.addEventListener('click', () => openPicker('categories'));

  container.querySelector<HTMLButtonElement>('#picker-close')!.addEventListener('click', () => closePicker?.());

  container.querySelector<HTMLButtonElement>('#picker-add-btn')!.addEventListener('click', () => {
    const val = pickerNewInput.value.trim().toLowerCase();
    if (!val) return;
    if (activePicker === 'courses') {
      selectedCourses.add(val);
      if (!COURSES.includes(val)) COURSES.push(val); // temporarily extend for this session
      renderPickerChips(COURSES, selectedCourses);
    } else if (activePicker === 'categories') {
      selectedCategories.add(val);
      if (!allCategoryOptions.includes(val)) allCategoryOptions.push(val);
      renderPickerChips(allCategoryOptions, selectedCategories);
    }
    pickerNewInput.value = '';
    updateRowDisplays();
  });

  // === Close / Cancel ===
  const formForDirty = container.querySelector<HTMLFormElement>('#recipe-form')!;
  if (!isNewRecipe) {
    formForDirty.addEventListener('input', () => { dirty = true; });
    window.addEventListener('beforeunload', (e) => {
      // Only while this form is still on screen.
      if (dirty && document.contains(formForDirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }
  let discardArmed = false;

  container.querySelector<HTMLButtonElement>('#ef-close')!.addEventListener('click', () => {
    if (dirty && !discardArmed) {
      discardArmed = true;
      showNotice('You have unsaved changes. Tap ✕ again to discard them.', 4000);
      window.setTimeout(() => { discardArmed = false; }, 4000);
      return;
    }
    // Explicit close discards the new-recipe draft so it doesn't resurface later.
    if (isNewRecipe) clearDraft();
    callbacks.onCancel();
  });

  // === Save ===
  container.querySelector<HTMLButtonElement>('#ef-save')!.addEventListener('click', async () => {
    const errorEl = container.querySelector<HTMLParagraphElement>('#rf-error')!;
    errorEl.textContent = '';

    const form = container.querySelector<HTMLFormElement>('#recipe-form')!;
    const formData = extractFormData(form, selectedCourses, selectedCategories);
    const errors = validateRecipeForm(formData);
    if (errors.length > 0) {
      errorEl.textContent = errors.map(e => e.message).join(' ');
      // Take the user to the first field with a problem.
      const target = FIELD_TARGETS[errors[0].field] ?? FIELD_TARGETS.name;
      switchTab(target.tab);
      container.querySelector<HTMLElement>(target.selector)?.focus();
      errorEl.scrollIntoView({ block: 'nearest' });
      return;
    }

    const saveBtn = container.querySelector<HTMLButtonElement>('#ef-save')!;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    const result = editId
      ? await updateRecipe(editId, {
          name: formData.name.trim(),
          source_link: formData.sourceLink || null,
          ingredients: formData.ingredients,
          method: formData.method,
          time_to_cook_minutes: formData.timeToCookMinutes,
          servings: formData.servings,
          filter_categories: formData.filterCategories,
          calories_per_serving: formData.caloriesPerServing,
          protein_per_serving: formData.proteinPerServing,
          cost_per_portion: formData.costPerPortion,
        })
      : await createRecipe({
          name: formData.name.trim(),
          source_link: formData.sourceLink || null,
          ingredients: formData.ingredients,
          method: formData.method,
          time_to_cook_minutes: formData.timeToCookMinutes,
          servings: formData.servings,
          filter_categories: formData.filterCategories,
          calories_per_serving: formData.caloriesPerServing,
          protein_per_serving: formData.proteinPerServing,
          cost_per_portion: formData.costPerPortion,
        });

    saveBtn.disabled = false;
    saveBtn.textContent = 'Save';

    if (!result.ok) {
      errorEl.textContent = result.error ?? 'Couldn’t save the recipe. Check your connection and try again.';
      return;
    }

    // Saved successfully — the draft is no longer needed.
    dirty = false;
    clearDraft();
    callbacks.onSaved();
  });
}

function extractFormData(form: HTMLFormElement, courses: Set<string>, categories: Set<string>) {
  const name = (form.elements.namedItem('name') as HTMLInputElement).value;
  const sourceLink = (form.elements.namedItem('sourceLink') as HTMLInputElement).value;
  const ingredientsRaw = (form.elements.namedItem('ingredients') as HTMLTextAreaElement).value;
  const method = (form.elements.namedItem('method') as HTMLTextAreaElement).value;
  const timeRaw = (form.elements.namedItem('timeToCookMinutes') as HTMLInputElement).value;
  const servingsRaw = (form.elements.namedItem('servings') as HTMLInputElement).value;
  const caloriesRaw = (form.elements.namedItem('caloriesPerServing') as HTMLInputElement).value;
  const proteinRaw = (form.elements.namedItem('proteinPerServing') as HTMLInputElement).value;
  const costRaw = (form.elements.namedItem('costPerPortion') as HTMLInputElement).value;

  // Combine courses + categories into filter_categories for storage
  const filterCategories = [...courses, ...categories];

  const ingredients: RecipeIngredient[] = ingredientsRaw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map(parseIngredientLine);

  return {
    name,
    sourceLink,
    ingredients,
    method,
    timeToCookMinutes: timeRaw ? Number(timeRaw) : null,
    servings: servingsRaw ? Number(servingsRaw) : null,
    caloriesPerServing: caloriesRaw ? Number(caloriesRaw) : null,
    proteinPerServing: proteinRaw ? Number(proteinRaw) : null,
    costPerPortion: costRaw ? Number(costRaw) : null,
    filterCategories,
  };
}

function parseIngredientLine(line: string): RecipeIngredient {
  const match = line.match(/^([\d.\/]+)\s*([a-zA-Z]*)\s+(.+)$/);
  if (match) {
    const quantity = Number(match[1]);
    return {
      name: match[3].trim(),
      quantity: Number.isNaN(quantity) ? null : quantity,
      unit: match[2] || null,
    };
  }
  return { name: line, quantity: null, unit: null };
}

function formatIngredient(ing: RecipeIngredient): string {
  const parts: string[] = [];
  if (ing.quantity != null) parts.push(String(ing.quantity));
  if (ing.unit) parts.push(ing.unit);
  parts.push(ing.name);
  return parts.join(' ');
}

function escapeAttr(s: string): string {
  return s.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
