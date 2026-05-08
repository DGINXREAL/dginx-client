// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

describe('SettingsStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-settings-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('returns empty settings when file does not exist', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    expect(await store.read()).toEqual({});
  });

  it('writes and reads settings round-trip', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/some/path' });
    expect(await store.read()).toEqual({ workspacePath: '/some/path' });
  });

  it('returns empty settings when file is corrupt', async () => {
    const { SettingsStore } = await import('@/main/settings');
    await writeFile(join(dir, 'settings.json'), 'not json');
    const store = new SettingsStore(dir);
    expect(await store.read()).toEqual({});
  });

  it('updates merges into existing settings', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/a' });
    await store.update({ workspacePath: '/b' });
    expect(await store.read()).toEqual({ workspacePath: '/b' });
  });

  it('written file is valid JSON on disk', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/x' });
    const raw = await readFile(join(dir, 'settings.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ workspacePath: '/x' });
  });
});
