import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Settings {
  workspacePath?: string;
}

const SETTINGS_FILE = 'settings.json';

export class SettingsStore {
  constructor(private readonly baseDir: string) {}

  async read(): Promise<Settings> {
    try {
      const raw = await readFile(join(this.baseDir, SETTINGS_FILE), 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Settings;
      }
      return {};
    } catch {
      return {};
    }
  }

  async write(settings: Settings): Promise<void> {
    await mkdir(this.baseDir, { recursive: true });
    await writeFile(
      join(this.baseDir, SETTINGS_FILE),
      JSON.stringify(settings, null, 2),
      'utf8',
    );
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.read();
    const next = { ...current, ...patch };
    await this.write(next);
    return next;
  }
}
