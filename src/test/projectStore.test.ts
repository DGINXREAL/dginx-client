// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const seedWorkspace = (dir: string) => {
  writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ name: 'WS', version: 1 }));
};

const seedProject = (dir: string, slug: string, name: string) => {
  mkdirSync(join(dir, slug));
  writeFileSync(
    join(dir, slug, 'project.json'),
    JSON.stringify({ id: 'p-' + slug, name }),
  );
};

describe('projectStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-crud-'));
    seedWorkspace(dir);
    return () => rmSync(dir, { recursive: true, force: true });
  });

  describe('createProject', () => {
    it('creates a folder + project.json with the given name', async () => {
      const { createProject } = await import('@/main/projectStore');
      const result = await createProject(dir, 'My API');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(join(result.path, 'project.json'))).toBe(true);
      const meta = JSON.parse(readFileSync(join(result.path, 'project.json'), 'utf8'));
      expect(meta.name).toBe('My API');
      expect(typeof meta.id).toBe('string');
    });

    it('rejects empty names', async () => {
      const { createProject } = await import('@/main/projectStore');
      const result = await createProject(dir, '   ');
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('invalid-name');
    });

    it('rejects when slug collides with existing project', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { createProject } = await import('@/main/projectStore');
      const result = await createProject(dir, 'My API');
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('exists');
    });
  });

  describe('renameProject', () => {
    it('updates project.json name and renames the directory', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { renameProject } = await import('@/main/projectStore');
      const result = await renameProject(join(dir, 'my-api'), 'Their API');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(join(dir, 'their-api'))).toBe(true);
      expect(existsSync(join(dir, 'my-api'))).toBe(false);
      const meta = JSON.parse(readFileSync(join(result.path, 'project.json'), 'utf8'));
      expect(meta.name).toBe('Their API');
    });

    it('updates only project.json when slug is unchanged', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { renameProject } = await import('@/main/projectStore');
      const result = await renameProject(join(dir, 'my-api'), 'My API!');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.path).toBe(join(dir, 'my-api'));
      const meta = JSON.parse(readFileSync(join(result.path, 'project.json'), 'utf8'));
      expect(meta.name).toBe('My API!');
    });

    it('rejects when target slug already exists', async () => {
      seedProject(dir, 'my-api', 'My API');
      seedProject(dir, 'their-api', 'Their API');
      const { renameProject } = await import('@/main/projectStore');
      const result = await renameProject(join(dir, 'my-api'), 'Their API');
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('exists');
    });
  });

  describe('deleteProject', () => {
    it('removes the project directory recursively', async () => {
      seedProject(dir, 'my-api', 'My API');
      mkdirSync(join(dir, 'my-api', 'subfolder'));
      writeFileSync(join(dir, 'my-api', 'subfolder', 'r.req.json'), '{}');
      const { deleteProject } = await import('@/main/projectStore');
      const result = await deleteProject(join(dir, 'my-api'));
      expect(result.ok).toBe(true);
      expect(existsSync(join(dir, 'my-api'))).toBe(false);
    });

    it('returns not-found for missing path', async () => {
      const { deleteProject } = await import('@/main/projectStore');
      const result = await deleteProject(join(dir, 'nope'));
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('not-found');
    });
  });

  describe('createFolder', () => {
    it('creates a directory inside the parent', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { createFolder } = await import('@/main/projectStore');
      const result = await createFolder(join(dir, 'my-api'), 'Auth Endpoints');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(result.path)).toBe(true);
      const meta = JSON.parse(readFileSync(join(result.path, '_folder.json'), 'utf8'));
      expect(meta.name).toBe('Auth Endpoints');
    });

    it('omits _folder.json when display name equals slug', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { createFolder } = await import('@/main/projectStore');
      const result = await createFolder(join(dir, 'my-api'), 'auth');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(join(result.path, '_folder.json'))).toBe(false);
    });

    it('rejects when slug collides with sibling', async () => {
      seedProject(dir, 'my-api', 'My API');
      mkdirSync(join(dir, 'my-api', 'auth'));
      const { createFolder } = await import('@/main/projectStore');
      const result = await createFolder(join(dir, 'my-api'), 'auth');
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('exists');
    });
  });

  describe('renameFolder', () => {
    it('renames directory and writes _folder.json when display name differs from slug', async () => {
      seedProject(dir, 'my-api', 'My API');
      mkdirSync(join(dir, 'my-api', 'auth'));
      const { renameFolder } = await import('@/main/projectStore');
      const result = await renameFolder(join(dir, 'my-api', 'auth'), 'Auth Endpoints');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(join(dir, 'my-api', 'auth-endpoints'))).toBe(true);
      const meta = JSON.parse(readFileSync(join(result.path, '_folder.json'), 'utf8'));
      expect(meta.name).toBe('Auth Endpoints');
    });

    it('removes _folder.json when display name equals new slug', async () => {
      seedProject(dir, 'my-api', 'My API');
      mkdirSync(join(dir, 'my-api', 'auth-endpoints'));
      writeFileSync(
        join(dir, 'my-api', 'auth-endpoints', '_folder.json'),
        JSON.stringify({ name: 'Auth Endpoints' }),
      );
      const { renameFolder } = await import('@/main/projectStore');
      const result = await renameFolder(join(dir, 'my-api', 'auth-endpoints'), 'auth');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(existsSync(join(dir, 'my-api', 'auth'))).toBe(true);
      expect(existsSync(join(result.path, '_folder.json'))).toBe(false);
    });
  });

  describe('deleteFolder', () => {
    it('removes folder recursively', async () => {
      seedProject(dir, 'my-api', 'My API');
      mkdirSync(join(dir, 'my-api', 'auth'));
      writeFileSync(join(dir, 'my-api', 'auth', 'a.req.json'), '{}');
      const { deleteFolder } = await import('@/main/projectStore');
      const result = await deleteFolder(join(dir, 'my-api', 'auth'));
      expect(result.ok).toBe(true);
      expect(existsSync(join(dir, 'my-api', 'auth'))).toBe(false);
    });
  });

  describe('createRequest', () => {
    it('writes a .req.json file with name, type, method, id', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { createRequest } = await import('@/main/projectStore');
      const result = await createRequest(join(dir, 'my-api'), {
        name: 'Login User',
        type: 'http',
        method: 'POST',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.path.endsWith('login-user.req.json')).toBe(true);
      const file = JSON.parse(readFileSync(result.path, 'utf8'));
      expect(file).toMatchObject({ name: 'Login User', type: 'http', method: 'POST' });
      expect(typeof file.id).toBe('string');
    });

    it('does not include method for graphql requests', async () => {
      seedProject(dir, 'my-api', 'My API');
      const { createRequest } = await import('@/main/projectStore');
      const result = await createRequest(join(dir, 'my-api'), {
        name: 'Search',
        type: 'graphql',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      const file = JSON.parse(readFileSync(result.path, 'utf8'));
      expect(file.method).toBeUndefined();
      expect(file.type).toBe('graphql');
    });

    it('rejects when filename collides', async () => {
      seedProject(dir, 'my-api', 'My API');
      writeFileSync(
        join(dir, 'my-api', 'login.req.json'),
        JSON.stringify({ name: 'Login', type: 'http', method: 'GET' }),
      );
      const { createRequest } = await import('@/main/projectStore');
      const result = await createRequest(join(dir, 'my-api'), {
        name: 'Login',
        type: 'http',
        method: 'POST',
      });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected error');
      expect(result.kind).toBe('exists');
    });
  });

  describe('renameRequest', () => {
    it('renames the file and updates name field', async () => {
      seedProject(dir, 'my-api', 'My API');
      const filePath = join(dir, 'my-api', 'login.req.json');
      writeFileSync(filePath, JSON.stringify({ name: 'Login', type: 'http', method: 'POST' }));
      const { renameRequest } = await import('@/main/projectStore');
      const result = await renameRequest(filePath, 'Sign In');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.path.endsWith('sign-in.req.json')).toBe(true);
      const file = JSON.parse(readFileSync(result.path, 'utf8'));
      expect(file.name).toBe('Sign In');
    });

    it('updates name only when slug is unchanged', async () => {
      seedProject(dir, 'my-api', 'My API');
      const filePath = join(dir, 'my-api', 'login.req.json');
      writeFileSync(filePath, JSON.stringify({ name: 'Login', type: 'http', method: 'POST' }));
      const { renameRequest } = await import('@/main/projectStore');
      const result = await renameRequest(filePath, 'Login!');
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.path).toBe(filePath);
    });
  });

  describe('deleteRequest', () => {
    it('removes the request file', async () => {
      seedProject(dir, 'my-api', 'My API');
      const filePath = join(dir, 'my-api', 'login.req.json');
      writeFileSync(filePath, JSON.stringify({ name: 'Login', type: 'http', method: 'POST' }));
      const { deleteRequest } = await import('@/main/projectStore');
      const result = await deleteRequest(filePath);
      expect(result.ok).toBe(true);
      expect(existsSync(filePath)).toBe(false);
    });
  });
});
