import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { DiskStore } from './local-draft/server/store';
import { DraftService } from './local-draft/server/service';
import { createRemote } from './local-draft/server/remote';
import { localDraftPlugin } from './local-draft/server/plugin';

export default defineConfig(({ command, isPreview }) => {
  if (command !== 'serve' || isPreview)
    throw new Error('Công cụ nháp chỉ chạy local; không hỗ trợ build/preview/deploy.');
  const env = { ...loadEnv('local-draft', process.cwd(), ''), ...process.env } as Record<
    string,
    string
  >;
  const service = new DraftService(
    new DiskStore(path.resolve(__dirname, '.local-drafts.local')),
    createRemote(env),
  );
  return {
    server: {
      host: '127.0.0.1',
      port: 4317,
      strictPort: true,
      cors: false,
      fs: { deny: ['.env', '.env.*', '**/.git/**', '**/.local-drafts.local/**'] },
      watch: { ignored: ['**/.local-drafts.local/**', '**/data/**'] },
    },
    plugins: [react(), localDraftPlugin(service, 4317)],
    resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  };
});
