# Transfer Set — Firebase + Cloudflare setup guide

How it works now (Supabase is completely removed):

| Part | Service |
|---|---|
| Login (Google + email/password) | **Firebase Authentication** |
| Saved files, activity, templates, home page text, logo | **Cloudflare D1** database |
| Records (images/PDFs) | the user's own **Google Drive** |
| Hosting | **Cloudflare Workers** (from GitHub) |

The server checks every request's Firebase login token itself and only ever touches that user's own rows. No service-account key is needed.

---

## 1. Firebase (login)

1. https://console.firebase.google.com → open your project (or **Add project**).
2. **Build → Authentication → Get started → Sign-in method**
   - Enable **Google** (choose a support email → Save).
   - Enable **Email/Password** (leave "Email link" off).
3. **Authentication → Settings → Authorized domains → Add domain**
   - add `transferset.dhamultan.online` (and your `*.workers.dev` address if you use it).
4. **Project settings (gear) → General → Your apps → `</>` Web** → register an app → copy the config values:
   `apiKey`, `authDomain`, `projectId`, `appId`.
5. (Optional) **Authentication → Templates** – edit the wording of the confirmation / password-reset emails.
   Password reset works with Firebase's default page; to use the site's own page set
   *Customize action URL* to `https://transferset.dhamultan.online/reset-password`.

## 2. Cloudflare D1 (database)

1. Cloudflare dashboard → **Storage & databases → D1 SQL database → Create database**.
   Name it `transfer-set-db`.
2. Open it and copy the **Database ID**.
3. In the project file **`wrangler.jsonc`** replace `PASTE-YOUR-D1-DATABASE-ID-HERE` with that ID. Commit.
4. Done. The tables are created automatically the first time the site runs
   (the same SQL is in `d1/schema.sql` if you prefer to run it yourself in the D1 Console).

## 3. Cloudflare variables

Worker → **Settings → Variables and secrets**. Add all of these, then redeploy
(the `VITE_…` ones are read while building, so they must exist before the build runs):

| Name | Value | Type |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | from step 1.4 | Text |
| `VITE_FIREBASE_AUTH_DOMAIN` | `your-project.firebaseapp.com` | Text |
| `VITE_FIREBASE_PROJECT_ID` | your project id | Text |
| `VITE_FIREBASE_APP_ID` | from step 1.4 | Text |
| `FIREBASE_PROJECT_ID` | your project id (same as above) | Text |
| `VITE_GOOGLE_CLIENT_ID` | Drive OAuth client id (step 4) | Text |
| `ADMIN_USERNAME` | owner username | Secret |
| `ADMIN_PASSWORD` | owner password | Secret |
| `ADMIN_SESSION_SECRET` | any long random text | Secret |

Remove the old `SUPABASE_*` / `VITE_SUPABASE_*` variables, they are no longer used.
If your Cloudflare project has separate **Build** variables (Settings → Build → Variables), put the `VITE_…` ones there too.

## 4. Google Drive (Records)

Follow `GOOGLE-DRIVE-SETUP.md`. You can reuse the OAuth client that Firebase created
(Google Cloud Console → APIs & Services → Credentials → *Web client (auto created by Google Service)*):
add `https://transferset.dhamultan.online` under **Authorized JavaScript origins**, enable the **Google Drive API**,
and use its client id as `VITE_GOOGLE_CLIENT_ID`.

## 5. Deploy

1. Upload/push the contents of this folder to GitHub (replace the old files; the old `bun.lock` is gone, `package-lock.json` is used).
2. Cloudflare rebuilds automatically. Build command `npm run build`; deploy command `npx wrangler deploy` (the defaults of Workers Builds).
3. Open the site → **Sign in** → Google. Then save a file: it appears under **My files**.

## 6. Checks if something fails

* **"Firebase isn't set up yet"** – the `VITE_FIREBASE_*` variables were missing at build time. Add them and redeploy.
* **"This website address isn't allowed yet"** – add the domain in Firebase → Authentication → Authorized domains.
* **Google pop-up closes / blocked** – allow pop-ups for the site.
* **"The D1 database is not connected"** – the ID in `wrangler.jsonc` is missing/wrong, or the binding name is not `DB`.
* **Save says "Please sign in again"** – `FIREBASE_PROJECT_ID` (runtime) must equal your Firebase project id.
* Email accounts must confirm their email (link in the mail) before they can sign in; Google accounts need nothing.

## 7. Moving old data

Old Supabase data is not copied automatically (files are only fill-in details and are quick to re-create).
If you need the owner's templates/home text, export them from the old site's admin panel and re-enter them in `/admin`.

The old `keepalive-worker` is no longer needed (D1 never pauses). Delete that Worker in Cloudflare.

## 8. Save options and payments (new)

The editor's **Save** button now has two choices, stored separately in the database:

| Save option | What is kept | Table | Free | After that |
|---|---|---|---|---|
| **Save fields** | only the details you filled in | `field_saves` | 10 saves | payment unlocks unlimited |
| **Save file** | the pages of the selected document category (plus the details they were built from, and any uploaded PDF / JPG / PNG image on those pages) | `file_saves` (pages in `kv_chunks`) | 1 save | the 2nd save needs a monthly payment (30 days of unlimited saves); renew each month |

Payments are switched on for both options in the code, but only **Save file** is connected, and only for **Pakistan**
(the country is read from Cloudflare). Everyone else sees "not available yet". To open another option or country later,
edit `PAYMENT_REGIONS` in `src/lib/plans.server.ts`.

**Step-by-step activation guide: see `PAYMENT-ACTIVATION-GUIDE.md`.**

**How a payment works (Easypaisa / JazzCash / bank):**
1. In Cloudflare add the `PAY_...` variables from `.env.example` (at least one of `PAY_EASYPAISA_NUMBER`, `PAY_JAZZCASH_NUMBER`, `PAY_BANK_DETAILS`).
2. When someone tries to save a 2nd file they see the price and your account details, send the money and enter the transaction ID.
3. You open **/admin -> Payments**, check the money arrived and press **Approve**. Their account is unlocked immediately.
   (Reject if the payment can't be found.)

The tables are created and the old `documents` rows are copied into `field_saves` automatically on first run — nothing to run by hand.

