import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SERVER_VERSION = 4;
const DATA_FILE = '/tmp/anime_pixel_legends_accounts.json';

interface StoredAccountEntry {
  accountId: string;
  serverVersion: number;
  updatedAt: number;
  saveState: Record<string, unknown>;
}

const accountStore = new Map<string, StoredAccountEntry>();

function loadDiskAccounts() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredAccountEntry>;
    Object.entries(parsed).forEach(([k, v]) => {
      if (v && typeof v === 'object' && v.saveState) {
        accountStore.set(k, v);
      }
    });
  } catch {
    // Ignore corrupt cache file on boot
  }
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleFlushAccounts() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      const obj: Record<string, StoredAccountEntry> = {};
      let count = 0;
      for (const [k, v] of accountStore.entries()) {
        if (count >= 500) break;
        obj[k] = v;
        count += 1;
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(obj), 'utf8');
    } catch {
      // Non-fatal in ephemeral containers
    }
  }, 800);
}

function isValidAccountId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,80}$/.test(id);
}

async function startServer() {
  loadDiskAccounts();

  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      serverVersion: SERVER_VERSION,
      accountsCached: accountStore.size,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/server-version', (_req, res) => {
    res.json({
      serverVersion: SERVER_VERSION,
      minSupportedVersion: 1,
      updatedAt: Date.now(),
    });
  });

  app.get('/api/guest-save/:accountId', (req, res) => {
    const accountId = req.params.accountId;
    if (!isValidAccountId(accountId)) {
      res.status(400).json({ error: 'ID de conta inválido.' });
      return;
    }
    const entry = accountStore.get(accountId);
    if (!entry) {
      res.status(404).json({ error: 'Conta ainda não salva neste servidor.' });
      return;
    }
    res.json(entry);
  });

  app.put('/api/guest-save/:accountId', (req, res) => {
    const accountId = req.params.accountId;
    if (!isValidAccountId(accountId)) {
      res.status(400).json({ error: 'ID de conta inválido.' });
      return;
    }
    const body = req.body as { saveState?: Record<string, unknown>; updatedAt?: number } | null;
    if (!body || !body.saveState || typeof body.saveState !== 'object') {
      res.status(400).json({ error: 'Dados de salvamento inválidos.' });
      return;
    }

    if (accountStore.size >= 500 && !accountStore.has(accountId)) {
      const oldestKey = accountStore.keys().next().value;
      if (oldestKey) accountStore.delete(oldestKey);
    }

    const entry: StoredAccountEntry = {
      accountId,
      serverVersion: SERVER_VERSION,
      updatedAt: typeof body.updatedAt === 'number' ? body.updatedAt : Date.now(),
      saveState: body.saveState,
    };
    accountStore.set(accountId, entry);
    scheduleFlushAccounts();

    res.json({
      ok: true,
      serverVersion: SERVER_VERSION,
      updatedAt: entry.updatedAt,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Anime Pixel Legends server running on http://0.0.0.0:${PORT} (v${SERVER_VERSION})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
