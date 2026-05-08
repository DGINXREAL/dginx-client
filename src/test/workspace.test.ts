// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FIXTURE = resolve(__dirname, 'fixtures/sample-workspace');

describe('scanWorkspace', () => {
  it('returns the workspace name from workspace.json', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    expect(ws.name).toBe('Sample Workspace');
    expect(ws.path).toBe(FIXTURE);
  });

  it('finds top-level projects and reads project.json', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    expect(ws.projects.map((p) => p.name).sort()).toEqual(['Another', 'My API']);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.description).toBe('demo project');
  });

  it('reads environments from environments/ directory', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.environments.map((e) => e.name).sort()).toEqual(['dev', 'prod']);
  });

  it('reads root-level requests with name, type, method', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.requests).toHaveLength(1);
    expect(myApi.requests[0]).toMatchObject({ name: 'Login', type: 'http', method: 'POST' });
  });

  it('reads nested folder with requests', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.folders).toHaveLength(1);
    const auth = myApi.folders[0];
    expect(auth.name).toBe('auth');
    expect(auth.requests.map((r) => r.name).sort()).toEqual(['Refresh', 'Signup']);
    const refresh = auth.requests.find((r) => r.name === 'Refresh')!;
    expect(refresh.type).toBe('graphql');
    expect(refresh.method).toBeUndefined();
  });

  it('falls back to directory name when project.json is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ name: 'X', version: 1 }));
      mkdirSync(join(dir, 'no-meta-project'));
      const { scanWorkspace } = await import('@/main/workspace');
      const ws = await scanWorkspace(dir);
      expect(ws.projects).toHaveLength(1);
      expect(ws.projects[0].name).toBe('no-meta-project');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips environments/ directory at project root (not treated as a folder)', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.folders.find((f) => f.name === 'environments')).toBeUndefined();
  });

  it('throws a clear error when workspace.json is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      const { scanWorkspace } = await import('@/main/workspace');
      await expect(scanWorkspace(dir)).rejects.toThrow(/workspace\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips corrupt request files instead of throwing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ name: 'X', version: 1 }));
      mkdirSync(join(dir, 'p'));
      writeFileSync(join(dir, 'p', 'good.req.json'), JSON.stringify({ name: 'Good', type: 'http', method: 'GET' }));
      writeFileSync(join(dir, 'p', 'bad.req.json'), 'not json');
      const { scanWorkspace } = await import('@/main/workspace');
      const ws = await scanWorkspace(dir);
      expect(ws.projects[0].requests.map((r) => r.name)).toEqual(['Good']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('isEmptyWorkspaceCandidate', () => {
  it('returns true for an empty directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-empty-'));
    try {
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns true when only ignorable files are present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ignore-'));
    try {
      writeFileSync(join(dir, '.DS_Store'), '');
      mkdirSync(join(dir, '.git'));
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns false when real content is present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-full-'));
    try {
      writeFileSync(join(dir, 'something.txt'), 'data');
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns true when workspace.json is the only real file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-only-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), '{}');
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
