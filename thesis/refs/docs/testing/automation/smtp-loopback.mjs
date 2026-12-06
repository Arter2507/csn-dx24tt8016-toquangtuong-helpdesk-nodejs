import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';

const authMailbox = /^qa-auth-[a-f0-9]+@example\.test$/;

// Runs inside the isolated QA backend container, where no port is published.
createServer(socket => {
  let receiving = false;
  let recipients = [];
  let octets = 0;
  let body = [];
  socket.write('220 qa-loopback ESMTP\r\n');
  createInterface({ input: socket }).on('line', line => {
    const command = line.toUpperCase();
    if (receiving && line === '.') {
      if (recipients.includes('qa-smtp-check@example.test')) console.log('QA SMTP received message bytes=' + octets);
      for (const recipient of recipients.filter(address => authMailbox.test(address))) {
        writeFileSync('/tmp/' + recipient + '.eml', body.join('\r\n'), { mode: 0o600 });
      }
      receiving = false;
      recipients = [];
      socket.write('250 received\r\n');
    } else if (receiving) {
      octets += Buffer.byteLength(line) + 2;
      body.push(line.startsWith('..') ? line.slice(1) : line);
    } else if (command.startsWith('EHLO')) {
      socket.write('250-qa-loopback\r\n250 AUTH PLAIN\r\n');
    } else if (command.startsWith('AUTH PLAIN ')) {
      const accepted = Buffer.from(line.slice(11), 'base64').toString() === '\0qa-smtp\0qa-loopback-only';
      socket.write(accepted ? '235 authenticated\r\n' : '535 invalid credentials\r\n');
    } else if (command.startsWith('MAIL FROM:')) {
      recipients = [];
      socket.write('250 accepted\r\n');
    } else if (command.startsWith('RCPT TO:')) {
      const address = /<([^>]+)>/.exec(line)?.[1];
      if (address === 'qa-smtp-check@example.test' || (process.env.QA_AUTH_MAIL === '1' && authMailbox.test(address))) {
        recipients.push(address);
        socket.write('250 accepted\r\n');
      } else {
        socket.write('550 QA mailbox only\r\n');
      }
    } else if (command === 'DATA') {
      receiving = true;
      octets = 0;
      body = [];
      socket.write('354 end with dot\r\n');
    } else if (command === 'QUIT') {
      socket.end('221 bye\r\n');
    } else {
      socket.write('250 ok\r\n');
    }
  });
}).listen(2525, '127.0.0.1', () => console.log('QA SMTP ready at 127.0.0.1:2525'));
