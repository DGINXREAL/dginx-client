// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('environmentStore', () => {
  let project: string;

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'dginx-env-'));
    return () => rmSync(project, { recursive: true, force: true });
  });

  describe('readEnvironment', () => {
    it('reads name and variables', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(
        join(project, 'environments', 'dev.env.json'),
        JSON.stringify({ name: 'dev', variables: { a: '1', b: '2' } }),
      );
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'dev.env.json'));
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.environment).toEqual({ name: 'dev', variables: { a: '1', b: '2' } });
    });

    it('returns not-found for missing file', async () => {
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'nope.env.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });

    it('returns fs error for corrupt JSON', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'x.env.json'), 'not json');
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'x.env.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('fs');
    });

    it('coerces missing variables to empty object', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'x.env.json'), JSON.stringify({ name: 'x' }));
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'x.env.json'));
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.environment.variables).toEqual({});
    });
  });

  describe('updateEnvironment', () => {
    it('writes the env to disk', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), JSON.stringify({ name: 'dev', variables: {} }));
      const { updateEnvironment } = await import('@/main/environmentStore');
      const r = await updateEnvironment(
        join(project, 'environments', 'dev.env.json'),
        { name: 'dev', variables: { x: '1' } },
      );
      expect(r.ok).toBe(true);
      const file = JSON.parse(readFileSync(join(project, 'environments', 'dev.env.json'), 'utf8'));
      expect(file).toEqual({ name: 'dev', variables: { x: '1' } });
    });
  });

  describe('createEnvironment', () => {
    it('creates the environments directory and the env file', async () => {
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, 'dev');
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(true);
      const file = JSON.parse(readFileSync(r.path, 'utf8'));
      expect(file.name).toBe('dev');
      expect(file.variables).toEqual({});
    });

    it('rejects empty names', async () => {
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, '   ');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('invalid-name');
    });

    it('rejects collision', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, 'dev');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('exists');
    });
  });

  describe('renameEnvironment', () => {
    it('renames the file and updates the name field', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), JSON.stringify({ name: 'dev', variables: {} }));
      const { renameEnvironment } = await import('@/main/environmentStore');
      const r = await renameEnvironment(join(project, 'environments', 'dev.env.json'), 'staging');
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(existsSync(join(project, 'environments', 'staging.env.json'))).toBe(true);
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(false);
      const file = JSON.parse(readFileSync(r.path, 'utf8'));
      expect(file.name).toBe('staging');
    });

    it('rejects when target slug already exists', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      writeFileSync(join(project, 'environments', 'staging.env.json'), '{}');
      const { renameEnvironment } = await import('@/main/environmentStore');
      const r = await renameEnvironment(join(project, 'environments', 'dev.env.json'), 'staging');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('exists');
    });
  });

  describe('deleteEnvironment', () => {
    it('removes the file', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      const { deleteEnvironment } = await import('@/main/environmentStore');
      const r = await deleteEnvironment(join(project, 'environments', 'dev.env.json'));
      expect(r.ok).toBe(true);
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(false);
    });
  });

  describe('loadEnvVars', () => {
    it('returns vars when env exists', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(
        join(project, 'environments', 'dev.env.json'),
        JSON.stringify({ name: 'dev', variables: { a: '1' } }),
      );
      const { loadEnvVars } = await import('@/main/environmentStore');
      const vars = await loadEnvVars(project, 'dev');
      expect(vars).toEqual({ a: '1' });
    });

    it('returns empty object when env does not exist', async () => {
      const { loadEnvVars } = await import('@/main/environmentStore');
      const vars = await loadEnvVars(project, 'missing');
      expect(vars).toEqual({});
    });
  });
});
