import type { RecipeRecord } from '../lib/recipeStore';
import { updateRecipe, deleteRecipe, createRecipe, setFavorite } from '../lib/recipeStore';
import { getPhotoUrl, uploadRecipePhoto } from '../lib/photoStorage';
import { getPexelsImageUrl } from '../lib/pexelsImages';
import { renderAddToShoppingList } from './addToShoppingList';
import { scaleIngredients, formatQuantity } from '../lib/ingredientScaling';
import { showNotice, showUndoToast } from './undoToast';

export interface RecipeDetailCallbacks {
  onBack: () => void;
  onDeleted: () => void;
  onEdit: (recipe: RecipeRecord) => void;
}

export function renderRecipeDetail(container: HTMLElement, recipe: RecipeRecord, callbacks: RecipeDetailCallbacks): void {
  const photoUrl = getPhotoUrl(recipe.photo_path);
  const baseServings = recipe.servings ?? 1;
  let currentServings = baseServings;

  // Build photo HTML
  const photoHtml = photoUrl
    ? `<div class="rd-hero"><img src="${photoUrl}" alt="" width="480" height="240" class="rd-hero-img" /></div>`
    : `<div class="rd-hero rd-hero-placeholder" id="detail-photo-placeholder" aria-hidden="true">🍽️</div>`;

  // Pexels fallback
  if (!photoUrl) {
    getPexelsImageUrl(recipe.name).then((url) => {
      if (url) {
        const placeholder = container.querySelector('#detail-photo-placeholder');
        if (placeholder) {
          placeholder.innerHTML = `<img src="${url}" alt="" width="480" height="240" class="rd-hero-img" />`;
          placeholder.classList.remove('rd-hero-placeholder');
        }
      }
    });
  }

  // Nutrition summary (compact)
  const nutritionPills = buildNutritionPills(recipe);

  container.innerHTML = `
    <section class="rd">
      ${photoHtml}
      <div class="rd-photo-actions">
        <label class="rd-upload-btn" for="photo-upload-input" aria-label="Upload photo"><span aria-hidden="true">📷</span></label>
        <input id="photo-upload-input" name="photo" type="file" accept="image/jpeg,image/png,image/webp" class="hidden-file-input" />
      </div>

      <div class="rd-content">
        <button id="detail-back" type="button" class="rd-back-btn">← Back</button>

        <div class="rd-title-row">
          <h2 class="rd-title">${esc(recipe.name)}</h2>
          <button id="detail-fav" type="button" class="rd-fav ${recipe.is_favorite ? 'active' : ''}" aria-label="Favourite" aria-pressed="${recipe.is_favorite}">${recipe.is_favorite ? '★' : '☆'}</button>
        </div>

        <div class="rd-meta">
          ${recipe.time_to_cook_minutes ? `<span class="rd-meta-item">⏱ ${recipe.time_to_cook_minutes} min</span>` : ''}
          ${recipe.servings ? `<span class="rd-meta-item">🍽 ${recipe.servings} servings</span>` : ''}
          ${recipe.cost_per_portion != null ? `<span class="rd-meta-item">💰 £${recipe.cost_per_portion.toFixed(2)}</span>` : ''}
        </div>

        <div class="rd-rating">
          <span id="star-display" class="rd-stars" aria-live="polite">${renderStars(recipe.rating)}</span>
          <span class="rd-star-btns" role="group" aria-label="Set rating">${[1,2,3,4,5].map(n => `<button class="star-btn" type="button" data-rating="${n}" aria-label="Rate ${n} out of 5">${n}</button>`).join('')}<button class="star-btn" type="button" data-rating="0" aria-label="Clear rating">✕</button></span>
        </div>

        ${recipe.filter_categories.length > 0 ? `<div class="rd-tags">${recipe.filter_categories.map(c => `<span class="tag">${esc(c)}</span>`).join('')}</div>` : ''}
        ${nutritionPills ? `<div class="rd-nutrition-pills">${nutritionPills}</div>` : ''}
        ${recipe.source_link ? `<a href="${esc(recipe.source_link)}" target="_blank" rel="noopener" class="rd-source-link">View source ↗</a>` : ''}

        <div class="rd-action-bar">
          <button id="detail-edit" type="button"><span aria-hidden="true">✏️</span> Edit</button>
          <button id="detail-duplicate" type="button"><span aria-hidden="true">📋</span> Copy</button>
          <button id="detail-share" type="button"><span aria-hidden="true">📤</span> Share</button>
          <button id="add-to-sl" type="button"><span aria-hidden="true">🛒</span> Shop</button>
        </div>

        <div class="rd-section">
          <div class="rd-section-header">
            <h3>Ingredients</h3>
            <div class="serving-adjuster">
              <button id="servings-down" type="button" class="serving-btn" aria-label="Fewer servings">−</button>
              <span id="servings-display" aria-live="polite">${currentServings}</span>
              <button id="servings-up" type="button" class="serving-btn" aria-label="More servings">+</button>
            </div>
          </div>
          <ul class="rd-ingredients" id="ingredients-list">
            ${renderIngredientsList(recipe.ingredients, baseServings, currentServings)}
          </ul>
        </div>

        <div class="rd-section">
          <h3>Method</h3>
          <div class="rd-method">${esc(recipe.method).replace(/\n/g, '<br>')}</div>
        </div>

        <div class="rd-section">
          <h3>Notes</h3>
          <textarea id="detail-notes" name="notes" rows="3" maxlength="5000" aria-label="Cook notes" autocomplete="off" placeholder="Add cook notes…">${esc(recipe.cook_notes)}</textarea>
          <button id="save-notes" type="button" class="rd-save-btn">Save notes</button>
          <p id="notes-status" class="form-error" role="status" aria-live="polite"></p>
        </div>

        <details class="rd-section rd-nutrition-section">
          <summary>Nutrition (per serving)</summary>
          <div class="nutrition-grid">
            <div class="nutrition-row"><label class="nutr-label" for="edit-serving-size">Serving size</label><input id="edit-serving-size" name="serving-size" type="text" autocomplete="off" maxlength="50" value="${esc(recipe.serving_size ?? '')}" placeholder="e.g. 1 bowl" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-calories">Calories</label><input id="edit-calories" name="calories" type="number" autocomplete="off" inputmode="decimal" min="0" step="1" value="${recipe.calories_per_serving ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-protein">Protein (g)</label><input id="edit-protein" name="protein" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.protein_per_serving ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-fat">Total Fat (g)</label><input id="edit-fat" name="fat" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.total_fat ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-sat-fat">Sat Fat (g)</label><input id="edit-sat-fat" name="sat-fat" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.saturated_fat ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-cholesterol">Cholesterol (mg)</label><input id="edit-cholesterol" name="cholesterol" type="number" autocomplete="off" inputmode="decimal" min="0" step="1" value="${recipe.cholesterol ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-sodium">Sodium (mg)</label><input id="edit-sodium" name="sodium" type="number" autocomplete="off" inputmode="decimal" min="0" step="1" value="${recipe.sodium ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-carbs">Carbs (g)</label><input id="edit-carbs" name="carbs" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.total_carbohydrate ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-fiber">Fiber (g)</label><input id="edit-fiber" name="fiber" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.dietary_fiber ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-sugars">Sugars (g)</label><input id="edit-sugars" name="sugars" type="number" autocomplete="off" inputmode="decimal" min="0" step="0.1" value="${recipe.sugars ?? ''}" /></div>
            <div class="nutrition-row"><label class="nutr-label" for="edit-cost">Cost (£)</label><input id="edit-cost" name="cost" type="number" autocomplete="off" inputmode="decimal" min="0" max="9999.99" step="0.01" value="${recipe.cost_per_portion ?? ''}" /></div>
          </div>
          <button id="save-nutrition" type="button" class="rd-save-btn">Save nutrition</button>
          <p id="nutrition-status" class="form-error" role="status" aria-live="polite"></p>
        </details>

        <div class="rd-danger-zone">
          <button id="delete-recipe" type="button" class="danger-action">Delete recipe</button>
        </div>
        <p id="photo-status" class="form-error" role="status" aria-live="polite"></p>
      </div>
    </section>
  `;

  // === EVENT LISTENERS ===

  container.querySelector<HTMLButtonElement>('#detail-back')!.addEventListener('click', callbacks.onBack);

  container.querySelector<HTMLButtonElement>('#detail-edit')!.addEventListener('click', () => callbacks.onEdit(recipe));

  // Favourite toggle
  container.querySelector<HTMLButtonElement>('#detail-fav')!.addEventListener('click', async () => {
    const btn = container.querySelector<HTMLButtonElement>('#detail-fav')!;
    const nowFav = !recipe.is_favorite;
    btn.classList.toggle('active', nowFav);
    btn.setAttribute('aria-pressed', String(nowFav));
    btn.textContent = nowFav ? '★' : '☆';
    if (nowFav) btn.animate([{ transform: 'scale(0.8)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    const result = await setFavorite(recipe.id, nowFav);
    if (result.ok) {
      recipe.is_favorite = nowFav;
    } else {
      btn.classList.toggle('active', !nowFav);
      btn.setAttribute('aria-pressed', String(!nowFav));
      btn.textContent = !nowFav ? '★' : '☆';
      showNotice('Couldn’t update favourite. Check your connection and try again.');
    }
  });

  container.querySelector<HTMLButtonElement>('#detail-duplicate')!.addEventListener('click', async () => {
    const result = await createRecipe({
      name: recipe.name + ' (copy)',
      source_link: recipe.source_link,
      ingredients: recipe.ingredients,
      method: recipe.method,
      time_to_cook_minutes: recipe.time_to_cook_minutes,
      servings: recipe.servings,
      filter_categories: recipe.filter_categories,
      calories_per_serving: recipe.calories_per_serving,
      protein_per_serving: recipe.protein_per_serving,
      cost_per_portion: recipe.cost_per_portion,
    });
    if (result.ok) callbacks.onBack();
    else showNotice('Couldn’t copy the recipe. Check your connection and try again.');
  });

  container.querySelector<HTMLButtonElement>('#detail-share')!.addEventListener('click', async () => {
    const text = formatRecipeForShare(recipe);
    if (navigator.share) {
      try { await navigator.share({ title: recipe.name, text }); } catch { /* cancelled */ }
    } else {
      try {
        await navigator.clipboard.writeText(text);
        showNotice('Recipe copied to clipboard');
      } catch {
        showNotice('Couldn’t copy. Allow clipboard access and try again.');
      }
    }
  });

  // Photo upload
  container.querySelector<HTMLInputElement>('#photo-upload-input')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const statusEl = container.querySelector<HTMLParagraphElement>('#photo-status')!;
    statusEl.textContent = 'Uploading…';
    const result = await uploadRecipePhoto(recipe.id, file);
    if (result.ok && result.path) {
      await updateRecipe(recipe.id, { photo_path: result.path });
      recipe.photo_path = result.path;
      renderRecipeDetail(container, recipe, callbacks);
    } else {
      statusEl.textContent = result.error ?? 'Couldn’t upload the photo. Check your connection and try again.';
    }
  });

  // Rating
  container.querySelectorAll<HTMLButtonElement>('.star-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const val = Number(btn.dataset.rating);
      const rating = val === 0 ? null : val;
      const result = await updateRecipe(recipe.id, { rating });
      if (result.ok) {
        recipe.rating = rating;
        container.querySelector<HTMLSpanElement>('#star-display')!.innerHTML = renderStars(rating);
      }
    });
  });

  // Serving adjuster
  function updateIngredientsDisplay() {
    container.querySelector<HTMLElement>('#ingredients-list')!.innerHTML = renderIngredientsList(recipe.ingredients, baseServings, currentServings);
    container.querySelector<HTMLElement>('#servings-display')!.textContent = String(currentServings);
  }

  container.querySelector<HTMLButtonElement>('#servings-down')!.addEventListener('click', () => {
    if (currentServings > 1) { currentServings--; updateIngredientsDisplay(); }
  });
  container.querySelector<HTMLButtonElement>('#servings-up')!.addEventListener('click', () => {
    if (currentServings < 99) { currentServings++; updateIngredientsDisplay(); }
  });

  // Add to shopping list
  container.querySelector<HTMLButtonElement>('#add-to-sl')!.addEventListener('click', () => {
    const scaled = scaleIngredients(recipe.ingredients, baseServings, currentServings);
    renderAddToShoppingList(container, { ...recipe, ingredients: scaled }, () => renderRecipeDetail(container, recipe, callbacks));
  });

  // Notes
  container.querySelector<HTMLButtonElement>('#save-notes')!.addEventListener('click', async () => {
    const text = container.querySelector<HTMLTextAreaElement>('#detail-notes')!.value;
    const statusEl = container.querySelector<HTMLParagraphElement>('#notes-status')!;
    const result = await updateRecipe(recipe.id, { cook_notes: text });
    statusEl.textContent = result.ok ? 'Saved.' : 'Couldn’t save the notes. Check your connection and try again.';
    if (result.ok) recipe.cook_notes = text;
  });

  // Nutrition save
  container.querySelector<HTMLButtonElement>('#save-nutrition')!.addEventListener('click', async () => {
    const val = (id: string) => {
      const el = container.querySelector<HTMLInputElement>(id)!;
      return el.value ? Number(el.value) : null;
    };
    const statusEl = container.querySelector<HTMLParagraphElement>('#nutrition-status')!;
    const result = await updateRecipe(recipe.id, {
      calories_per_serving: val('#edit-calories'),
      protein_per_serving: val('#edit-protein'),
      total_fat: val('#edit-fat'),
      saturated_fat: val('#edit-sat-fat'),
      cholesterol: val('#edit-cholesterol'),
      sodium: val('#edit-sodium'),
      total_carbohydrate: val('#edit-carbs'),
      dietary_fiber: val('#edit-fiber'),
      sugars: val('#edit-sugars'),
      cost_per_portion: val('#edit-cost'),
      serving_size: container.querySelector<HTMLInputElement>('#edit-serving-size')!.value.trim() || null,
    });
    statusEl.textContent = result.ok ? 'Saved.' : 'Couldn’t save nutrition. Check your connection and try again.';
  });

  // Delete
  container.querySelector<HTMLButtonElement>('#delete-recipe')!.addEventListener('click', async () => {
    const shouldDelete = await showUndoToast('Recipe deleted');
    if (shouldDelete) {
      const result = await deleteRecipe(recipe.id);
      if (result.ok) callbacks.onDeleted();
      else showNotice('Couldn’t delete the recipe. Check your connection and try again.');
    }
  });
}

// === HELPERS ===

function renderStars(rating: number | null): string {
  if (rating == null) return '<span class="unrated">Not rated</span>';
  return `<span role="img" aria-label="Rated ${rating} out of 5">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</span>`;
}

function formatIngredient(i: { name: string; quantity: number | null; unit: string | null }): string {
  const parts: string[] = [];
  if (i.quantity != null) parts.push(formatQuantity(i.quantity));
  if (i.unit) parts.push(i.unit);
  parts.push(i.name);
  return parts.join(' ');
}

function renderIngredientsList(ingredients: { name: string; quantity: number | null; unit: string | null }[], base: number, current: number): string {
  return scaleIngredients(ingredients, base, current).map(i => `<li>${esc(formatIngredient(i))}</li>`).join('');
}

function buildNutritionPills(recipe: RecipeRecord): string {
  const parts: string[] = [];
  if (recipe.calories_per_serving != null) parts.push(`${recipe.calories_per_serving} kcal`);
  if (recipe.protein_per_serving != null) parts.push(`${recipe.protein_per_serving}g protein`);
  if (recipe.calories_per_serving && recipe.calories_per_serving > 0 && recipe.protein_per_serving != null) {
    parts.push(`${(recipe.protein_per_serving / recipe.calories_per_serving * 1000).toFixed(0)}g/1000kcal`);
  }
  if (parts.length === 0) return '';
  return parts.map(p => `<span class="tag">${p}</span>`).join('');
}

function formatRecipeForShare(recipe: RecipeRecord): string {
  const lines: string[] = [recipe.name, ''];
  if (recipe.servings) lines.push(`Servings: ${recipe.servings}`);
  if (recipe.time_to_cook_minutes) lines.push(`Time: ${recipe.time_to_cook_minutes} min`);
  lines.push('', 'Ingredients:');
  for (const ing of recipe.ingredients) {
    const p: string[] = [];
    if (ing.quantity != null) p.push(String(ing.quantity));
    if (ing.unit) p.push(ing.unit);
    p.push(ing.name);
    lines.push('• ' + p.join(' '));
  }
  lines.push('', 'Method:', recipe.method);
  if (recipe.source_link) lines.push('', `Source: ${recipe.source_link}`);
  return lines.join('\n');
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
