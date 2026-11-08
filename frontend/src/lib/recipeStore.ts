import { supabase } from './supabaseClient';
import type { RecipeIngredient } from './recipeTypes';

export interface RecipeRecord {
  id: string;
  name: string;
  source_link: string | null;
  photo_path: string | null;
  ingredients: RecipeIngredient[];
  method: string;
  time_to_cook_minutes: number | null;
  servings: number | null;
  rating: number | null;
  cost_per_portion: number | null;
  cook_notes: string;
  calories_per_serving: number | null;
  protein_per_serving: number | null;
  total_fat: number | null;
  saturated_fat: number | null;
  cholesterol: number | null;
  sodium: number | null;
  total_carbohydrate: number | null;
  dietary_fiber: number | null;
  sugars: number | null;
  serving_size: string | null;
  dietary_labels: string[];
  key_ingredient_labels: string[];
  filter_categories: string[];
  is_favorite: boolean;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreateRecipeInput {
  name: string;
  source_link?: string | null;
  photo_path?: string | null;
  ingredients: RecipeIngredient[];
  method: string;
  time_to_cook_minutes?: number | null;
  servings?: number | null;
  filter_categories: string[];
  calories_per_serving?: number | null;
  protein_per_serving?: number | null;
  cost_per_portion?: number | null;
}

/**
 * Creates a new Recipe_Record in the database (Requirement 3.2, 4.4).
 */
export async function createRecipe(input: CreateRecipeInput): Promise<{ ok: boolean; recipe?: RecipeRecord; error?: string }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { ok: false, error: 'Not authenticated.' };
  }

  const row = {
    owner_id: userData.user.id,
    name: input.name.trim(),
    source_link: input.source_link || null,
    photo_path: input.photo_path || null,
    ingredients: input.ingredients,
    method: input.method,
    time_to_cook_minutes: input.time_to_cook_minutes ?? null,
    servings: input.servings ?? null,
    filter_categories: input.filter_categories,
    calories_per_serving: input.calories_per_serving ?? null,
    protein_per_serving: input.protein_per_serving ?? null,
    cost_per_portion: input.cost_per_portion ?? null,
    cook_notes: '',
    dietary_labels: [],
    key_ingredient_labels: [],
    // New recipes appear at the top of the manual order.
    sort_order: 0,
  };

  const { data, error } = await supabase.from('recipes').insert(row).select().single();
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, recipe: data as RecipeRecord };
}

/**
 * Fetches all unique filter_categories tags across all recipes for this user.
 * Used to provide globally-available custom tags in the recipe form.
 */
export async function getAllTags(): Promise<string[]> {
  const { data, error } = await supabase
    .from('recipes')
    .select('filter_categories');
  if (error || !data) return [];
  const all = new Set<string>();
  for (const row of data) {
    for (const tag of (row as { filter_categories: string[] }).filter_categories) {
      all.add(tag);
    }
  }
  return Array.from(all);
}

/**
 * Fetches all recipes for the current Owner (Requirement 12.1).
 * Ordered by the Owner's manual sort_order (drag-and-drop), falling back to
 * newest-first for any records without an explicit order.
 */
export async function listRecipes(): Promise<RecipeRecord[]> {
  const cached = readRecipeCache();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return cached;

  try {
    const query = supabase
      .from('recipes')
      .select('*')
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .then((r) => r);
    // On a weak connection, don't leave the UI hanging if we have a local copy.
    const result = await (cached.length > 0
      ? Promise.race([
          query,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
        ])
      : query);
    if (result === null || result.error) return cached;
    const recipes = (result.data ?? []) as RecipeRecord[];
    writeRecipeCache(recipes);
    return recipes;
  } catch {
    return cached;
  }
}

const RECIPE_CACHE_KEY = 'recipe-site:recipes-cache';

function readRecipeCache(): RecipeRecord[] {
  try {
    const raw = localStorage.getItem(RECIPE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as RecipeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeRecipeCache(recipes: RecipeRecord[]): void {
  try {
    localStorage.setItem(RECIPE_CACHE_KEY, JSON.stringify(recipes));
  } catch {
    // storage full: skip caching
  }
}

function patchRecipeCache(id: string, fields: Partial<RecipeRecord>): void {
  const cache = readRecipeCache();
  const rec = cache.find((r) => r.id === id);
  if (rec) {
    Object.assign(rec, fields);
    writeRecipeCache(cache);
  }
}

/**
 * Toggles the favourite flag on a recipe and returns the new value.
 */
export async function setFavorite(id: string, isFavorite: boolean): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('recipes').update({ is_favorite: isFavorite }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  patchRecipeCache(id, { is_favorite: isFavorite });
  return { ok: true };
}

/**
 * Persists a new manual ordering. `orderedIds` is the full list of recipe ids
 * in the desired display order; each is assigned an incrementing sort_order.
 */
export async function persistRecipeOrder(orderedIds: string[]): Promise<void> {
  orderedIds.forEach((id, index) => patchRecipeCache(id, { sort_order: index + 1 }));
  await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from('recipes').update({ sort_order: index + 1 }).eq('id', id)
    )
  );
}

/**
 * Fetches a single recipe by ID (Requirement 5.1).
 */
export async function getRecipe(id: string): Promise<RecipeRecord | null> {
  const cachedRecipe = readRecipeCache().find((r) => r.id === id) ?? null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return cachedRecipe;
  try {
    const { data, error } = await supabase.from('recipes').select('*').eq('id', id).single();
    if (error) return cachedRecipe;
    return data as RecipeRecord;
  } catch {
    return cachedRecipe;
  }
}

/**
 * Updates fields on a recipe (Requirement 5.2).
 */
export async function updateRecipe(id: string, fields: Partial<Omit<RecipeRecord, 'id' | 'created_at' | 'updated_at'>>): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('recipes').update(fields).eq('id', id);
  if (error) return { ok: false, error: error.message };
  patchRecipeCache(id, fields as Partial<RecipeRecord>);
  return { ok: true };
}

/**
 * Deletes a recipe (Requirement 5.6).
 */
export async function deleteRecipe(id: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
