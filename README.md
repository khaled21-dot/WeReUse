# WeReUse - Authentication, Profiles, Listings, Messages, Ratings, Complaints, Demo Payments & WeReUse AI Assistant


![logo](client/public/logo.png)

## 🌐 Live link

**Try WeReUse online:** [https://wereuse-deploy.vercel.app](https://wereuse-deploy.vercel.app)

> The server runs on a free plan, so the first page load after a quiet period can take up to a minute while it wakes up.

WeReUse contains: **authentication, profile management, notifications, categories, listings, messaging, ratings, the complaint box, reporting & moderation, demo payments (wallet, orders, pickup locations), WeReUse AI Assistant** (the project's own price assistant, and a chat that finds items from a description and answers questions) and **admin team tools** (admin list, admin-to-admin messages, removing admins).

---

## 1. Getting started

```bash
npm run install:all                 # installs server + client packages
cp server/.env.example server/.env  # then set a long random JWT_SECRET (and SMTP_* to send real e-mails)
npm run seed:admin                  # creates the first admin (ADMIN_EMAIL / ADMIN_PASSWORD in server/.env)
npm run dev:server                  # API on http://localhost:5050
npm run dev:client                  # app on http://localhost:5173
```

MongoDB must be running locally (see `MONGODB_URI`). Tests: `npm run test:server` (needs MongoDB) and `npm run test:client`.
WeReUse AI Assistant trains itself on the first server start (under a second); `npm --prefix server run ai:train` prints its accuracy.

## 2. Authentication, profiles, notifications and categories

| Area | What it does | Requirement |
|---|---|---|
| Registration | Name, email, password, **university registration number (required)**, optional department/batch, **ID card photo (required)** | FR1 |
| **E-mail verification** | Registration is two steps: the form, then a **6-digit code e-mailed** to the address. The account is created only after the code is entered. Codes expire (10 min), lock after 5 wrong tries, and can be resent once a minute | new |
| **One account per registration number** | `241-35-032`, `24135032` and `241/35/032` count as the SAME number. Checked against students and admins when registering, re-submitting, creating or promoting an admin, and enforced by a unique database index | new |
| **Profile editing** | Verified students and admins can change their name, department/batch (students), phone (admins), e-mail (confirmed with a code sent to the new address) and password. A new profile photo is cropped in a **round guide** first (drag, zoom, turn) and saved as a 512 px square. **The registration number and ID card photo cannot be changed** - the server refuses it | new |
| Pending state | New accounts are `pending`; they can log in and see their status, but protected features stay locked (`requireVerified` middleware) | FR2 |
| Admin queue | Filter by status, search, pagination, view the ID card, **approve** or **reject with a reason** | FR3 |
| Notifications | The student is notified in-app (bell icon, toast, and the dashboard updates by itself). Admins do not receive in-app notifications | FR4 |
| Categories | Admins create, rename, enable / disable and delete categories (`/admin/categories`). Students see only active ones, and a category that is still used by items cannot be deleted | - |
| Resubmission | A rejected student uploads a new photo (and may fix the registration number) and returns to the queue | FR5 |
| Verified badge | `isVerifiedBadge` is derived from the status and shown on the student pass | FR6 |
| Separate admin accounts | Admins are stored in their own `admins` collection: name, email, phone, registration number, ID card photo, password hash, **golden `Admin` badge** | design v2 |
| Golden Admin badge | A gold badge with the text **Admin** appears in the navbar, the admin profile card and next to the reviewer's name in a student's review panel | design v2 |
| Create admins | An admin can create another admin (`POST /api/admin/admins`); admins can never sign up through the public form | design v2 |
| **Make any student an admin** | Any admin can promote any active student from the student's review panel. The student **moves** from `users` to `admins` (same id) and keeps their email, password and ID card; the promoting admin enters the new admin's phone number. Logged as `promote_to_admin` | design v3 |
| Login / logout / session | JWT in an **httpOnly cookie**; the session ends after **30 minutes without activity** (section 18). The server re-checks the account on every request | NFR3 |
| Private ID storage | Files are stored outside any public folder and served only to the owner and admins | NFR4, NFR5 |
| Retention | The old ID image is deleted when a new one replaces it; a failed sign-up leaves no file behind | NFR13 |
| Audit trail | Every approve/reject is stored in `adminactionlogs` with the admin id, time and reason. **One admin has many log entries** (`adminId` refers to `admins`). Creating and promoting admins is logged too (`create_admin`, `promote_to_admin`) | auditability |

---

## 3. Listings (what the chat is about)

| Area | What it does |
|---|---|
| **Phones and tablets** | Every page fits screens from 320 px wide up (checked page by page at 320, 360, 390, 768 and 1024 px). Only one pop-up is open at a time (menu, notifications, account menus, assistant chat): opening one closes the other. On a phone the menu is a full-height sheet below the bar and the assistant chat fills the screen; while they are open the page behind does not scroll, and the round buttons hide so they never cover a menu item. Text boxes use 16 px text on phones, so iPhones do not zoom in when one is tapped (`client/src/utils/overlay.js`) |
| **Loading screens** | While a page loads it shows grey **skeleton** shapes laid out like the page that is coming (item cards, the item page, profiles, chats, wallet, orders, lists, the session check) instead of a spinner, so nothing jumps when the content arrives (`client/src/components/Skeleton.jsx`) |
| **Post an item** | Verified students post items to **sell** (with a price), **exchange** or **donate**, with a category, condition, time used and 1-5 photos (`/listings/new`). Each photo opens a **crop dialog** first (drag, zoom, turn, shape 4:3 / square / 3:4 / 16:9, or add it as it is); an added photo can be cropped again with its Crop button. Cropping happens in the browser (`react-easy-crop` + canvas), so only the cropped JPEG is uploaded. A started form is **kept while the student visits other pages** (text, choices, photos and pickup spots, in memory only) until the page is reloaded, they log out, the item is posted or they press "Start over" |
| **Browse & search** | `/listings`: search, filter by category, condition, type and price, sort by newest or price. Items of disabled categories and blocked students are hidden |
| **My listings** | `/listings/mine`: edit, close, re-open or delete your items |

## 4. Messages

| Area | What it does |
|---|---|
| **Chat about an item** | "Message seller" on an item opens a private conversation between the buyer and the seller (one per item and buyer). Verified students only |
| **Inbox** | `/messages`: newest first, with the last message, unread counts and a badge on the Messages link |
| **Real time** | Socket.IO pushes new messages, offers, "Seen" and notifications instantly; without it, the screens refresh every few seconds |
| **Offers** | A price offer (items for sale) or an exchange offer (exchange items). The other side accepts or declines, the sender can withdraw; a new offer replaces a waiting one. After a deal the seller can mark the item as sold |
| **Safety** | Only the two students see the conversation, no e-mail or phone numbers are shown, and a deleted item leaves the chat read-only |

API: `GET|POST /api/conversations`, `GET /api/conversations/unread-count`, `GET /api/conversations/:id`, `GET|POST /api/conversations/:id/messages`, `PATCH /api/conversations/:id/messages/:messageId/offer`, `POST /api/conversations/:id/read`.

## 5. Complaint box

| Area | What it does |
|---|---|
| **Complaint box** | `/support`: any student (also unverified) can report a scam, a money problem or a system issue. Admins handle them at `/admin/complaints` (open → in review → resolved / closed) and can reply; the student is notified |

API: `POST /api/complaints`, `GET /api/complaints/mine`, admin: `GET /api/admin/complaints`, `PATCH /api/admin/complaints/:id`.

## 6. Profiles, rating & reporting students, moderation

| Area | What it does |
|---|---|
| **Public profiles** | `/users/:id`: name, photo, department, member since, star rating, items on offer and reviews. Click a student's name anywhere (item page, chat, reviews) to open it. Click their profile photo to see it full size (Esc or a click outside closes it). An admin's marketplace profile shows the admin's current photo and the gold Admin badge (no student ID). Blocked or removed students are hidden from other students |
| **Rate a student** | On another student's profile: 1-5 stars and an optional comment. One rating per student, which can be changed or removed. The average and count appear on the profile and next to the student's items, with the latest reviews |
| **Report a student** | "Report user" on a profile (also "Report seller" on an item page): a reason and what happened. Only admins see it; one open report per pair. Students see their reports and the admins' answers on the Help page |
| **Admin report box** | `/admin/reports`: reports by status, who reported whom, and how often that student has been reported in total. Admins dismiss or mark reports handled, with a note to the reporter |
| **Block / remove** | Admins can **block a student temporarily** (1-365 days), **remove** them (permanent until restored) or **restore** the account. This works from the report box and the student's profile. The student is logged out at once and their items are hidden. At login they see the reason (and the end date for a block). Blocks end by themselves. Logged as `suspend_user` / `ban_user` / `restore_user` |

API: `GET /api/users/:id`, `GET /api/ratings/seller/:id`, `PUT|DELETE /api/users/:id/rating`, `POST /api/users/:id/report`, `GET /api/users/reports/mine`, admin: `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`, `POST /api/admin/users/:id/moderate`.

## 7. Demo payments (wallet, Buy now, pay in the chat)

All money in this module is **demo money** - nothing real is ever charged.

| Area | What it does |
|---|---|
| **Demo wallet** | Every verified student has a wallet balance (`/wallet`) with a full history. New accounts start with `DEMO_STARTING_BALANCE` taka (default 1000, set in `server/.env`) |
| **Admin: add / remove balance** | `/admin/wallets`: search students, add or remove demo balance with an optional note. A removal can never take a balance below zero. Logged as `wallet_credit` / `wallet_debit`; the student gets a notification |
| **Pickup locations** | Sellers save up to 5 pickup spots (Orders → Sales tab) and choose, **per item**, where it can be picked up (when posting or editing it). The item page shows these spots, and buyers must choose one of them when paying |
| **Buy now** | "Buy now" on an item for sale opens a confirm-and-pay window: price, balance before/after, pickup spot |
| **Pay in the chat** | The buyer can pay from the conversation. After the seller **accepts a price offer**, the buyer pays the **agreed price**, not the listed one. A "paid" line is posted in the chat |
| **Safe purchases** | Atomic steps with roll-back: the item is claimed first (only one buyer wins), the buyer is charged only if the balance covers it, then the seller is credited. The paid item closes and cannot be re-opened |
| **Seller ratings** | After a purchase the buyer can also rate the seller 1-5 stars (once per order, on the Orders page). These count in the same average as profile ratings (section 6) |

API: `GET /api/wallet`, `GET /api/orders/checkout`, `POST /api/orders`, `GET /api/orders?role=buying|selling`, `POST /api/orders/:id/rating`, `GET /api/ratings/seller/:id`, `GET|POST|DELETE /api/profile/pickup-locations`, `POST /api/complaints`, `GET /api/complaints/mine`, admin: `GET /api/admin/wallets`, `POST /api/admin/wallets/:id/adjust`, `GET /api/admin/wallets/:id/transactions`, `GET /api/admin/complaints`, `PATCH /api/admin/complaints/:id`.

Existing accounts created before this module start at a balance of 0 - an admin can top them up.

## 8. WeReUse AI Assistant - our own price assistant and chat assistant

WeReUse has its own AI model for prices (`server/src/ai/`). It is written from scratch and uses **no outside AI service or API key**.

| Part | What it does |
|---|---|
| **Training data** | `server/src/ai/devices.js` describes **phones and laptops model by model**: ~30 phone series (Redmi Note, Galaxy A/S, iPhone, Realme, Infinix, Tecno, Poco, Pixel…) with generations, Pro/Max/5G variants and RAM/storage ("8/256"), and ~35 laptop lines (MacBook Air/Pro M1-M4, IdeaPad, ThinkPad, Victus, Vivobook, TUF…) with CPU, GPU and memory. New prices come from Bangladeshi retailer and price-list sites (late 2026). `catalog.js` covers books, furniture, clothing, sports, stationery, home and music items. `generateDataset.js` turns them into 12,000 realistic second-hand sales (`src/ai/data/training-data.json`, regenerate with `npm run ai:dataset`). Usage never exceeds a model's time on the market, and 20% of items are filed under a different category, like real students do. **Real wallet sales on WeReUse are added automatically and count 3×** |
| **Model** | **Ridge regression on log(price)** with title words, word x wear interactions (so "iphone" and "macbook" learn to keep their value), category group, condition and months of use. Solved with conjugate gradient over ~3,500 features in about a second. A light **TF-IDF nearest-neighbour** blend is tuned on held-out data. Titles are normalised ("8/256" → RAM 8 + 256GB, "Galaxy A 56" → A56) |
| **Accuracy** | On 2,400 items it never saw: R² 0.977 (log price), average error ~22%, ~66% of prices inside the suggested fair range. 11 real-world price checks are part of the tests (e.g. like-new Redmi Note 15 5G after 5 months ≈ ৳20-30k, iPhone 15 used 18 months ≈ ৳36-58k). Unknown items or model numbers get *medium* / *low* confidence and a wider range. `npm run ai:train` prints the numbers |
| **Buyers** | Every item for sale shows a **WeReUse AI Assistant price check**: fair range, typical price, a verdict (*Great deal / Fair price / Above the usual price / Unusually cheap*), why (the effect of condition and use, the most similar items it learned from, and any words it does not know yet) and an **Offer ৳X** button that opens the chat with the offer filled in. The same card appears in the chat |
| **Sellers** | "Ask WeReUse AI Assistant for a fair price" in the post / edit form, with buttons to use the typical or upper price |
| **Assistant chat** | A round **WeReUse AI Assistant** button above the "+" (bottom right, for everyone who is logged in) opens a chat. It keeps its icon while the chat is open: the icon turns 180° to open the chat and another 180° to close it (back where it started). The "+" turns a quarter circle when clicked, before the item form opens. Describe an item ("a used laptop under 30k for coding", "free books", "like new headphones between 1k and 3k") and it finds the best-matching available items: keywords with common synonyms (laptop = notebook, phone = mobile…), price limits, free / exchange, condition, category and "cheapest first". It shows up to 6 items and a "See all results" link to the browse page. Each account's chat is **saved for 7 days** (collection `assistantmessages`, a MongoDB TTL index deletes every message 7 days after it was written), so it is still there after a reload or on another device; old answers show only items that are still on offer. "Clear chat" deletes it at once, and it is deleted with the account. It also answers questions about WeReUse (verification, selling, paying, pickup, chats and offers, reporting, password, safety…) with a link to the right page. It only shows what the browse page would show (`server/src/ai/chatAssistant.js`) |
| **Admins** | `/admin/ai`: accuracy, what it was trained on, **Retrain now**, and a "try it" form. The model also retrains every 6 hours when new sales happened, and is saved to `storage/ai/price-model.json` |

API: `GET /api/ai/listings/:id/price-check`, `POST /api/ai/price-estimate`, `POST /api/ai/assistant`, `GET|DELETE /api/ai/assistant/history`, admin: `GET /api/ai/model`, `POST /api/ai/model/retrain`.

## 9. Pickup map (Leaflet + OpenStreetMap, Bangladesh)

- **Pin a pickup spot** (Orders → My pickup locations): search a place, tap the map, drag the pin, or press
  **Use my current location**. The GPS keeps listening and keeps its best reading (shown as "±8 m") until it
  is within 10 m. Spots are stored to 6 decimals (about 10 cm) and must be inside Bangladesh.
- **Checkout**: the seller's pinned spots are shown on a map (tap a pin to choose it, or open Directions).
  A buyer who suggests another meeting place can pin it too; the chat line gets an OpenStreetMap link.
- **Map page** (`/map`): search every spot students shared, by place or student name, or **Near me**
  within 1-50 km, nearest first.
- Place search and addresses come from OpenStreetMap's Nominatim **through our server**
  (`/api/map/geocode`, `/api/map/reverse`): it is limited to Bangladesh, cached, and kept to about one request
  per second as Nominatim's usage policy asks. `GEOCODER_URL` can point at another Nominatim server.

## 10. End-to-end encrypted messages

- Each account has an **ECDH P-256 key pair made in the browser** (Web Crypto). Two students' keys agree on a
  secret; HKDF-SHA-256 turns it into an AES-256-GCM key for that one conversation.
- The server stores **only ciphertext** (`messages.encrypted`), and the inbox previews and notifications never
  contain message text. Plain-text messages are refused by the API.
- The private key is uploaded only **wrapped**: encrypted in the browser with a key derived from the password
  (PBKDF2-SHA-256, 310,000 rounds). Logging in unlocks it, so chats work on any device. Unlocked keys
  are kept non-extractable in IndexedDB and are removed on logout.
- Publishing a new key needs the account password, so a stolen session cookie cannot swap keys.
- **Change password** re-locks the key with the new password in the browser.
  **Forgot password** cannot (the old password is gone): a new key pair is made, and messages from before
  the reset can no longer be read on that account.
- Offer amounts stay readable to the server, because payments use them. System lines (e.g. "paid ৳450") are
  written by the server and are not encrypted.

## 11. Admins in the marketplace

Admins can sell, exchange, donate, buy, chat and use the demo wallet. Each admin gets a linked
**marketplace account** (in `users`, `staffOf` = the admin), created automatically. Listings, chats and
orders point at it, so every marketplace rule works unchanged. It shows a gold "Admin" pin and badge.
It is not counted as a student, cannot be logged in to or blocked, and its notifications appear on the
admin's bell. `GET /api/auth/me` returns `marketplaceId` for this. In **Admin messages**, the other admin's
photo and name (header and next to their messages) open this marketplace profile (`profileId` in the chat API).

## 12. Forgot password

"Forgot password?" on the login page → email → 6-digit code (expires in `EMAIL_CODE_TTL_MINUTES`; at most 5
wrong guesses; one email per minute) → new password. The answer is the same for unknown addresses, so
nobody can find out who is registered. A reset logs out every device. Works for students and admins.

## 13. WeReUse AI Assistant ID check (automatic verification)

After sign-up, WeReUse AI Assistant checks the student's ID card without an admin, in the background (about 10 seconds
per card; the dashboard updates by itself):

1. **Card text.** The ID card photo is cleaned up with `sharp` (EXIF rotation, greyscale, contrast,
   enlarged to 1800 px, sharpened, black-and-white version) and read several ways: normal, digits-only for
   the registration number, and turned 90°/270°/180°. All the text read counts together.
2. **Barcode.** The card's barcode (zxing-wasm) encodes the student ID printed on the card (e.g.
   `0242410005341032`). WeReUse AI Assistant compares the two: if they agree, the card is consistent (one misread digit
   is allowed). If the card prints a different ID than its barcode holds, which can mean an edited card,
   the student is never approved automatically and an admin compares the card. If the printed ID cannot
   be read, nothing is compared.
3. **Decision with a confidence score** (`utils/autoVerify/reuseAiIdCheck.js`). The registration number and
   the name on the card are approved. A card that is clearly someone else's is rejected with the reason.
   Anything unclear goes to an admin, who sees the card and WeReUse AI Assistant's notes side by side.

The **university name is not checked**: it is printed in a stylised logo font that OCR cannot read reliably,
so the registration number, the name and the barcode decide. A correct number and the full name give 100%
confidence; a barcode that does not match the printed ID lowers it. Saved checks from before this change are
cleaned once with `npm --prefix server run autoverify:remove-university` (shows what would change; add
`-- --yes` to save).

## 14. Accounts

- A **rejected** sign-up no longer blocks its email or registration number: registering again
  removes the old rejected account first.
- Admins can **block / unblock / remove** and **delete** students from the student list ("Manage").
  Deleting removes the account, its items, chats, ratings, reports, wallet history and photos.
  Completed orders stay for the other side.
- **Images on every device:** with `FILE_STORAGE=mongo`, uploads are stored in MongoDB, shared by your
  computer and the hosted server. Images saved earlier on disk are still found, and
  `npm --prefix server run storage:migrate` copies them into the database once.

## 15. Login lock

Wrong passwords are counted per email address (`utils/loginLock.js`, collection `loginthrottles`):
3 wrong → no logins for **30 minutes**, 3 more → **3 hours**, 3 more (and every 3 after) → **24 hours**.
While locked, even the right password is refused. The count starts again after a successful login, a
password reset ("Forgot password?" also ends a lock), or 24 hours without a failed attempt.
Unknown addresses are counted the same way, so the lock never reveals who has an account.
The per-network limit (30 failed logins per 15 minutes) still applies as well.

## 16. Support chat

Students (also before verification) have a **Support** page (`/support/chat`): one conversation with the
admin team. Admins answer from the **Support inbox** (`/admin/support`): any admin can reply, close or
reopen a conversation, and a new message from the student reopens it. Students see replies as
"WeReUse Support" with the WeReUse logo. Admins also see which admin wrote each reply. Students' own
messages show their saved profile photo. Live updates go to the student and to every online admin;
the student also gets a bell notification. Unlike student-to-student chats this is not end-to-end
encrypted (the whole team must read it), and the page says so.

## 17. Security

- **Passwords:** bcrypt (12 rounds); at least 8 characters with a letter and a number, and common or example
  passwords are refused (`utils/weakPasswords.js`). An account that logs in with one must change it before
  anything else works. Login lock: 30 min → 3 h → 24 h (section 15).
- **Sessions:** a signed JWT in an httpOnly, Secure, SameSite=Lax cookie (no JavaScript access, no cross-site
  requests). A password change or reset ends every other session.
- **Access:** every route checks the login and the role. Owners/participants are checked in the
  controllers (chats, orders, items, ID cards). Admin routes need an admin.
- **Input:** zod validation on every endpoint; `$`/`.` and `__proto__`/`constructor` keys are stripped
  (NoSQL injection, prototype pollution); body size limits.
- **Uploads:** JPG/PNG only: every image is fully decoded and saved as a fresh copy (`utils/cleanImage.js`),
  so fake or broken files are refused and hidden data and EXIF/GPS location are removed. Size-limited,
  renamed randomly, never public (served only after a login check). ID cards only to the owner and admins.
- **Browser:** Content-Security-Policy (only this site's scripts; no framing), HSTS, nosniff,
  Referrer-Policy and Permissions-Policy on every page (`utils/securityHeaders.js`, `client/vercel.json`),
  helmet on the API.
- **Rate limits** per visitor. Behind the website (Vercel), `client/middleware.js` passes the visitor's real IP to the
  server with a shared secret (`PROXY_SHARED_SECRET`); the server only believes it when the secret matches,
  so a fake header cannot dodge the limits. IPv6 addresses are grouped per /64.
- **Privacy:** encrypted chats, no e-mail addresses in public profiles. Student ID numbers and pickup
  locations only for verified accounts. One-time QR links are hidden from the request log.
- **Dependencies:** `npm audit` reports 0 vulnerabilities for both the server (mongoose 9, zod 4, patched
  Socket.IO) and the website, including its build/test tools (Vite 8, Vitest 5). GitHub Dependabot alerts,
  Dependabot security updates, secret scanning and push protection are switched on for this repo.

### Security checks (tested)

Each check below is tried as an attack by `server/tests/securityChecks.test.js` (run with `npm test` in `server/`).

| # | What we tried | Result |
|---|---|---|
| 1 | Typing `/admin` in the address bar | Without an admin login only the login screen shows; every admin API call answers 401/403 |
| 2 | Changing an ID in the URL (another user's item, chat, order, notification, pickup spot, ID card) | Refused (403/404); 14 admin routes checked too |
| 3 | Looking for API keys in the browser | None: secrets (database, JWT, mail, proxy secret) stay on the server and never reach the website code |
| 4 | A `<script>` in the name or email when signing up | Email must be a real address; names are stored and shown as plain text, so a script never runs |
| 5 | Uploading a non-photo (renamed file, fake JPG/PNG header, HTML hidden after a real photo) | Refused; real photos are saved as clean copies without hidden data or GPS location |
| 6 | `.env` in git | Secret `.env` files are ignored (`.gitignore`); only `server/.env.example` (placeholders) and `client/.env.production` (one public setting, no secrets) are in git |
| 7 | Database queries in fields (`{"$ne": null}` login, `$gt`, `.*`, slow regex, `__proto__`) | Operators are stripped or refused, text search is escaped; no login bypass, no data leak |

**Before every deploy** run the security scan (about 15 seconds; MongoDB must be running):

```bash
sh scripts/security-scan.sh
```

It fails if a secret `.env` file or a secret-looking value (database password, key) is in git, if a security
test fails, or if `npm audit` finds a high/critical vulnerability in the server or website packages.
To run it automatically, save this as `.git/hooks/pre-push` and make it executable (`chmod +x`); it then
blocks a push to the `deploy` remote when the scan fails:

```sh
#!/bin/sh
[ "$1" = "deploy" ] || exit 0
sh "$(git rev-parse --show-toplevel)/scripts/security-scan.sh"
```

## 18. Admin login code and session timeout

- **Two-step admin login:** after the right password, admins get a **6-digit code by e-mail** and must enter
  it to finish logging in (expires in 10 minutes, limited wrong tries, can be resent). `ADMIN_LOGIN_EMAIL_CODE`
  in `server/.env` turns it on or off.
- **30-minute session timeout:** everyone is logged out after `SESSION_TIMEOUT_MINUTES` (default 30) without
  activity. A warning appears shortly before, with a **Stay logged in** button. Activity keeps the session going.
- Code fields show `******` as the hint (sign-up, admin login, forgot password).

## 19. Admin team

| Area | What it does |
|---|---|
| **Admins page** | `/admin/admins` (Admin menu → Admins): every admin sees the whole admin team - photo, badge, e-mail, phone, when they became an admin, who added them and their last login. Search by name, e-mail or phone. Passwords, ID cards and registration numbers are never shown |
| **Admin messages** | Private one-to-one chats between admins (`/admin/messages`), separate from marketplace messages and the support inbox. An icon with a gold unread count sits next to the message icon. Live updates, "Seen", and a **Message** button on every admin card. Students never see them. Not end-to-end encrypted (like the support chat) |
| **Remove admin** | Any admin can remove **another** admin from the Admins page, after a confirmation with an optional reason, and chooses what happens: **Keep them as a student** (default) - the admin role ends, their marketplace account becomes their student account and they log in with the same e-mail and password, keeping their items, chats, orders and wallet (`demote_admin`); or **Delete their account completely** - the account, its items, chats, wallet and photos are removed (`remove_admin`). Either way their admin messages are removed, open admin sessions end at once, and the audit log keeps their history. You cannot remove yourself or the last active admin. `npm --prefix server run admin:remove -- <email>` does the same from the command line (`--student` to keep them as a student, `--yes` to really do it) |

API: `GET /api/admin/admins`, `DELETE /api/admin/admins/:id`, `GET /api/admin/team-chats`, `GET /api/admin/team-chats/unread-count`, `GET /api/admin/team-chats/:adminId`, `POST /api/admin/team-chats/:adminId/messages`, `POST /api/admin/team-chats/:adminId/read`.

## 20. Site pages and everyday extras

- **About page:** an **"Our vision"** box that admins edit, next to the About text.
- **Contact page:** besides e-mail, phone and address, admins can add **Facebook** and **X (Twitter)** links.
  Every contact the admins entered also appears as a **clickable icon in the footer**.
- **Message icon** next to the notification bell, with the unread count.
- **Notification sound:** a short chime for new notifications, with an **on/off switch** in the notification
  panel (remembered per browser; only one tab plays it).
- **Floating "+" button** in the bottom-right corner after login: post an item from any page (hidden where it
  would cover a chat box or on the item form itself).
- **Floating WeReUse AI Assistant button** right above the "+" (the AI mark, the logo's blue and green arrows
  with a sparkle, fills the round button, the same size as the "+"): a chat that greets the student by full name,
  finds items from a description and answers questions about WeReUse (section 8). The chat can be made
  bigger (expand button in its header, remembered) and its message box grows with longer text
  (Enter sends, Shift+Enter starts a new line).
- **Light and dark theme:** the moon / sun button in the navbar. The first visit follows the device setting,
  then the choice is remembered (set before the page is drawn, so there is no white flash). Pale-gold boxes
  and gold buttons stay readable in both themes.
- **The WeReUse logo** is transparent everywhere (no white disc behind it, also in dark mode): larger in the
  navbar, on the login page, in the footer and on the student pass, and filling the circle on the home page.
- **Chat avatars** open the person's profile.
- The home page badge reads **"For students only"**.

## 21. E-mails from the WeReUse Gmail account

Verification codes and other e-mails are sent from the project's own Gmail address with the WeReUse logo,
through a small **Google Apps Script relay** (`server/gmail-relay/`, setup steps in its README). The server calls
it with a shared secret (`GMAIL_SCRIPT_URL`, `GMAIL_SCRIPT_SECRET`); if it is not set up or fails, Brevo is
used as a fallback.
