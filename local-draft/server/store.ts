import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export interface Store {
  read<T>(key: string): Promise<T | null>;
  write(key: string, value: unknown): Promise<void>;
}
// Atomic replacement + fsync. A failed local save is always visible to the caller.
export class DiskStore implements Store {
  constructor(readonly directory: string) {}
  private filename(key: string) {
    if (!/^(drafts|snapshots|revisions)\/[a-zA-Z0-9_-]+\.json$/.test(key))
      throw new Error('Invalid local path');
    return path.join(this.directory, key);
  }
  async read<T>(key: string): Promise<T | null> {
    try {
      return JSON.parse(await fs.readFile(this.filename(key), 'utf8')) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new Error('Không đọc được nháp local. Giữ nguyên file để kiểm tra; không tạo đè.');
    }
  }
  async write(key: string, value: unknown) {
    const filename = this.filename(key),
      directory = path.dirname(filename);
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = `${filename}.${randomUUID()}.tmp`;
    const file = await fs.open(temp, 'wx', 0o600);
    try {
      await file.writeFile(JSON.stringify(value, null, 2));
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await fs.rename(temp, filename);
    } catch (error) {
      await fs.unlink(temp).catch(() => {});
      throw error;
    }
    const dir = await fs.open(directory, 'r');
    try {
      await dir.sync();
    } finally {
      await dir.close();
    }
  }
}
