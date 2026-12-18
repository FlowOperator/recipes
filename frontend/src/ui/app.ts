import { signOut } from '../lib/auth';
import { renderAddViaLink } from './addViaLink';
import { renderAddViaClaude } from './addViaClaude';
import { renderRecipeForm } from './recipeForm';
import { renderRecipeDetail } from './recipeDetail';
import { renderShoppingListView } from './shoppingListView';
import { renderPlannerView } from './plannerView';
import { listRecipes, getRecipe, type RecipeRecord } from '../lib/recipeStore';
import { deleteRecipe, setFavorite, persistRecipeOrder } from '../lib/recipeStore';
import { openPlanDialog, openRecipeMenu, type MoveDirection } from './recipeActions';
import { getPhotoUrl, getPlaceholderEmoji } from '../lib/photoStorage';
import { getPexelsImageUrl } from '../lib/pexelsImages';
import { filterByCategories } from '../lib/recipeFilters';
import { VALID_CATEGORIES, COURSES } from '../lib/recipeValidation';
import type { ExtractedRecipeFields } from '../lib/recipeTypes';
import { showUndoToast } from './undoToast';

/** True while a recipe card is lifted for drag/menu, so pull-to-refresh stays out of the way. */
let holdActive = false;

export function renderApp(container: HTMLElement, onSignOut: () => void): void {
  container.innerHTML = `
    <section class="app-shell">
      <header class="app-header">
        <button class="app-header-brand" id="brand-home" type="button" aria-label="Nick’s Picks, go to Home">
          <span class="app-header-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M13 13l8 8" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>
          </span>
          <h1 translate="no">Nick’s Picks</h1>
        </button>
        <div class="app-header-actions">
          <button id="search-toggle" type="button" class="header-btn" aria-label="Search recipes">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="2"/><path d="M20 20l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </div>
      </header>
      <div id="offline-banner" class="offline-banner hidden" role="status">You’re offline. Your shopping list and saved recipes are still available.</div>
      <main id="app-main"></main>
      <nav class="bottom-nav" aria-label="Main">
        <button id="nav-browse" type="button" class="nav-active" aria-current="page">
          <span class="nav-icon-wrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 11l9-7 9 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 10v9h5v-6h4v6h5v-9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          Home
        </button>
        <button id="nav-shop" type="button">
          <span class="nav-icon-wrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8h16l-1.4 11a2 2 0 01-2 1.7H7.4a2 2 0 01-2-1.7L4 8z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 8V6a4 4 0 018 0v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>
          Shopping
        </button>
        <button id="nav-add" type="button" class="nav-add-btn">
          <span class="nav-add-circle"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg></span>
          Add
        </button>
        <button id="nav-planner" type="button">
          <span class="nav-icon-wrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 2v4M16 2v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>
          Planner
        </button>
        <button id="nav-settings" type="button">
          <span class="nav-icon-wrap"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>
          Settings
        </button>
      </nav>
    </section>
  `;

  container.querySelector<HTMLButtonElement>('#search-toggle')!.addEventListener('click', () => {
    // Focus the search input if we're on browse, otherwise go to browse
    if (!main.querySelector('#recipe-search')) {
      showBrowse();
    }
    setTimeout(() => {
      main.querySelector<HTMLInputElement>('#recipe-search')?.focus();
    }, 50);
  });

  container.querySelector<HTMLElement>('#brand-home')!.addEventListener('click', () => {
    showBrowse();
  });

  const main = container.querySelector<HTMLElement>('#app-main')!;
  const navButtons = container.querySelectorAll<HTMLButtonElement>('.bottom-nav button');

  function setActiveNav(activeId: string) {
    navButtons.forEach((btn) => {
      const on = btn.id === activeId;
      btn.classList.toggle('nav-active', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    // Ease the new view in once per navigation (not on every in-view re-render).
    main.classList.remove('view-enter');
    void main.offsetWidth;
    main.classList.add('view-enter');
  }
  main.addEventListener('animationend', (e) => {
    if ((e.target as HTMLElement).parentElement === main) main.classList.remove('view-enter');
  });

  function showRecipeForm(prefill: ExtractedRecipeFields | null, sourceLink: string | null) {
    renderRecipeForm(main, prefill, sourceLink, {
      onSaved: () => showBrowse(),
      onCancel: () => showBrowse(),
    });
  }

  function showAddMenu() {
    setActiveNav('nav-add');
    main.innerHTML = `
      <section class="add-menu-view" style="padding-top:12px;">
        <h2 style="font:700 26px/1.2 var(--font-heading);color:var(--text-dark);margin-bottom:6px">Add a recipe</h2>
        <p style="font:400 14px/1.4 var(--font-body);color:var(--text-mid);margin-bottom:20px">Choose how you'd like to bring it in</p>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <button id="add-ai" type="button" class="add-option-card">
            <span class="add-option-icon" style="background:var(--terracotta)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" fill="#fff"/></svg>
            </span>
            <span class="add-option-text">
              <strong>AI Import</strong>
              <small>Paste a photo, video link, or description — AI fills in the details</small>
            </span>
          </button>
          <button id="add-link" type="button" class="add-option-card">
            <span class="add-option-icon" style="background:var(--olive)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>
            </span>
            <span class="add-option-text">
              <strong>From a link</strong>
              <small>Paste a URL and auto-extract the recipe</small>
            </span>
          </button>
          <button id="add-manual" type="button" class="add-option-card">
            <span class="add-option-icon" style="background:var(--text-muted)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </span>
            <span class="add-option-text">
              <strong>Manual entry</strong>
              <small>Type it in yourself from scratch</small>
            </span>
          </button>
        </div>
      </section>
    `;

    container.querySelector<HTMLButtonElement>('#add-ai')!.addEventListener('click', showClaudeView);
    container.querySelector<HTMLButtonElement>('#add-link')!.addEventListener('click', showLinkView);
    container.querySelector<HTMLButtonElement>('#add-manual')!.addEventListener('click', showManualView);
  }

  function showLinkView() {
    setActiveNav('nav-add');
    renderAddViaLink(main, {
      onExtracted: (fields, sourceLink) => showRecipeForm(fields, sourceLink),
      onManualEntry: () => showRecipeForm(null, null),
    });
  }

  function showClaudeView() {
    setActiveNav('nav-add');
    renderAddViaClaude(main, {
      onExtracted: (fields) => showRecipeForm(fields, null),
      onManualEntry: () => showRecipeForm(null, null),
    });
  }

  function showManualView() {
    setActiveNav('nav-add');
    showRecipeForm(null, null);
  }

  function showPlannerView() {
    setActiveNav('nav-planner');
    renderPlannerView(main, {
      onOpenRecipe: async (id) => {
        const recipe = await getRecipe(id);
        if (recipe) {
          renderRecipeDetail(main, recipe, {
            onBack: () => showPlannerView(),
            onDeleted: () => showPlannerView(),
            onEdit: (r) => showEditForm(r),
          });
        }
      },
    });
  }

  function showSettingsView() {
    setActiveNav('nav-settings');
    main.innerHTML = `
      <section class="settings-view">
        <h2>Settings</h2>
        <div class="settings-item">
          <span>Account</span>
          <button id="settings-signout" type="button">Sign out</button>
        </div>

        <div class="settings-about">
          <h3>About Nick's Picks</h3>
          <p>Your personal recipe manager — built to keep track of what you cook, plan meals for the week, and make shopping easier.</p>
          <ul>
            <li><strong>Recipe library</strong> — save recipes from links, AI import, or manual entry with full nutrition tracking</li>
            <li><strong>Smart search</strong> — find recipes by name, ingredient, or category with protein-density sorting</li>
            <li><strong>Serving scaler</strong> — adjust servings and watch ingredients scale automatically (smart enough to skip salt &amp; pepper)</li>
            <li><strong>Meal planner</strong> — plan your week with a 7-day view, assign recipes to breakfast, lunch, dinner, or snacks</li>
            <li><strong>Shopping list</strong> — add ingredients from recipes (scaled to your serving size), combines duplicates, organised by aisle</li>
            <li><strong>Share &amp; duplicate</strong> — copy recipes as text or duplicate to create variations</li>
            <li><strong>Photo upload</strong> — add your own photos or let Pexels fill in with stock imagery</li>
          </ul>
          <p class="settings-version">v2.0 · Made with care for good food</p>
        </div>
      </section>
    `;
    container.querySelector<HTMLButtonElement>('#settings-signout')!.addEventListener('click', async () => {
      await signOut();
      onSignOut();
    });
  }

  function showEditForm(recipe: RecipeRecord) {
    // Split filter_categories back into courses vs categories
    const allTags = recipe.filter_categories || [];
    const courses = allTags.filter(t => COURSES.includes(t));
    const categories = allTags.filter(t => !COURSES.includes(t));

    const prefill = {
      name: recipe.name,
      sourceLink: recipe.source_link ?? undefined,
      ingredients: recipe.ingredients,
      method: recipe.method,
      timeToCookMinutes: recipe.time_to_cook_minutes ?? undefined,
      servings: recipe.servings ?? undefined,
      caloriesPerServing: recipe.calories_per_serving ?? undefined,
      proteinPerServing: recipe.protein_per_serving ?? undefined,
      costPerServing: recipe.cost_per_portion ?? undefined,
      mealType: categories.filter(t => VALID_CATEGORIES.includes(t)),
      course: courses,
      category: categories.filter(t => !VALID_CATEGORIES.includes(t)),
    };
    renderRecipeForm(main, prefill, recipe.source_link, {
      onSaved: () => showBrowse(),
      onCancel: () => showBrowse(),
    }, recipe.id);
  }

  async function showBrowse() {
    setActiveNav('nav-browse');
    main.innerHTML = `<div class="skeleton-list" role="status" aria-busy="true"><span class="sr-only">Loading recipes…</span>${'<div class="skeleton-card" aria-hidden="true"></div>'.repeat(4)}</div>`;
    const recipes = await listRecipes();

    if (recipes.length === 0) {
      main.innerHTML = `
        <div class="empty-state-hero">
          <div class="empty-state-icon">🍳</div>
          <h2>No recipes yet</h2>
          <p>Tap the + button to add your first recipe — import from a link, use AI, or type it in manually.</p>
        </div>
      `;
      return;
    }

    // Collect all unique categories across recipes for the filter bar
    const allCats = [...new Set(recipes.flatMap(r => r.filter_categories))].sort();
    const filterChipsHtml = allCats.map(c =>
      `<button class="filter-chip-btn" type="button" data-cat="${escapeAttr(c)}" aria-pressed="false">${escapeHtml(c)}</button>`
    ).join('');

    main.innerHTML = `
      <div class="ptr-indicator" id="ptr-indicator" aria-hidden="true">↓ Pull to refresh</div>
      <div class="browse-controls">
        <div class="search-row">
          <input id="recipe-search" name="search" type="search" aria-label="Search recipes" placeholder="Search recipes…" maxlength="100" autocomplete="off" enterkeyhint="search" />
        </div>
        <div class="sort-row">
          <button id="filter-fav" type="button" class="sort-btn" aria-pressed="false">★ Favourites</button>
          <button id="sort-protein" type="button" class="sort-btn" aria-pressed="false">Protein/cal ↓</button>
          <button id="sort-stars" type="button" class="sort-btn" aria-pressed="false">Rating ↓</button>
          <select id="filter-stars" name="min-rating" class="sort-btn" aria-label="Minimum rating">
            <option value="">All ratings</option>
            <option value="5">★★★★★</option>
            <option value="4">★★★★+</option>
            <option value="3">★★★+</option>
          </select>
        </div>
        <div class="filter-bar" id="filter-bar">${filterChipsHtml}</div>
      </div>
      <div id="recipe-list" class="recipe-grid">${recipes.map(renderRecipeCard).join('')}</div>
    `;

    let filteredRecipes = recipes;
    let sortByProtein = false;
    let sortByStars = false;
    let showFavoritesOnly = false;
    const activeFilters = new Set<string>();

    function applyFilters() {
      const searchTerm = (main.querySelector<HTMLInputElement>('#recipe-search')!).value.trim().toLowerCase();
      const minStars = (main.querySelector<HTMLSelectElement>('#filter-stars')!).value;

      filteredRecipes = recipes;

      // Favourites filter
      if (showFavoritesOnly) {
        filteredRecipes = filteredRecipes.filter(r => r.is_favorite);
      }

      // Category filter
      if (activeFilters.size > 0) {
        filteredRecipes = filterByCategories(filteredRecipes, [...activeFilters]);
      }

      // Search by name and ingredient
      if (searchTerm.length > 0) {
        filteredRecipes = filteredRecipes.filter(r =>
          r.name.toLowerCase().includes(searchTerm) ||
          r.ingredients.some(ing => ing.name.toLowerCase().includes(searchTerm))
        );
      }

      // Rating filter
      if (minStars) {
        const min = Number(minStars);
        filteredRecipes = filteredRecipes.filter(r => (r.rating ?? 0) >= min);
      }

      // Sort
      if (sortByProtein) {
        filteredRecipes = [...filteredRecipes].sort((a, b) => {
          const ratioA = (a.calories_per_serving && a.calories_per_serving > 0 && a.protein_per_serving != null)
            ? a.protein_per_serving / a.calories_per_serving : 0;
          const ratioB = (b.calories_per_serving && b.calories_per_serving > 0 && b.protein_per_serving != null)
            ? b.protein_per_serving / b.calories_per_serving : 0;
          return ratioB - ratioA;
        });
      }
      if (sortByStars) {
        filteredRecipes = [...filteredRecipes].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      }

      const listEl = main.querySelector<HTMLElement>('#recipe-list')!;
      if (filteredRecipes.length === 0) {
        listEl.innerHTML = '<p class="empty-state">No matching recipes found.</p>';
      } else {
        listEl.innerHTML = filteredRecipes.map(renderRecipeCard).join('');
        attachCardListeners(listEl);
      }
    }

    // Filter chip toggle
    main.querySelectorAll<HTMLButtonElement>('.filter-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat!;
        if (activeFilters.has(cat)) {
          activeFilters.delete(cat);
          btn.classList.remove('active');
          btn.setAttribute('aria-pressed', 'false');
        } else {
          activeFilters.add(cat);
          btn.classList.add('active');
          btn.setAttribute('aria-pressed', 'true');
        }
        applyFilters();
      });
    });

    main.querySelector<HTMLInputElement>('#recipe-search')!.addEventListener('input', applyFilters);
    main.querySelector<HTMLButtonElement>('#filter-fav')!.addEventListener('click', () => {
      showFavoritesOnly = !showFavoritesOnly;
      const favFilterBtn = main.querySelector<HTMLButtonElement>('#filter-fav')!;
      favFilterBtn.classList.toggle('sort-active', showFavoritesOnly);
      favFilterBtn.setAttribute('aria-pressed', String(showFavoritesOnly));
      applyFilters();
    });
    main.querySelector<HTMLButtonElement>('#sort-protein')!.addEventListener('click', () => {
      sortByProtein = !sortByProtein;
      sortByStars = false;
      const btn = main.querySelector<HTMLButtonElement>('#sort-protein')!;
      const btn2 = main.querySelector<HTMLButtonElement>('#sort-stars')!;
      btn.classList.toggle('sort-active', sortByProtein);
      btn2.classList.remove('sort-active');
      btn.setAttribute('aria-pressed', String(sortByProtein));
      btn2.setAttribute('aria-pressed', 'false');
      btn.textContent = sortByProtein ? 'Protein/cal ↓ ✓' : 'Protein/cal ↓';
      btn2.textContent = 'Rating ↓';
      applyFilters();
    });

    main.querySelector<HTMLButtonElement>('#sort-stars')!.addEventListener('click', () => {
      sortByStars = !sortByStars;
      sortByProtein = false;
      const btn = main.querySelector<HTMLButtonElement>('#sort-stars')!;
      const btn2 = main.querySelector<HTMLButtonElement>('#sort-protein')!;
      btn.classList.toggle('sort-active', sortByStars);
      btn2.classList.remove('sort-active');
      btn.setAttribute('aria-pressed', String(sortByStars));
      btn2.setAttribute('aria-pressed', 'false');
      btn.textContent = sortByStars ? 'Rating ↓ ✓' : 'Rating ↓';
      btn2.textContent = 'Protein/cal ↓';
      applyFilters();
    });

    main.querySelector<HTMLSelectElement>('#filter-stars')!.addEventListener('change', applyFilters);

    function attachCardListeners(el: HTMLElement) {
      el.querySelectorAll<HTMLElement>('.swipe-container').forEach((wrapper) => {
        const card = wrapper.querySelector<HTMLElement>('.recipe-card')!;
        let startX = 0;
        let currentX = 0;
        let swiping = false;
        let didSwipe = false;
        let startY = 0;
        let longPressTimer: number | undefined;
        let longPressed = false; // suppresses the click that follows a hold/drag
        let holdReady = false; // finger held long enough: drag or release-for-menu
        let dragging = false;
        let touching = false;
        let lastTouchAt = 0;
        let lastClientY = 0;
        let startScrollY = 0;
        let scrollRaf = 0;

        const cancelLongPress = () => {
          if (longPressTimer !== undefined) {
            window.clearTimeout(longPressTimer);
            longPressTimer = undefined;
          }
        };

        // --- iOS-style live reorder ---
        // Neighbours slide out of the way while the card floats under the finger,
        // then the card settles into the gap with a short ease-out.
        let items: HTMLElement[] = [];
        let rects: Array<{ top: number; bottom: number }> = [];
        let origIndex = 0;
        let slot = 0;
        let cardHeight = 0;
        let shift = 0;
        let finishing = false;
        const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

        const listEl = () => main.querySelector<HTMLElement>('#recipe-list');

        const resetHold = () => {
          cancelLongPress();
          holdReady = false;
          holdActive = false;
          dragging = false;
          cancelAnimationFrame(scrollRaf);
          wrapper.classList.remove('dragging', 'hold-ready');
          wrapper.style.transform = '';
          wrapper.style.transition = '';
          wrapper.style.zIndex = '';
          items.forEach(i => { i.style.transform = ''; i.style.transition = ''; });
          listEl()?.classList.remove('reordering');
          items = [];
        };

        const beginDrag = () => {
          const list = listEl();
          if (!list) return false;
          items = [...list.querySelectorAll<HTMLElement>('.swipe-container')];
          origIndex = items.indexOf(wrapper);
          if (origIndex === -1) return false;
          rects = items.map(i => {
            const r = i.getBoundingClientRect();
            return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
          });
          cardHeight = rects[origIndex].bottom - rects[origIndex].top;
          let gap = 0;
          if (origIndex < items.length - 1) gap = rects[origIndex + 1].top - rects[origIndex].bottom;
          else if (origIndex > 0) gap = rects[origIndex].top - rects[origIndex - 1].bottom;
          shift = cardHeight + gap;
          slot = origIndex;
          startScrollY = window.scrollY;
          list.classList.add('reordering');
          wrapper.classList.add('dragging');
          wrapper.style.zIndex = '50';
          return true;
        };

        const updateDrag = () => {
          const dy = lastClientY - startY + (window.scrollY - startScrollY);
          wrapper.style.transform = `translateY(${dy}px) scale(1.03)`;

          // New slot = how many of the other cards sit above the dragged card's centre.
          const centre = rects[origIndex].top + dy + cardHeight / 2;
          let newSlot = 0;
          items.forEach((_, j) => {
            if (j !== origIndex && (rects[j].top + rects[j].bottom) / 2 < centre) newSlot++;
          });
          if (newSlot !== slot) {
            slot = newSlot;
            navigator.vibrate?.(6);
          }
          items.forEach((it, j) => {
            if (j === origIndex) return;
            let ty = 0;
            if (j > origIndex && j <= slot) ty = -shift;
            else if (j < origIndex && j >= slot) ty = shift;
            it.style.transform = ty ? `translateY(${ty}px)` : '';
          });
        };

        // Scroll the page while the dragged card is held near the top/bottom edge.
        const autoScroll = () => {
          if (!dragging) return;
          const edge = 130;
          if (lastClientY < edge) window.scrollBy(0, -10);
          else if (lastClientY > window.innerHeight - edge) window.scrollBy(0, 10);
          updateDrag();
          scrollRaf = requestAnimationFrame(autoScroll);
        };

        const finishDrag = async () => {
          if (finishing) return;
          finishing = true;
          dragging = false;
          cancelAnimationFrame(scrollRaf);

          // Where the card should come to rest, relative to where it started.
          const restTop = slot > origIndex
            ? rects[slot].bottom - cardHeight
            : slot < origIndex ? rects[slot].top : rects[origIndex].top;
          const dy = restTop - rects[origIndex].top;
          wrapper.style.transition = `transform 0.22s ${EASE}`;
          wrapper.style.transform = `translateY(${dy}px) scale(1)`;
          await new Promise(r => setTimeout(r, 230));

          const id = card.dataset.id;
          const targetId = items[slot]?.querySelector<HTMLElement>('.recipe-card')?.dataset.id;
          const moved = slot !== origIndex;
          const before = slot < origIndex;
          // Clear the temporary transforms and re-render in the same tick so
          // there is no flash between the animation and the real list order.
          items.forEach(i => { i.style.transition = 'none'; });
          wrapper.style.transition = 'none';
          resetHold();
          finishing = false;
          if (moved && id && targetId) await moveRecipeTo(id, targetId, before);
        };

        const deleteWithUndo = async () => {
          const id = card.dataset.id;
          if (!id) return;
          wrapper.classList.add('pending-delete');
          const shouldDelete = await showUndoToast('Recipe deleted');
          if (!shouldDelete) {
            wrapper.classList.remove('pending-delete');
            return;
          }
          const result = await deleteRecipe(id);
          if (result.ok) showBrowse();
          else wrapper.classList.remove('pending-delete');
        };

        const openMenu = () => {
          cancelLongPress();
          const id = card.dataset.id;
          const rec = recipes.find(r => r.id === id);
          if (!rec) return;
          longPressed = true;
          swiping = false;
          card.style.transition = '';
          card.style.transform = '';
          openRecipeMenu(rec, {
            onEdited: (updated) => {
              Object.assign(rec, updated);
              applyFilters();
            },
            onMove: (dir) => { void moveRecipe(rec.id, dir); },
            onDelete: () => { void deleteWithUndo(); },
          });
        };

        // Always block the browser's own long-press menu. On touch devices the
        // hold gesture below handles things; right-click (mouse) opens our menu.
        card.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          if (touching || Date.now() - lastTouchAt < 800) return;
          openMenu();
          longPressed = false;
        });

        card.addEventListener('touchstart', (e) => {
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          lastClientY = startY;
          currentX = startX;
          swiping = true;
          didSwipe = false;
          longPressed = false;
          touching = true;
          lastTouchAt = Date.now();
          card.style.transition = 'none';
          resetHold();
          // Taps on the star, grip and menu buttons never start a hold.
          if ((e.target as HTMLElement).closest('.card-fav, .card-drag-handle, .card-menu-btn')) return;
          // Hold still for a moment: card lifts. Then drag = reorder, release = menu.
          longPressTimer = window.setTimeout(() => {
            longPressTimer = undefined;
            holdReady = true;
            holdActive = true;
            navigator.vibrate?.(30);
            wrapper.classList.add('hold-ready');
          }, 400);
        }, { passive: true });

        card.addEventListener('touchmove', (e) => {
          if (!swiping) return;
          const t = e.touches[0];

          if (holdReady) {
            e.preventDefault(); // stop page scroll while holding/dragging
            lastClientY = t.clientY;
            if (!dragging && (Math.abs(t.clientX - startX) > 6 || Math.abs(t.clientY - startY) > 6)) {
              longPressed = true;
              if (beginDrag()) {
                dragging = true;
                scrollRaf = requestAnimationFrame(autoScroll);
              }
            }
            if (dragging) updateDrag();
            return;
          }

          if (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10) {
            cancelLongPress();
          }
          currentX = t.clientX;
          const dx = currentX - startX;
          if (Math.abs(dx) > 15) {
            didSwipe = true;
            card.style.transform = `translateX(${dx}px)`;
            const leftAction = wrapper.querySelector<HTMLElement>('.swipe-action-left')!;
            const rightAction = wrapper.querySelector<HTMLElement>('.swipe-action-right')!;
            leftAction.style.opacity = dx < -30 ? '1' : '0';
            rightAction.style.opacity = dx > 30 ? '1' : '0';
          }
        }, { passive: false });

        card.addEventListener('touchcancel', () => {
          touching = false;
          lastTouchAt = Date.now();
          swiping = false;
          resetHold();
          card.style.transition = '';
          card.style.transform = '';
        }, { passive: true });

        card.addEventListener('touchend', async () => {
          touching = false;
          lastTouchAt = Date.now();
          if (dragging) {
            swiping = false;
            await finishDrag();
            return;
          }
          if (holdReady) {
            // Held without dragging: settle the card back, then show the action menu.
            swiping = false;
            resetHold();
            wrapper.animate([{ transform: 'scale(1.03)' }, { transform: 'scale(1)' }], { duration: 140, easing: EASE });
            openMenu();
            return;
          }
          cancelLongPress();
          if (!swiping) return;
          swiping = false;
          const dx = currentX - startX;
          card.style.transition = 'transform 0.2s, opacity 0.2s';
          const leftAction = wrapper.querySelector<HTMLElement>('.swipe-action-left')!;
          const rightAction = wrapper.querySelector<HTMLElement>('.swipe-action-right')!;

          if (dx < -100) {
            card.style.transform = 'translateX(-100%)';
            card.style.opacity = '0';
            const id = card.dataset.id;
            if (id) {
              const shouldDelete = await showUndoToast('Recipe deleted');
              let deleted = false;
              if (shouldDelete) {
                deleted = (await deleteRecipe(id)).ok;
                if (deleted) showBrowse();
              }
              if (!deleted) {
                card.style.transform = '';
                card.style.opacity = '';
                leftAction.style.opacity = '0';
              }
            }
          } else if (dx > 100) {
            card.style.transform = 'translateX(100%)';
            card.style.opacity = '0';
            const id = card.dataset.id;
            const name = card.querySelector<HTMLElement>('.card-title-btn')?.textContent ?? '';
            // Snap back, then ask which day and meal to plan it for.
            card.style.transform = '';
            card.style.opacity = '';
            rightAction.style.opacity = '0';
            if (id) {
              openPlanDialog(id, name, () => {
                card.classList.add('swipe-added');
                setTimeout(() => card.classList.remove('swipe-added'), 1000);
              });
            }
          } else {
            card.style.transform = '';
            card.style.opacity = '';
            leftAction.style.opacity = '0';
            rightAction.style.opacity = '0';
          }
        });

        card.addEventListener('click', async (e) => {
          // Suppress click if a swipe or long-press just happened
          if (didSwipe || longPressed) {
            longPressed = false;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          const id = card.dataset.id;
          if (!id) return;
          const recipe = await getRecipe(id);
          if (recipe) {
            renderRecipeDetail(main, recipe, {
              onBack: () => showBrowse(),
              onDeleted: () => showBrowse(),
              onEdit: (r) => showEditForm(r),
            });
          }
        });

        // Favourite toggle (stopPropagation so it doesn't open the recipe)
        const favBtn = card.querySelector<HTMLButtonElement>('.card-fav');
        favBtn?.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const id = favBtn.dataset.favId!;
          const nowFav = !favBtn.classList.contains('active');
          favBtn.classList.toggle('active', nowFav);
          favBtn.setAttribute('aria-pressed', String(nowFav));
          favBtn.textContent = nowFav ? '★' : '☆';
          if (nowFav) favBtn.animate([{ transform: 'scale(0.8)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
          // Keep the in-memory list in sync so the Favourites filter reflects it.
          const rec = recipes.find(r => r.id === id);
          if (rec) rec.is_favorite = nowFav;
          const result = await setFavorite(id, nowFav);
          if (!result.ok) {
            // revert on failure
            favBtn.classList.toggle('active', !nowFav);
            favBtn.setAttribute('aria-pressed', String(!nowFav));
            favBtn.textContent = !nowFav ? '★' : '☆';
            if (rec) rec.is_favorite = !nowFav;
          }
        });

        // Visible entry point to the same actions as a long-press (keyboard and discoverable).
        card.querySelector<HTMLButtonElement>('.card-menu-btn')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenu();
          longPressed = false;
        });

        // Drag-to-reorder, initiated only from the grip handle so it never
        // conflicts with the card's horizontal swipe or tap.
        const handle = card.querySelector<HTMLButtonElement>('.card-drag-handle');
        handle?.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          startReorder(wrapper, e);
        });
      });

      // Lazy-load Pexels images for cards without uploaded photos
      el.querySelectorAll<HTMLElement>('.card-photo.placeholder').forEach(async (placeholder) => {
        const name = placeholder.dataset.recipeName;
        if (!name) return;
        const url = await getPexelsImageUrl(name);
        if (url) {
          const img = document.createElement('img');
          img.src = url;
          img.alt = '';
          img.width = 72;
          img.height = 72;
          img.className = 'card-photo';
          img.loading = 'lazy';
          placeholder.replaceWith(img);
        }
      });
    }

    // Move a recipe relative to the currently visible list, then persist the
    // order across the full library.
    async function moveRecipe(id: string, dir: MoveDirection) {
      const visible = filteredRecipes.map(r => r.id);
      const vi = visible.indexOf(id);
      if (vi === -1) return;
      let targetId: string | undefined;
      let before = true;
      if (dir === 'top') targetId = visible[0];
      else if (dir === 'bottom') { targetId = visible[visible.length - 1]; before = false; }
      else if (dir === 'up') targetId = visible[vi - 1];
      else { targetId = visible[vi + 1]; before = false; }
      if (!targetId) return;
      await moveRecipeTo(id, targetId, before);
    }

    // Place a recipe immediately before/after another, re-render and persist.
    async function moveRecipeTo(id: string, targetId: string, before: boolean) {
      if (targetId === id) return;
      const moving = recipes.find(r => r.id === id);
      if (!moving) return;
      const previous = recipes.map(r => r.id);
      const rest = recipes.filter(r => r.id !== id);
      const ti = rest.findIndex(r => r.id === targetId);
      if (ti === -1) return;
      rest.splice(before ? ti : ti + 1, 0, moving);
      if (rest.every((r, i) => r.id === previous[i])) return; // dropped where it was
      recipes.splice(0, recipes.length, ...rest);
      applyFilters();
      await persistRecipeOrder(recipes.map(r => r.id));
    }

    // === Drag-to-reorder ===
    // Vertical drag of a card (started from its grip handle) reorders the list.
    // Reordering only applies to the full, unfiltered/unsorted view so the
    // persisted order stays meaningful; if a filter or sort is active we fall
    // back gracefully by still letting the user drag the visible items.
    function startReorder(wrapper: HTMLElement, startEvent: PointerEvent) {
      const listEl = main.querySelector<HTMLElement>('#recipe-list');
      if (!listEl) return;

      const items = [...listEl.querySelectorAll<HTMLElement>('.swipe-container')];
      const startY = startEvent.clientY;
      const rect = wrapper.getBoundingClientRect();
      const offsetY = startY - rect.top;

      wrapper.classList.add('dragging');
      wrapper.style.zIndex = '50';
      document.body.style.userSelect = 'none';

      const onMove = (ev: PointerEvent) => {
        const y = ev.clientY;
        wrapper.style.transform = `translateY(${y - startY}px)`;
        wrapper.style.position = 'relative';

        // Find the sibling we're hovering over and reorder in the DOM.
        for (const other of items) {
          if (other === wrapper) continue;
          const r = other.getBoundingClientRect();
          const mid = r.top + r.height / 2;
          if (y - offsetY < mid && other.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING) {
            listEl.insertBefore(wrapper, other);
            wrapper.style.transform = 'translateY(0)';
            break;
          }
          if (y - offsetY > mid && other.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_PRECEDING) {
            listEl.insertBefore(wrapper, other.nextSibling);
            wrapper.style.transform = 'translateY(0)';
            break;
          }
        }
      };

      const onUp = async () => {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        wrapper.classList.remove('dragging');
        wrapper.style.transform = '';
        wrapper.style.position = '';
        wrapper.style.zIndex = '';
        document.body.style.userSelect = '';

        // Read the new DOM order and persist it.
        const orderedIds = [...listEl.querySelectorAll<HTMLElement>('.recipe-card')]
          .map(c => c.dataset.id)
          .filter((id): id is string => Boolean(id));

        // Reorder the in-memory list to match so later re-renders are stable.
        recipes.sort((a, b) => orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id));
        await persistRecipeOrder(orderedIds);
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    }

    attachCardListeners(main.querySelector<HTMLElement>('#recipe-list')!);
  }

  // Pull-to-refresh is registered once. It only acts while the Home list is showing.
  setupPullToRefresh(main, () => { void showBrowse(); });

  container.querySelector<HTMLButtonElement>('#nav-browse')!.addEventListener('click', () => showBrowse());
  container.querySelector<HTMLButtonElement>('#nav-add')!.addEventListener('click', showAddMenu);
  container.querySelector<HTMLButtonElement>('#nav-shop')!.addEventListener('click', async () => {
    setActiveNav('nav-shop');
    renderShoppingListView(main);
  });
  container.querySelector<HTMLButtonElement>('#nav-planner')!.addEventListener('click', showPlannerView);
  container.querySelector<HTMLButtonElement>('#nav-settings')!.addEventListener('click', showSettingsView);

  // Offline indicator
  const banner = container.querySelector<HTMLElement>('#offline-banner')!;
  const syncOnline = () => banner.classList.toggle('hidden', navigator.onLine);
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  // Default view. With no connection, open straight to the shopping list
  // (stored on-device) since that's what you need in a shop with no signal.
  if (!navigator.onLine) {
    setActiveNav('nav-shop');
    renderShoppingListView(main);
  } else {
    showBrowse();
  }
}

function setupPullToRefresh(container: HTMLElement, onRefresh: () => void) {
  let startY = 0;
  let pulling = false;
  let pull = 0;
  const indicator = () => container.querySelector<HTMLElement>('#ptr-indicator');

  // Moves the pill with transform and opacity only (no layout work while pulling).
  const show = (el: HTMLElement, px: number, text: string) => {
    el.classList.add('pulling');
    el.style.transform = `translate(-50%, ${px}px)`;
    el.style.opacity = String(Math.min(px / 30, 1));
    el.textContent = text;
  };
  const hide = (el: HTMLElement) => {
    el.classList.remove('pulling');
    el.style.transform = '';
    el.style.opacity = '';
  };

  container.addEventListener('touchstart', (e) => {
    // Only activate on the Home list, scrolled to the very top, and never while a card is lifted.
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    pulling = scrollTop <= 5 && !holdActive && indicator() !== null;
    if (pulling) {
      startY = e.touches[0].clientY;
      pull = 0;
    }
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (!pulling) return;
    const el = indicator();
    if (!el) { pulling = false; return; }
    if (holdActive) {
      pulling = false;
      hide(el);
      return;
    }
    const dy = e.touches[0].clientY - startY;
    if (dy > 20) {
      pull = Math.min((dy - 20) * 0.4, 44);
      show(el, pull, pull >= 36 ? '↑ Release to refresh' : '↓ Pull to refresh');
    } else {
      pull = 0;
      hide(el);
    }
  }, { passive: true });

  container.addEventListener('touchend', () => {
    if (!pulling) return;
    pulling = false;
    const el = indicator();
    if (!el) return;
    if (pull >= 36 && !holdActive) {
      show(el, 36, 'Refreshing…');
      setTimeout(() => {
        hide(el);
        onRefresh();
      }, 400);
    } else {
      hide(el);
    }
  });
}
function buildNutritionBadge(recipe: RecipeRecord): string {
  if (recipe.calories_per_serving == null && recipe.protein_per_serving == null) return '';

  const parts: string[] = [];
  if (recipe.calories_per_serving != null) parts.push(`${recipe.calories_per_serving} kcal`);
  if (recipe.protein_per_serving != null) parts.push(`${recipe.protein_per_serving}g protein`);

  let ratioHtml = '';
  if (recipe.calories_per_serving && recipe.calories_per_serving > 0 && recipe.protein_per_serving != null) {
    const ratio = (recipe.protein_per_serving / recipe.calories_per_serving * 1000);
    const ratioRounded = ratio.toFixed(0);
    parts.push(`${ratioRounded}g/1000kcal`);

    // Visual bar: scale 0-150g/1000kcal range, capped at 100%
    const pct = Math.min(ratio / 150 * 100, 100);
    // Colour: green for high protein, amber for mid, red-ish for low
    const hue = Math.min(ratio * 0.8, 120); // 0=red, 60=yellow, 120=green
    ratioHtml = `<div class="protein-bar"><div class="protein-bar-fill" style="width:${pct}%;background:hsl(${hue},65%,45%)"></div></div>`;
  }

  return `<div class="card-nutrition">${parts.map(p => `<span>${p}</span>`).join('')}</div>${ratioHtml}`;
}

function renderRecipeCard(recipe: RecipeRecord): string {
  const photoUrl = getPhotoUrl(recipe.photo_path);
  const emoji = getPlaceholderEmoji(recipe.filter_categories);
  // The recipe name sits right next to the photo, so the photo itself is decorative.
  const photoHtml = photoUrl
    ? `<img src="${photoUrl}" alt="" width="72" height="72" class="card-photo" loading="lazy" />`
    : `<div class="card-photo placeholder" aria-hidden="true" data-recipe-name="${escapeAttr(recipe.name)}">${emoji}</div>`;

  const stars = recipe.rating
    ? `<span role="img" aria-label="Rated ${recipe.rating} out of 5">${'★'.repeat(recipe.rating)}${'☆'.repeat(5 - recipe.rating)}</span>`
    : '<span class="unrated">Not rated</span>';

  const nutritionHtml = buildNutritionBadge(recipe);

  const favClass = recipe.is_favorite ? 'card-fav active' : 'card-fav';
  const favIcon = recipe.is_favorite ? '★' : '☆';
  const name = escapeAttr(recipe.name);

  return `
    <div class="swipe-container">
      <div class="swipe-action swipe-action-left" aria-hidden="true">🗑 Delete</div>
      <div class="swipe-action swipe-action-right" aria-hidden="true">📅 Plan</div>
      <article class="recipe-card" data-id="${recipe.id}">
        <button class="${favClass}" data-fav-id="${recipe.id}" type="button" aria-label="Favourite ${name}" aria-pressed="${recipe.is_favorite}">${favIcon}</button>
        <button class="card-menu-btn" type="button" aria-label="More actions for ${name}" aria-haspopup="dialog">⋯</button>
        <button class="card-drag-handle" type="button" aria-hidden="true" tabindex="-1">⠿</button>
        ${photoHtml}
        <div class="card-body">
          <h3><button class="card-title-btn" type="button">${escapeHtml(recipe.name)}</button></h3>
          <div class="card-meta">
            <span class="card-rating">${stars}</span>
            ${recipe.time_to_cook_minutes ? `<span>${recipe.time_to_cook_minutes} min</span>` : ''}
            ${recipe.servings ? `<span>${recipe.servings} servings</span>` : ''}
          </div>
          ${nutritionHtml}
          <div class="card-categories">${recipe.filter_categories.map((c) => `<span class="tag">${escapeHtml(c)}</span>`).join('')}</div>
        </div>
      </article>
    </div>
  `;
}
function escapeAttr(s: string): string {
  return s.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
