import { beforeEach, describe, expect, it, vi } from 'vitest';

const script = () => document.getElementById('ga');
const load = async () => {
  vi.resetModules();
  return import('./analytics');
};

beforeEach(() => {
  localStorage.clear();
  script()?.remove();
  document.cookie = '_ga=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  Object.defineProperty(navigator, 'globalPrivacyControl', { value: undefined, configurable: true });
});

describe('visit counting', () => {
  it('asks first, and requests nothing meanwhile', async () => {
    const a = await load();
    a.count('example.com');
    expect(a.asking.value).toBe(true);
    expect(script()).toBeNull();
  });

  it('loads after a yes and remembers it', async () => {
    const a = await load();
    a.answer('yes', 'example.com');
    expect(script()?.getAttribute('src')).toContain(a.GA_ID);
    const again = await load();
    expect(again.asking.value).toBe(false);
    expect(again.choice.value).toBe('yes');
  });

  it('never counts a local copy', async () => {
    const a = await load();
    a.answer('yes');
    expect(script()).toBeNull();
  });

  it('stops and removes its cookies after a no', async () => {
    const a = await load();
    a.answer('yes', 'example.com');
    document.cookie = '_ga=GA1.1.1; path=/';
    a.answer('no');
    expect(document.cookie).not.toContain('_ga');
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${a.GA_ID}`]).toBe(true);
  });

  it('takes Global Privacy Control as a no', async () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    const a = await load();
    expect(a.asking.value).toBe(false);
    a.count('example.com');
    expect(script()).toBeNull();
  });
});
