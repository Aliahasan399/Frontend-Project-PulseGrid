import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { idbDelete, idbGet, idbKeys, idbSet } from '../../src/services/storage/db';
import {
  createInitialWorkspace,
  loadWorkspace,
  saveWorkspace,
} from '../../src/services/storage/workspaceStore';

describe('IndexedDB key-value storage', () => {
  it('writes, reads, lists and deletes scoped keys', async () => {
    await idbSet('test.alpha', { count: 3, nested: ['a', 'b'] });
    await idbSet('test.beta', 42);
    await idbSet('other.gamma', 'keep');
    expect(await idbGet<{ count: number }>('test.alpha')).toEqual({ count: 3, nested: ['a', 'b'] });
    expect(await idbGet<number>('test.beta')).toBe(42);
    const keys = await idbKeys('test.');
    expect(keys.sort()).toEqual(['test.alpha', 'test.beta']);
    await idbDelete('test.alpha');
    expect(await idbGet('test.alpha')).toBeUndefined();
    expect(await idbGet('other.gamma')).toBe('keep');
  });

  it('round-trips a seeded workspace document', async () => {
    expect(await loadWorkspace()).toBeNull();
    const initial = createInitialWorkspace(1_800_000_000_000);
    expect(initial.rules).toHaveLength(6);
    expect(initial.incidents).toHaveLength(2);
    expect(initial.alerts).toHaveLength(0);
    expect(initial.notifications).toHaveLength(1);
    expect(await saveWorkspace(initial)).toBe(true);
    const loaded = await loadWorkspace();
    expect(loaded).toEqual(initial);
  });

  it('ignores corrupt workspace documents instead of crashing', async () => {
    await idbSet('pulsegrid.workspace.v1', { version: 9, rules: 'bad' });
    expect(await loadWorkspace()).toBeNull();
    await idbSet('pulsegrid.workspace.v1', null);
    expect(await loadWorkspace()).toBeNull();
  });
});
