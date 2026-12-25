/* 文献圆桌本地服务：静态托管 public/，并把 /api/chat 转发到百炼的千问接口。
   零依赖，只用 Node 自带模块。 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 5173;
const ROOT = path.join(__dirname, 'public');
const API_KEY = process.env.DEEPSEEK_API_KEY || '';
const UPSTREAM = (process.env.DEEPSEEK_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, '');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function serveStatic(req, res) {
  let rel;
  try {
    rel = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch (e) {
    sendJson(res, 400, { error: { message: '路径无法解析' } });
    return;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { sendJson(res, 403, { error: { message: 'forbidden' } }); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { sendJson(res, 404, { error: { message: 'not found' } }); return; }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const base = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
    /* 音频要支持 Range（206），否则 Safari / 手机浏览器拖不动进度，循环播放也可能不生效 */
    const range = req.headers.range;
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (m && (m[1] !== '' || m[2] !== '')) {
      let start, end;
      if (m[1] === '') { start = Math.max(0, buf.length - Number(m[2])); end = buf.length - 1; }
      else { start = Number(m[1]); end = m[2] === '' ? buf.length - 1 : Math.min(Number(m[2]), buf.length - 1); }
      if (start > end || start >= buf.length) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + buf.length });
        res.end();
        return;
      }
      const part = buf.subarray(start, end + 1);
      res.writeHead(206, Object.assign({}, base, {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + buf.length,
        'Content-Length': part.length
      }));
      res.end(req.method === 'HEAD' ? undefined : part);
      return;
    }
    res.writeHead(200, Object.assign({}, base, { 'Content-Length': buf.length }));
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

function proxyChat(req, res) {
  let body = '';
  req.on('data', function (chunk) {
    body += chunk;
    if (body.length > 4 * 1024 * 1024) req.destroy();
  });
  req.on('end', async function () {
    const key = req.headers['x-deepseek-key'] || API_KEY;
    if (!key) { sendJson(res, 401, { error: { message: '没有可用的千问 Key' } }); return; }
    let payload;
    try {
      payload = JSON.parse(body || '{}');
    } catch (e) {
      sendJson(res, 400, { error: { message: '请求体不是 JSON' } });
      return;
    }
    try {
      const upstream = await fetch(UPSTREAM + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify(payload)
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(text)
      });
      res.end(text);
    } catch (e) {
      sendJson(res, 502, { error: { message: '转发到千问失败：' + (e && e.message ? e.message : e) } });
    }
  });
}

const server = http.createServer(function (req, res) {
  const url = req.url || '/';
  if (url.startsWith('/api/health')) {
    sendJson(res, 200, { ok: true, hasKey: !!API_KEY, model: 'qwen3.8-flash', upstream: UPSTREAM });
    return;
  }
  if (url.startsWith('/api/chat')) {
    if (req.method !== 'POST') { sendJson(res, 405, { error: { message: '只接受 POST' } }); return; }
    proxyChat(req, res);
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', function () {
  console.log('文献圆桌已启动：http://localhost:' + PORT);
  if (API_KEY) console.log('本地模式：DEEPSEEK_API_KEY 已就绪，/api/chat 会转发到百炼');
  else console.log('发布到托管站点后由云服务托管模型；本地没配 Key 时请设置环境变量 DEEPSEEK_API_KEY');
  console.log('按 Ctrl+C 结束');
});
