# WeReUse e-mail relay (Gmail)

Render's free plan blocks normal e-mail (SMTP). Brevo works, but it cannot send *as* a `@gmail.com`
address, so it swaps in its own sender (`...@brevosend.com`) and Gmail shows no WeReUse logo.

This relay fixes that: a small Google Apps Script runs inside the **WeReUse Gmail account**
(`wereuse.admin@gmail.com`) and sends the e-mails itself. The server talks to it over HTTPS. The e-mails
then come from `wereuse.admin@gmail.com`, with its name and profile photo, like a normal Gmail message.
If the relay is ever unreachable, the server falls back to Brevo, so codes still arrive.

## Setup (about 5 minutes)

1. Make a secret: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
2. Log in to Google as **wereuse.admin@gmail.com** and open <https://script.google.com> > **New project**.
3. Delete the sample code, paste all of `Code.gs` from this folder, and replace
   `PASTE-THE-SAME-SECRET-AS-ON-RENDER` with your secret. Save.
4. **Deploy > New deployment** > type **Web app**:
   - Execute as: **Me (wereuse.admin@gmail.com)**
   - Who has access: **Anyone**
   Click **Deploy**, allow the permissions it asks for (Google warns that the app is unverified: choose
   *Advanced > Go to project*; it is your own script), and copy the **Web app URL** (ends in `/exec`).
5. On Render > the API service > **Environment**, add:
   - `GMAIL_SCRIPT_URL` = the Web app URL
   - `GMAIL_SCRIPT_SECRET` = your secret
   - `MAIL_FROM` = `WeReUse <wereuse.admin@gmail.com>`
   Save; Render restarts the server. Keep `BREVO_API_KEY` as the fallback.
6. Register a test account or log in as an admin: the code should arrive from `wereuse.admin@gmail.com`.

Gmail lets a free account send about 100 e-mails a day this way - plenty for WeReUse.
To change `Code.gs` later: **Deploy > Manage deployments > Edit > New version** (the URL stays the same).
