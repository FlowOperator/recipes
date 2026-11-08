import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

const getSession = vi.fn();
const fromMock = vi.fn();

vi.mock('./supabaseClient', () => ({
  supabase: {
    auth: { getSession: (...a: unknown[]) => getSession(...a), signOut: vi.fn() },
    from: (...a: unknown[]) => fromMock(...a),
  },
}));

import { getActiveSession } from './auth';
import { listRecipes, getRecipe } from './recipeStore';

const storedSession = {
  access_token: 'a',
  refresh_token: 'r',
  user: { id: 'u1' },
};

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

beforeEach(() => {
  localStorage.clear();
  getSession.mockReset();
  fromMock.mockReset();
  setOnline(true);
});

afterEach(() => setOnline(true));

describe('offline sign-in fallback', () => {
  it('uses the stored session when offline without calling the network', async () => {
    localStorage.setItem('sb-proj-auth-token', JSON.stringify(storedSession));
    setOnline(false);
    const s = await getActiveSession();
    expect(s?.user.id).toBe('u1');
    expect(getSession).not.toHaveBeenCalled();
  });

  it('falls back to the stored session on a network error', async () => {
    localStorage.setItem('sb-proj-auth-token', JSON.stringify(storedSession));
    getSession.mockResolvedValue({
      data: { session: null },
      error: { name: 'AuthRetryableFetchError', status: 0 },
    });
    const s = await getActiveSession();
    expect(s?.user.id).toBe('u1');
  });

  it('does not fall back when the server says there is no session', async () => {
    localStorage.setItem('sb-proj-auth-token', JSON.stringify(storedSession));
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await getActiveSession()).toBeNull();
  });

  it('returns null when offline with nothing stored', async () => {
    setOnline(false);
    expect(await getActiveSession()).toBeNull();
  });

  it('signs out when the stored session has been idle for 30+ days', async () => {
    localStorage.setItem('sb-proj-auth-token', JSON.stringify(storedSession));
    localStorage.setItem('recipe-site:lastActivityAt', String(Date.now() - 31 * 24 * 3600 * 1000));
    setOnline(false);
    expect(await getActiveSession()).toBeNull();
  });
});

describe('recipe cache', () => {
  const recipe = { id: 'r1', name: 'Soup', ingredients: [] };

  function mockQuery(result: { data: unknown; error: unknown }) {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.order = () => chain;
    chain.eq = () => chain;
    chain.single = () => Promise.resolve(result);
    chain.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
    fromMock.mockReturnValue(chain);
  }

  it('caches the list when online and serves it when offline', async () => {
    mockQuery({ data: [recipe], error: null });
    expect(await listRecipes()).toHaveLength(1);

    setOnline(false);
    fromMock.mockClear();
    const offline = await listRecipes();
    expect(offline.map(r => r.id)).toEqual(['r1']);
    expect(fromMock).not.toHaveBeenCalled();
    expect((await getRecipe('r1'))?.name).toBe('Soup');
  });

  it('falls back to the cache when the request errors', async () => {
    mockQuery({ data: [recipe], error: null });
    await listRecipes();
    mockQuery({ data: null, error: { message: 'Failed to fetch' } });
    expect((await listRecipes()).map(r => r.id)).toEqual(['r1']);
    expect((await getRecipe('r1'))?.id).toBe('r1');
  });
});
