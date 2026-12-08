/* Code Agent sandbox server: a small HTTP API that runs shell commands in a per-session workspace.
   Requires SANDBOX_TOKEN (16+ chars). Run it inside a container (see Dockerfile) — that is the real isolation. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = +process.env.PORT || 8787;
const TOKEN = process.env.SANDBOX_TOKEN || '';
const ROOT = path.resolve(process.env.WS_ROOT || './workspaces');
const MAX_BODY = 60 * 1024 * 1024, MAX_OUT = 200 * 1024, MAX_READ = 15 * 1024 * 1024;
const SID = /^[A-Za-z0-9_-]{8,64}$/;

if (TOKEN.length < 16) { console.error('Set SANDBOX_TOKEN to a random string of 16+ characters.'); process.exit(1); }
fs.mkdirSync(ROOT, { recursive: true });

function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Session',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((ok, bad) => {
    let n = 0; const c = [];
    req.on('data', d => { n += d.length; if (n > MAX_BODY) { req.destroy(); bad(new Error('request body too large')); } else c.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch (e) { bad(new Error('body is not valid JSON')); } });
    req.on('error', bad);
  });
}
function authorized(req) {
  const h = req.headers.authorization || '', want = Buffer.from('Bearer ' + TOKEN);
  const got = Buffer.from(h);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
// one folder per session; paths from the client must stay inside it
function workspace(req) {
  const sid = req.headers['x-session'] || '';
  if (!SID.test(sid)) throw new Error('missing or invalid X-Session header');
  const dir = path.join(ROOT, sid);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function inside(dir, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel)) throw new Error('invalid path: ' + rel);
  const p = path.resolve(dir, rel);
  if (p === dir || !p.startsWith(dir + path.sep)) throw new Error('path escapes the workspace: ' + rel);
  return p;
}
function cap(s) { return s.length > MAX_OUT ? s.slice(0, MAX_OUT) + '\n... (output truncated)' : s; }

function exec(dir, cmd, timeoutSec) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn('bash', ['-c', cmd], {
      cwd: dir, detached: true,   // own process group, so a timeout kills the whole tree
      // the sandbox token is NOT passed on to commands
      env: { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', TERM: 'dumb', CI: '1', NODE_PATH: process.env.NODE_PATH || '' }
    });
    let out = '', err = '', timedOut = false;
    child.stdout.on('data', d => { if (out.length <= MAX_OUT) out += d; });
    child.stderr.on('data', d => { if (err.length <= MAX_OUT) err += d; });
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch (e) {} }, timeoutSec * 1000);
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code: code, timedOut, ms: Date.now() - t0, stdout: cap(out), stderr: cap(err) });
    });
    child.on('error', e => { clearTimeout(timer); resolve({ code: -1, timedOut: false, ms: 0, stdout: '', stderr: e.message }); });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Session', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }); return res.end(); }
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true });
  if (!authorized(req)) return send(res, 401, { error: 'bad or missing token' });
  try {
    const dir = workspace(req);
    const b = req.method === 'POST' ? await readBody(req) : {};
    if (req.url === '/sync') {
      // { files: { "rel/path": "<base64>" }, delete: ["rel/path"] }  — written/removed; other files are kept
      let n = 0;
      for (const [rel, b64] of Object.entries(b.files || {})) {
        const p = inside(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, Buffer.from(String(b64), 'base64')); n++;
      }
      let d = 0;
      for (const rel of (b.delete || [])) {
        const p = inside(dir, rel);
        if (fs.existsSync(p) && fs.statSync(p).isFile()) { fs.unlinkSync(p); d++; }
      }
      return send(res, 200, { written: n, deleted: d });
    }
    if (req.url === '/exec') {
      if (typeof b.cmd !== 'string' || !b.cmd.trim()) return send(res, 400, { error: 'cmd is required' });
      const t = Math.min(Math.max(+b.timeout || 60, 1), 300);
      return send(res, 200, await exec(dir, b.cmd, t));
    }
    if (req.url === '/read') {
      const p = inside(dir, b.path);
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return send(res, 404, { error: 'no such file: ' + b.path });
      const size = fs.statSync(p).size;
      if (size > MAX_READ) return send(res, 413, { error: 'file is larger than 15 MB' });
      return send(res, 200, { b64: fs.readFileSync(p).toString('base64'), size });
    }
    return send(res, 404, { error: 'unknown endpoint' });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
});
server.listen(PORT, () => console.log('sandbox listening on port ' + PORT + ', workspaces in ' + ROOT));
