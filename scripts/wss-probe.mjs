import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const http = createServer((_, response) => response.writeHead(404).end());
http.on('upgrade', (request, socket) => {
  const url = new URL(request.url, 'http://wss-probe');
  const key = request.headers['sec-websocket-key'];
  if (url.pathname !== '/socket.io/' || url.searchParams.get('transport') !== 'websocket'
      || request.headers['x-forwarded-proto'] !== 'https' || !key) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return;
  }
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '
    + accept + '\r\n\r\n');
  const payload = Buffer.from('helpdesk-qa-wss');
  socket.write(Buffer.concat([Buffer.from([0x81, payload.length]), payload]));
  socket.once('error', () => socket.destroy());
  socket.setTimeout(5000, () => socket.destroy());
  socket.once('data', () => socket.end(Buffer.from([0x88, 0x00])));
});
http.listen(3000);
