import { timingSafeEqual, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import type { DepartmentRole } from '../../types';
import { DraftError, type DraftService } from './service';

const PREFIX = '/api/local-draft/';
export function checkRequest(req: IncomingMessage, port: number) {
  const address = req.socket.remoteAddress;
  const host = req.headers.host;
  if (
    !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '') ||
    ![`127.0.0.1:${port}`, `localhost:${port}`].includes(host ?? '')
  )
    throw new DraftError('Công cụ chỉ hoạt động trên máy local.', 403);
  const origin = req.headers.origin;
  if (
    (origin && origin !== `http://${host}`) ||
    (req.headers['sec-fetch-site'] &&
      !['same-origin', 'none'].includes(String(req.headers['sec-fetch-site']))) ||
    req.headers['x-local-draft'] !== '1'
  )
    throw new DraftError('Yêu cầu không đến từ màn hình local.', 403);
}
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json'))
    throw new DraftError('Cần dữ liệu JSON.', 415);
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString();
    if (Buffer.byteLength(body) > 64_000) throw new DraftError('Yêu cầu quá lớn.', 413);
  }
  try {
    const value = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new DraftError('JSON không hợp lệ.');
  }
}
export function localDraftPlugin(service: DraftService, port: number): Plugin {
  const token = randomUUID();
  return {
    name: 'local-draft-only',
    apply: 'serve',
    configResolved(config) {
      if (config.server.host !== '127.0.0.1' || config.server.port !== port || config.server.https)
        throw new Error('Không được đổi host/cổng hoặc mở công cụ local ra mạng.');
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // The normal application entry is never served by this local tool.
        if (req.url === '/' || req.url === '/index.html') req.url = '/local-draft.html';
        if (!req.url?.startsWith(PREFIX)) return next();
        const send = (status: number, value: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(JSON.stringify(value));
        };
        try {
          checkRequest(req, port);
          const route = req.url.slice(PREFIX.length);
          if (req.method === 'GET' && route === 'session')
            return send(200, { token, project: service.remote.project });
          if (req.method !== 'POST') throw new DraftError('Không hỗ trợ thao tác này.', 405);
          const actual = Buffer.from(String(req.headers['x-local-draft-token'] ?? ''));
          const expected = Buffer.from(token);
          if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
            throw new DraftError('Phiên local đã đổi. Tải lại trang.', 403);
          const body = await readBody(req);
          if (typeof body.month !== 'string') throw new DraftError('Thiếu tháng.');
          const month = body.month;
          const revision = body.revision;
          if (
            !['open', 'recover'].includes(route) &&
            (!Number.isSafeInteger(revision) || Number(revision) < 1)
          )
            throw new DraftError('Thiếu phiên bản nháp.');
          const result = await service.run(async () => {
            switch (route) {
              case 'open':
                return service.open(month);
              case 'edit':
                if (
                  typeof body.date !== 'string' ||
                  typeof body.role !== 'string' ||
                  !Array.isArray(body.names)
                )
                  throw new DraftError('Thiếu nội dung phân công.');
                return service.edit(
                  month,
                  Number(revision),
                  body.date,
                  body.role as DepartmentRole,
                  body.names as string[],
                );
              case 'review':
                return service.review(month, Number(revision));
              case 'keep-online':
                return service.keepOnline(
                  month,
                  Number(revision),
                  String(body.reviewId),
                  String(body.id),
                );
              case 'recover':
                return service.recover(month);
              case 'sync':
                if (
                  body.confirm !== 'sync-selected-month' ||
                  !Array.isArray(body.selectedIds) ||
                  body.selectedIds.some((id) => typeof id !== 'string')
                )
                  throw new DraftError('Chưa xác nhận đồng bộ các ô đã chọn.');
                return service.sync(
                  month,
                  Number(revision),
                  String(body.reviewId),
                  body.selectedIds as string[],
                  String(body.email ?? ''),
                );
              default:
                throw new DraftError('Không tìm thấy thao tác.', 404);
            }
          });
          send(200, result);
        } catch (error) {
          send(error instanceof DraftError ? error.status : 400, {
            error:
              error instanceof DraftError
                ? error.message
                : 'Không hoàn tất thao tác local. Nháp đã lưu được giữ nguyên; kiểm tra dữ liệu và tải lại.',
          });
        }
      });
    },
  };
}
