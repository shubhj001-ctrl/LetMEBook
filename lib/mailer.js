'use strict';

/**
 * Zero-dependency Node.js SMTP client supporting TLS (465) and STARTTLS (587)
 * Sends RFC 2822 emails with real text/calendar; method=REQUEST (.ics) invites.
 */

const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

function base64Wrap(str) {
  const b64 = Buffer.from(str, 'utf8').toString('base64');
  return b64.replace(/(.{76})/g, '$1\r\n');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createLineReader(socket) {
  let buffer = '';
  const waiters = [];

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    drain();
  });

  function drain() {
    while (waiters.length > 0) {
      const lines = buffer.split('\r\n');
      let completeIdx = -1;
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          completeIdx = i;
          break;
        }
      }
      if (completeIdx === -1) break;
      const response = lines.slice(0, completeIdx + 1).join('\r\n');
      buffer = lines.slice(completeIdx + 1).join('\r\n');
      const { resolve } = waiters.shift();
      resolve(response);
    }
  }

  function nextResponse(timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex(w => w.resolve === wrappedResolve);
        if (idx !== -1) waiters.splice(idx, 1);
        reject(new Error('SMTP server response timed out'));
      }, timeoutMs);

      const wrappedResolve = (val) => {
        clearTimeout(timer);
        resolve(val);
      };

      waiters.push({ resolve: wrappedResolve });
      drain();
    });
  }

  function detach() {
    socket.removeAllListeners('data');
  }

  return { nextResponse, detach };
}

function getCode(resp) {
  const m = String(resp || '').match(/^(\d{3})/);
  return m ? Number(m[1]) : 0;
}

function dotStuff(body) {
  return body.replace(/\r\n\./g, '\r\n..');
}

function buildCalendarInviteMime({
  fromName,
  fromEmail,
  toEmail,
  subject,
  textBody,
  htmlBody,
  icsContent,
  icsFilename = 'invite.ics'
}) {
  const mixedBoundary = `----=_Mixed_${crypto.randomBytes(8).toString('hex')}`;
  const altBoundary = `----=_Alt_${crypto.randomBytes(8).toString('hex')}`;
  const encodedFrom = fromName ? `"${fromName.replace(/"/g, '')}" <${fromEmail}>` : fromEmail;
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  const msgId = `<${crypto.randomBytes(10).toString('hex')}@${(fromEmail.split('@')[1] || 'letmebook.local')}>`;
  const dateHeader = new Date().toUTCString();

  const parts = [
    `From: ${encodedFrom}`,
    `To: <${toEmail}>`,
    `Subject: ${encodedSubject}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${msgId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    ``,
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    ``,
    `--${altBoundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    base64Wrap(textBody),
    ``,
    `--${altBoundary}`,
    `Content-Type: text/html; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    base64Wrap(htmlBody),
    ``
  ];

  if (icsContent) {
    parts.push(
      `--${altBoundary}`,
      `Content-Type: text/calendar; charset="UTF-8"; method=REQUEST`,
      `Content-Transfer-Encoding: base64`,
      ``,
      base64Wrap(icsContent),
      ``
    );
  }

  parts.push(`--${altBoundary}--`, ``);

  if (icsContent) {
    parts.push(
      `--${mixedBoundary}`,
      `Content-Type: application/ics; name="${icsFilename}"`,
      `Content-Disposition: attachment; filename="${icsFilename}"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      base64Wrap(icsContent),
      ``
    );
  }

  parts.push(`--${mixedBoundary}--`, ``);
  return parts.join('\r\n');
}

async function sendSmtpEmail(smtpCfg, message) {
  const host = String(smtpCfg.host || '').trim();
  const port = Number(smtpCfg.port || 587);
  const user = String(smtpCfg.user || '').trim();
  const pass = String(smtpCfg.pass || '');
  const fromEmail = String(smtpCfg.fromEmail || user || '').trim();
  const fromName = String(smtpCfg.fromName || 'LetMEBook').trim();
  const useImplicitTls = smtpCfg.secure === true || port === 465;

  if (!host || !port || !fromEmail || !message.toEmail) {
    throw new Error('Incomplete SMTP configuration (host, port, from email, and recipient are required).');
  }

  let socket = useImplicitTls
    ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
    : net.createConnection({ host, port });

  await new Promise((resolve, reject) => {
    const onErr = (err) => reject(new Error(`SMTP connection failed: ${err.message}`));
    socket.once('error', onErr);
    socket.once(useImplicitTls ? 'secureConnect' : 'connect', () => {
      socket.removeListener('error', onErr);
      resolve();
    });
  });

  let reader = createLineReader(socket);

  const sendCmd = async (cmd, expectedCodes) => {
    socket.write(`${cmd}\r\n`);
    const resp = await reader.nextResponse();
    const code = getCode(resp);
    if (!expectedCodes.includes(code)) {
      throw new Error(`SMTP error (${code}) for "${cmd.split(' ')[0]}": ${resp}`);
    }
    return resp;
  };

  try {
    const greeting = await reader.nextResponse();
    if (getCode(greeting) !== 220) {
      throw new Error(`Unexpected SMTP greeting: ${greeting}`);
    }

    await sendCmd('EHLO letmebook.local', [250]);

    // Upgrade to TLS via STARTTLS when connecting on port 587 (or non-465)
    if (!useImplicitTls) {
      await sendCmd('STARTTLS', [220]);
      reader.detach();
      socket = tls.connect({ socket, servername: host, rejectUnauthorized: true });
      await new Promise((resolve, reject) => {
        socket.once('error', (err) => reject(new Error(`STARTTLS failed: ${err.message}`)));
        socket.once('secureConnect', resolve);
      });
      reader = createLineReader(socket);
      await sendCmd('EHLO letmebook.local', [250]);
    }

    if (user && pass) {
      await sendCmd('AUTH LOGIN', [334]);
      await sendCmd(Buffer.from(user, 'utf8').toString('base64'), [334]);
      await sendCmd(Buffer.from(pass, 'utf8').toString('base64'), [235]);
    }

    await sendCmd(`MAIL FROM:<${fromEmail}>`, [250]);
    await sendCmd(`RCPT TO:<${message.toEmail}>`, [250, 251]);
    await sendCmd('DATA', [354]);

    const mime = buildCalendarInviteMime({
      fromName,
      fromEmail,
      toEmail: message.toEmail,
      subject: message.subject,
      textBody: message.textBody,
      htmlBody: message.htmlBody || `<p>${escapeHtml(message.textBody).replace(/\n/g, '<br>')}</p>`,
      icsContent: message.icsContent || null,
      icsFilename: message.icsFilename || 'invite.ics'
    });

    socket.write(`${dotStuff(mime)}\r\n.\r\n`);
    const dataResp = await reader.nextResponse();
    if (getCode(dataResp) !== 250) {
      throw new Error(`SMTP DATA rejected: ${dataResp}`);
    }

    socket.write('QUIT\r\n');
    socket.end();
    return { ok: true, response: dataResp };
  } catch (err) {
    try { socket.destroy(); } catch (e) {}
    throw err;
  }
}

module.exports = {
  sendSmtpEmail,
  buildCalendarInviteMime
};
