# How to activate the payment method (Save file)

Payments are manual and **monthly**: the customer sends money to **your** Easypaisa / JazzCash / bank account, types the
transaction ID into the website, and **you approve it** in the admin page. Each approved payment gives **30 days** of
unlimited saves. After 30 days the customer must pay again (renew). Nothing is charged automatically.

## What is unlocked by paying

| Option | Free | After the free saves |
|---|---|---|
| Save file | 1 save | 2nd save asks for payment (default **PKR 500 per month**), then unlimited for 30 days |
| Save fields | 10 saves | payment is switched **off** for now (see step 6) |

Payment is shown only to visitors **in Pakistan** (the site reads the country from Cloudflare). Everyone else sees "not available yet".

## Step 1 - Decide what you accept
Pick one or more of: Easypaisa, JazzCash, bank transfer. Only the methods you fill in are shown to customers.

## Step 2 - Add the settings in Cloudflare
Cloudflare dashboard -> **Workers & Pages** -> your project (`tranfer-set`) -> **Settings** -> **Variables and secrets** -> **Add**.
Type = **Text**. Add these (leave out the methods you don't use):

| Variable | Example | Meaning |
|---|---|---|
| `PAY_FILE_PRICE_PKR` | `500` | Price **per month** of unlimited file saves (default 500) |
| `PAY_EASYPAISA_NUMBER` | `0300 1234567` | Your Easypaisa account number |
| `PAY_JAZZCASH_NUMBER` | `0301 1234567` | Your JazzCash account number |
| `PAY_BANK_DETAILS` | `Meezan Bank, IBAN PK00 0000 0000 0000 0000 0000` | Bank details as one line of text |
| `PAY_ACCOUNT_NAME` | `Your Name` | Name on the account (customers see it) |
| `PAY_NOTE` | `Send the exact amount, then enter the transaction ID.` | Optional short message |

Press **Deploy / Save**. (Editing `.env.example` in the zip does nothing by itself - it is only a template. The values must be set in Cloudflare.)

## Step 2b - Add your payment QR codes (optional, recommended)
Open `https://YOUR-SITE/admin` -> **Payments** -> **Payment QR codes**. For each method click **Upload** and choose the QR image
from your Easypaisa / JazzCash app (or your bank app) - a screenshot cropped to the QR is fine. Customers who pick that method see the
QR in the payment window and can scan it. Use **Replace** / **Remove** to change it. (Wallet QR codes are issued by Easypaisa / JazzCash /
your bank, so the website cannot create them - you upload yours.)

## Step 3 - Test it yourself
1. Sign in to the website with a normal (non-admin) test account, open the editor, choose a document category and click **Save -> Save file**. The first save is free.
2. Click **Save file** again with a new file name. The **Unlock unlimited file saves** window should open with the price, your account name and your payment methods.
3. Send a small real payment (or use a friend), pick the method, type the **transaction ID** from the confirmation SMS/app (4-64 letters/numbers) **or attach a screenshot** of the payment (either one is enough; both is best), optionally the sender number, and press submit. The window shows "waiting for review".

If you test from outside Pakistan the window says payments are not available. To test from another country, temporarily add its code in
`src/lib/plans.server.ts` -> `PAYMENT_REGIONS.files` (for example `["PK", "US"]`), deploy, test, then remove it again.

## Step 4 - Approve the payment
1. Check in your Easypaisa / JazzCash / bank app that the money really arrived and that the transaction ID matches. If the customer sent a screenshot, click **View screenshot** on the request and compare amount, date and account.
2. Open `https://YOUR-SITE/admin` -> **Payments**.
3. Click **Approve** (the customer gets unlimited file saves immediately) or **Reject** (add a note if you like).

## Monthly renewal - how it works
- Approving a payment sets the plan to run **30 days from approval**.
- Customers see "Unlimited until <date>" in the Save menu and on My files.
- When the 30 days end, the plan stops automatically: they can still open, edit and download everything they saved, but **new** file saves need a renewal (back to the 1 free save limit). The unlock window then says "Renew".
- To renew they pay again the same way (method + transaction ID) and you press **Approve** again. Renewing **before** the end adds 30 days on top of the days left, so nothing is lost. A **Renew monthly plan** button is on My files.
- Existing customers who already paid under the old one-time system get 30 days counted from the day they were approved (done automatically on first start).
- Changing the length: `PLAN_DAYS` in `src/lib/plans.server.ts`.

## Step 5 - Day-to-day rules (built in)
- One waiting payment per person and option at a time.
- A transaction ID can be used only once (duplicates are refused).
- Paying while a month is still running is allowed (it counts as an early renewal).

## Step 6 - Optional changes (in `src/lib/plans.server.ts`)
- **Allow other countries:** add the code to `PAYMENT_REGIONS.files`, e.g. `["PK", "AE"]`. (Prices are in PKR.)
- **Charge for Save fields too:** add a country to `PAYMENT_REGIONS.fields` **and** return a price for `"fields"` in `priceFor()`.
- **Change the free limits:** `FREE_LIMITS` in the same file.
Commit to GitHub; Cloudflare redeploys automatically.

## Troubleshooting

| Problem | Fix |
|---|---|
| The unlock window shows no payment methods | None of `PAY_EASYPAISA_NUMBER`, `PAY_JAZZCASH_NUMBER`, `PAY_BANK_DETAILS` is set in Cloudflare, or the site has not been redeployed since you added them |
| "Payments ... aren't available in your country yet" | The visitor is not in Pakistan (or uses a VPN). See Step 3 for testing, or Step 6 to add countries |
| "This transaction ID was already submitted" | That ID was used before - ask the customer to check the ID |
| "You already have a payment waiting for review" | Approve or reject their pending request in /admin -> Payments |
| Customer says unlimited saving stopped | Their 30 days ended - ask them to renew (pay again) and approve it |
| Customer paid but nothing changed | Approval is manual - open /admin -> Payments and press Approve |

## Security reminder
`.env.example` in this zip contains an admin username, **password** and **session secret**. Do not publish this project (GitHub public repo) with those values.
Change `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` in Cloudflare and replace them with blanks/placeholders in `.env.example`.
