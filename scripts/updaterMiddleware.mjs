import { applyUpdate, checkForUpdates } from './updaterCore.mjs';

const ALLOWED_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const MAX_BODY_BYTES = 2 * 1024 * 1024;

function isLocalRequest(req) {
  const addr = req.socket?.remoteAddress;
  return !addr || ALLOWED_ADDRS.has(addr);
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(new Error('Payload troppo grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON non valido'));
      }
    });
    req.on('error', reject);
  });
}

function attachUpdaterRoutes(middlewares, { isPreview }) {
  middlewares.use(async (req, res, next) => {
    const reqUrl = (req.url || '').split('?')[0];
    if (reqUrl !== '/api/updater/check' && reqUrl !== '/api/updater/apply') {
      next();
      return;
    }

    if (!isLocalRequest(req)) {
      sendJson(res, 403, { error: 'Accesso consentito solo da localhost.' });
      return;
    }

    if (reqUrl === '/api/updater/check' && req.method === 'GET') {
      try {
        const result = checkForUpdates(process.cwd());
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Errore verifica aggiornamenti',
        });
      }
      return;
    }

    if (reqUrl === '/api/updater/apply' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const backupJson = typeof body.backupJson === 'string' ? body.backupJson : undefined;
        const result = applyUpdate(process.cwd(), {
          userBackupJson: backupJson,
          rebuildDist: isPreview,
        });
        sendJson(res, result.ok ? 200 : 409, result);
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Errore durante aggiornamento',
        });
      }
      return;
    }

    sendJson(res, 405, { error: 'Metodo HTTP non supportato.' });
  });
}

export function metodivizUpdaterPlugin() {
  return {
    name: 'metodiviz-updater-middleware',
    configureServer(server) {
      attachUpdaterRoutes(server.middlewares, { isPreview: false });
    },
    configurePreviewServer(server) {
      attachUpdaterRoutes(server.middlewares, { isPreview: true });
    },
  };
}
