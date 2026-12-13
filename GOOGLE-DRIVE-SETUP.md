# Google Drive Records – setup (about 5 minutes)

The new **Records** page saves a record (name, date, notes) plus images and PDFs into the
signed-in user's **own Google Drive**, in a folder called `Transfer Set Records`. Each record is a
sub-folder. Nothing is stored on our servers. The app asks only for the `drive.file` permission, so
it can see just the files it created itself.

## 1. Create the Google client ID
1. Open https://console.cloud.google.com and create (or pick) a project.
2. **APIs & Services → Library → Google Drive API → Enable.**
3. **APIs & Services → OAuth consent screen**: choose *External*, fill in app name and your email.
   Add the scope `.../auth/drive.file`. While in *Testing*, add every user's Gmail under *Test users*
   (or press *Publish app*; `drive.file` is a non-sensitive scope, so no review is needed).
4. **Credentials → Create credentials → OAuth client ID → Web application.**
   Under **Authorized JavaScript origins** add:
   - `http://localhost:8080` (or whatever port `npm run dev` prints)
   - your live address, e.g. `https://your-app.pages.dev` and any custom domain
5. Copy the **Client ID**.

## 2. Add it to the app
- Local: put `VITE_GOOGLE_CLIENT_ID="xxxx.apps.googleusercontent.com"` in `.env`.
- Cloudflare: *Settings → Variables and secrets → add `VITE_GOOGLE_CLIENT_ID`* (build variable), then redeploy.

No database change is needed: records live in Drive, not in the database.

## 3. Use it
Sign in → **Records** → *Connect Google Drive* → *Save record*.
- Save a record with a **name**, **date**, optional notes, and any number of images / PDFs (25 MB each).
- Open a record to **download** one file or all files, **share** a file or the whole record, edit it, or delete it
  (deleted items go to the Drive bin, so they can be restored).
- **Share** creates an "anyone with the link can view" link, with buttons for WhatsApp, Telegram, Facebook, X,
  LinkedIn, Email, your phone's share sheet, or an invite to a specific Google email. *Stop sharing* makes it private again.

Notes: the Google connection lasts about an hour per browser session; the page shows *Reconnect* when it ends.
