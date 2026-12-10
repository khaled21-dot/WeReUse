/**
 * WeReUse e-mail relay - runs inside the WeReUse Gmail account (wereuse.admin@gmail.com).
 *
 * The WeReUse server sends its e-mails (verification and login codes) here over HTTPS, and this script
 * sends them with Gmail. They then really come from the WeReUse Gmail address, so Gmail shows its
 * name and profile photo (the logo) - not a "brevosend.com" address.
 *
 * Setup: see README.md in this folder. Put the SAME long random secret here and in GMAIL_SCRIPT_SECRET
 * on the server (Render).
 */
const SECRET = 'PASTE-THE-SAME-SECRET-AS-ON-RENDER';

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!SECRET || SECRET.indexOf('PASTE-') === 0 || body.secret !== SECRET) return reply({ ok: false, error: 'forbidden' });
    const to = String(body.to || '').trim();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return reply({ ok: false, error: 'bad address' });
    const subject = String(body.subject || '').slice(0, 200);
    GmailApp.sendEmail(to, subject, String(body.text || ''), {
      htmlBody: body.html ? String(body.html) : undefined,
      name: String(body.name || 'WeReUse').slice(0, 60),
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message ? err.message : err).slice(0, 300) });
  }
}

// Opening the link in a browser shows that it is running (and sends nothing)
function doGet() {
  return reply({ ok: true, service: 'WeReUse e-mail relay' });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
