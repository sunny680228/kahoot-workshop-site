const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');

const port = Number(process.env.PORT || 8787);
const ballots = new Map();
const comments = [];
let messageId = 0;
const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN) : null;
if (publicOrigin && publicOrigin.protocol !== 'https:') throw Error('PUBLIC_ORIGIN 必須是公開 HTTPS 網址。');
const joinUrl = publicOrigin ? new URL('/?join=1#live-workshop', publicOrigin).href : null;

function send(response, status, type, body) {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  response.end(body);
}

function state() {
  const counts = [0, 0, 0, 0];
  for (const choice of ballots.values()) counts[choice]++;
  return { counts, comments };
}

http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const json = (status, body) => send(response, status, 'application/json; charset=utf-8', JSON.stringify(body));
  if (request.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    return send(response, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'index.html')));
  }
  if (request.method === 'GET' && pathname === '/live-state') return json(200, state());
  if (request.method === 'GET' && pathname === '/live-config') return json(200, { joinUrl });
  if (request.method === 'GET' && pathname === '/live-qr') {
    if (!joinUrl) return json(503, { error: '尚未設定公開 HTTPS 網址。' });
    const svg = await QRCode.toString(joinUrl, { type: 'svg', width: 320, margin: 4 });
    return send(response, 200, 'image/svg+xml', svg);
  }
  if (request.method === 'POST' && pathname === '/live-submit') {
    if (!/^application\/json\b/i.test(request.headers['content-type'] || '')) return json(415, {});
    try {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 2048) return json(413, {});
      }
      const { id, choice, message } = JSON.parse(body);
      if (typeof id !== 'string' || !/^[a-z0-9-]{12,64}$/i.test(id)) return json(400, {});
      if (Number.isInteger(choice) && choice >= 0 && choice <= 3) ballots.set(id, choice);
      if (typeof message === 'string' && message.trim()) {
        comments.push({ id: ++messageId, text: Array.from(message.trim()).slice(0, 60).join('') });
        if (comments.length > 20) comments.shift();
      }
      return json(200, state());
    } catch {
      return json(400, {});
    }
  }
  json(404, {});
}).listen(port, '0.0.0.0', () => {
  console.log('投影頁：http://localhost:' + port);
  if (joinUrl) console.log('學員入口：' + joinUrl);
});
