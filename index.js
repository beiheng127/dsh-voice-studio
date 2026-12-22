/**
 * 大肥鱼歌房 · Host 插件
 * 只做一件事：把 /api/voice-studio/* 代理给本地 Python worker（127.0.0.1:8791），
 * 并在 worker 不在时自动把它拉起来。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const inject = ['webServer'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER_PORT = 8791;
const WORKER_SCRIPT = path.join(HERE, 'python', 'voice_studio_server.py');
function pyCandidates() {
  const list = [];
  if (process.env.VOICE_STUDIO_PYTHON) list.push(process.env.VOICE_STUDIO_PYTHON);
  // 同目录下的 venv（方便别人一键装到自己的机器）
  list.push(path.join(HERE, '.venv', 'Scripts', 'python.exe'));
  list.push(path.join(HERE, 'python', 'venv', 'Scripts', 'python.exe'));
  // 本机 RVC 环境（翻唱要靠它，所以优先用它）
  list.push('C:/Users/ruia3/Desktop/RVC/venv311/Scripts/python.exe');
  list.push('C:/Users/ruia3/AppData/Local/Programs/Python/Python312/python.exe');
  list.push('python');
  return list;
}

// 单飞：同一个时刻只允许一次拉起流程，避免并发请求各自 spawn 一个 worker
let launching = null;

function pickPy() {
  for (const p of pyCandidates()) {
    if (p === 'python' || fs.existsSync(p)) return p;
  }
  return 'python';
}

function pingWorker() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: WORKER_PORT, path: '/health', timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function ensureWorker(ctx) {
  if (await pingWorker()) return true;
  if (launching) return launching;
  launching = (async () => {
    try {
      const py = pickPy();
      ctx.logger?.info?.('[voice-studio] starting worker with ' + py);
      const child = spawn(py, ['-X', 'utf8', WORKER_SCRIPT], {
        cwd: HERE,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.on('error', (e) => ctx.logger?.warn?.('[voice-studio] worker spawn error: ' + String(e)));
      child.unref();
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 500));
        if (await pingWorker()) return true;
      }
    } catch (e) {
      ctx.logger?.warn?.('[voice-studio] worker start failed: ' + String(e));
    }
    return false;
  })();
  try {
    return await launching;
  } finally {
    launching = null;
  }
}

function proxy(req, res, subpath) {
  return new Promise((resolve) => {
    const headers = { ...req.headers };
    delete headers.host;
    headers.host = '127.0.0.1:' + WORKER_PORT;
    const opts = { host: '127.0.0.1', port: WORKER_PORT, method: req.method, path: subpath, headers };
    const preq = http.request(opts, (pres) => {
      res.writeHead(pres.statusCode || 502, pres.headers);
      pres.pipe(res);
      pres.on('end', resolve);
    });
    preq.on('error', (e) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'worker unreachable: ' + String(e) }));
      resolve();
    });
    req.pipe(preq);
  });
}

const ROUTES = ['/health', '/songs', '/search', '/video', '/models', '/voices', '/jobs', '/job', '/file', '/download', '/sing', '/tts', '/lyrics', '/open', '/ne_search', '/ne_lyric', '/ne_download'];

export function apply(ctx) {
  const handler = async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let sub = u.pathname;
    if (sub.startsWith('/api/voice-studio')) {
      sub = sub.slice('/api/voice-studio'.length) || '/';
    }
    const target = sub + (u.search || '');
    // 先等 worker 就位再转发；否则页面第一下请求必定 ECONNREFUSED
    try { await ensureWorker(ctx); } catch {}
    await proxy(req, res, target);
  };
  const disposers = [];
  disposers.push(ctx.webServer.register({ kind: 'exact', path: '/api/voice-studio', handler }));
  for (const r of ROUTES) {
    disposers.push(ctx.webServer.register({ kind: 'exact', path: '/api/voice-studio' + r, handler }));
  }
  ctx.effect(() => () => {
    for (const d of disposers) { try { d(); } catch {} }
  });
}
