# Putting the CRM on your own accounts (Mac)

This guide is for the person who will own and run the CRM. It assumes a Mac and no experience with Terminal. Every command is written out to copy and paste.

Nothing in the code points at anyone else's account. The CRM runs on whichever Cloudflare account you sign in to in Part 3.

**Time:** about 45 minutes, once.

**The seven parts**

1. Install Node.js
2. Open the project in Terminal and try the CRM on your Mac
3. Create the database on Cloudflare
4. Set up sign-in
5. Set the three passwords the app needs
6. Put it on your web address
7. Check it works

**Before you start, have these ready**

- A Cloudflare account. Sign up free at cloudflare.com.
- A domain name added to that Cloudflare account. The CRM will live at an address on it, such as `crm.yourbusiness.com`. Use your main business domain. Do not use a domain bought for sending cold email.
- The email addresses of everyone who should be able to sign in.
- The project folder, `concession-crm`, somewhere easy to find, such as your Desktop. If you were sent a .zip file, double-click it to unzip it first.

---

## How to use Terminal

Terminal is an app on every Mac where you type commands instead of clicking. You only need five things:

- **Open it:** press `Cmd + Space`, type `Terminal`, press `Return`.
- **Run a command:** copy it from this guide, paste it into Terminal with `Cmd + V`, press `Return`.
- **Wait for it to finish:** a command is done when you see a new line ending in `%` with a blinking cursor. Some take a minute.
- **Stop something that keeps running:** press `Control + C`.
- **Open a second Terminal tab:** press `Cmd + T`.

Run commands one at a time, in order. If a command prints an error, stop and check the "If something goes wrong" section at the end before going on.

---

## Part 1: Install Node.js

Node.js is the free tool that runs the project's commands.

1. Go to https://nodejs.org and download the version marked **LTS**.
2. Open the downloaded file and click through the installer with the default choices.
3. Open Terminal and run:

   ```
   node -v
   ```

   You should see a version number such as `v24.11.0`. It needs to be 22.12 or higher. If you see `command not found`, quit Terminal completely (`Cmd + Q`), open it again and retry.

---

## Part 2: Open the project and try it on your Mac

### 2.1 Point Terminal at the project folder

Terminal needs to be "inside" the project folder for the commands to work.

1. In Terminal, type `cd` followed by a space. Do not press Return yet.
2. Drag the `concession-crm` folder from Finder onto the Terminal window. Its location appears after `cd`.
3. Press `Return`.

Check you're in the right place:

```
ls
```

You should see a list that includes `package.json`, `README.md` and `docs`. If you don't, repeat the three steps above.

**Every time you open a new Terminal window or tab, do this `cd` step again first.**

### 2.2 Install the project's parts

```
npm install
```

This downloads what the project needs. It takes a minute or two and prints a lot of text. Yellow lines starting with `npm warn` are normal.

### 2.3 Create your local settings file

```
cp .env.example .env
```

This prints nothing. That's normal.

### 2.4 Create the local database

```
npm run setup
```

When it finishes you should see a small table with a green check mark next to `0001_init.sql`.

### 2.5 Start the CRM on your Mac

```
npm run dev
```

After a few seconds you'll see a line containing `http://localhost:4330/`. Leave this Terminal tab alone: the CRM runs for as long as it stays open.

Open Safari or Chrome and go to:

```
http://localhost:4330
```

You should see the **Today** screen with "No leads yet". This copy is only on your Mac. Nobody else can see it and it is separate from the real one you set up next.

### 2.6 Optional: add made-up leads to look around

1. Press `Cmd + T` for a second Terminal tab.
2. Do the `cd` step from 2.1 again in the new tab.
3. Run:

   ```
   npm run seed:demo
   ```

Refresh the browser. The leads marked "(demo)" are invented and exist only on your Mac.

### 2.7 Stop it

Go back to the first Terminal tab and press `Control + C`. You can start it again any time with `npm run dev`.

---

## Part 3: Create the database on Cloudflare

### 3.1 Connect Terminal to your Cloudflare account

```
npx wrangler login
```

- If it asks `Ok to proceed? (y)`, type `y` and press `Return`.
- Your browser opens a Cloudflare page. Sign in to **your** account and click **Allow**.
- Back in Terminal you should see `Successfully logged in`.

### 3.2 Create the database

```
npx wrangler d1 create concession-crm
```

If it asks whether to add the database to your configuration file, answer `n` (no). You'll paste the id in yourself in the next step.

The output includes a line like this:

```
"database_id": "a1b2c3d4-1111-2222-3333-abcdef123456"
```

Select the long code between the quotes and copy it (`Cmd + C`). Yours will be different from the example.

### 3.3 Paste the database id into the project

Open the settings file in TextEdit:

```
open -e wrangler.jsonc
```

1. Find this line, about two-thirds of the way down:

   ```
   "database_id": "00000000-0000-0000-0000-000000000000",
   ```

2. Select only the zeros and dashes between the quotes, and paste your code over them. Keep both quote marks and the comma at the end.
3. Save with `Cmd + S`. Leave the file open; you'll use it again in Part 6.

Paste, don't type. TextEdit can turn typed quote marks into curly ones, which breaks the file.

### 3.4 Create the tables

```
npm run db:migrate:remote
```

If it asks to continue, type `y` and press `Return`. You should see the same green check mark as in 2.4.

---

## Part 4: Set up sign-in

The CRM has no passwords of its own. A free Cloudflare feature called Access sits in front of it: each owner types their email, gets a one-time code, and is in. Until this part is finished, the real CRM refuses everyone.

This part is done in the Cloudflare website, not Terminal. Cloudflare renames its menus from time to time. If a menu isn't where this says, use the search box in the dashboard and look for the name in bold.

1. Go to https://dash.cloudflare.com and open **Zero Trust** from the left menu.
2. The first time, it asks you to choose a **team name**. Pick something short, such as your business name. Then choose the **Free** plan.

   **Write down your team name.** You need it in Part 5.

3. Go to **Access → Applications → Add an application** and choose **Self-hosted**.
4. Fill in:
   - **Application name:** `Concession CRM`
   - **Public hostname:** the address you want for the CRM. Put `crm` in the subdomain box and pick your domain from the list. Leave the path empty.
5. Add a policy:
   - **Action:** Allow
   - **Include:** choose **Emails**, then type each owner's email address
6. Save the application.
7. Open the application you just made and find the **Application Audience (AUD) Tag**, a long string of letters and numbers.

   **Copy it somewhere safe.** You need it in Part 5.

---

## Part 5: Set the three passwords the app needs

The app needs three private values. Each one is entered with a command that asks you to paste the value.

**When you paste a value here, nothing appears on screen.** That's deliberate, so nobody can read it over your shoulder. Paste once and press `Return`.

Do the `cd` step first if this is a new Terminal window.

### 5.1 Your team address

```
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
```

If it asks to create a new Worker named `concession-crm`, type `y` and press `Return`.

When it asks for the value, type your team name from Part 4 followed by `.cloudflareaccess.com` and press `Return`. For a team named `pizzatrailer` that is:

```
pizzatrailer.cloudflareaccess.com
```

### 5.2 The AUD tag

```
npx wrangler secret put CF_ACCESS_AUD
```

Paste the AUD tag from Part 4, step 7, and press `Return`.

### 5.3 The import password

This is the password the lead-finding tool will use to send leads into the CRM. First, make a random one:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

It prints one long line of random characters. Copy that line and save it in your password manager, labelled "CRM import password". You'll give it to whoever runs the lead-finding tool.

Then store it:

```
npx wrangler secret put IMPORT_TOKEN
```

Paste the random line and press `Return`.

---

## Part 6: Put it on your web address

### 6.1 Tell the project your address

Go back to `wrangler.jsonc` in TextEdit. If you closed it, run `open -e wrangler.jsonc` again.

Find this line:

```
"workers_dev": true,
```

Replace that one line with these two, changing `crm.yourbusiness.com` to the address you chose in Part 4:

```
"routes": [{ "pattern": "crm.yourbusiness.com", "custom_domain": true }],
"workers_dev": false,
```

Copy and paste the lines rather than typing them, then change only the address. Save with `Cmd + S`.

### 6.2 Publish it

```
npm run deploy
```

This takes about a minute. At the end you should see a line with your address and no red error text. The first time, the address can take a few minutes to start working.

---

## Part 7: Check it works

1. **Sign in.** Open your CRM address in a browser. You should see a Cloudflare sign-in page. Enter your email, type the code Cloudflare emails you, and you should land on **Today**.
2. **Check it's locked.** Open a private window (`Cmd + Shift + N`) and go to the same address. It should stop at the sign-in page.
3. **Fix your name.** In the CRM, open **Settings**. Under Owners, change your display name and save. Each other owner appears there after their first sign-in.
4. **Put it on your phone.** Open the address on your phone and sign in. Then:
   - **iPhone:** tap the Share button, then **Add to Home Screen**.
   - **Android:** tap the browser menu, then **Install app** or **Add to Home screen**.

That's the setup done.

---

## Later: letting the lead-finding tool send leads in

Do this only when the scraper is ready to connect. Until then you can add leads by hand or by spreadsheet (Settings → Import a list).

The scraper can't type an email code, so Cloudflare Access has to let its one address through. The CRM still demands the import password from Part 5.3 on that address.

1. In Cloudflare: **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. **Application name:** `CRM import`
3. **Public hostname:** the same subdomain and domain as the CRM, with `api/import` in the **path** box.
4. Add a policy with **Action: Bypass** and **Include: Everyone**.
5. Save.

To check it, run this in Terminal with your own address:

```
curl -i -X POST https://crm.yourbusiness.com/api/import
```

The first line of the reply should contain `401`. That means the request reached the CRM and was refused for having no password, which is correct. If you see `302` or a page of sign-in text instead, the bypass isn't in effect yet.

Then give the scraper's operator two things: the address `https://crm.yourbusiness.com/api/import` and the import password. The format it must send is in `docs/IMPORT.md`.

---

## Later: installing an update

When you're sent a new version of the project folder, replace the old folder's contents with the new ones but **keep your `wrangler.jsonc`**, since it has your database id and address. Then, after the `cd` step:

```
npm install
```

```
npm run db:migrate:remote
```

```
npm run deploy
```

All three are safe to run every time.

---

## Later: making a backup

Cloudflare keeps a rolling history of the database on its own. To save your own copy as well, after the `cd` step:

```
npx wrangler d1 export concession-crm --remote --output backup.sql
```

A file named `backup.sql` appears in the project folder. It contains every lead and contact, so store it somewhere private.

---

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `command not found: node` or `command not found: npm` | Node.js isn't installed or Terminal was open during the install. Redo Part 1, then quit Terminal (`Cmd + Q`) and reopen it. |
| `Could not read package.json` or `Missing script` | Terminal isn't in the project folder. Do the `cd` step from 2.1. |
| `EACCES` or `permission denied` during `npm install` | Move the project folder to your Desktop or Documents and try again. Don't add `sudo`. |
| `Port 4330 is in use` | The CRM is already running in another Terminal tab. Use that one, or press `Control + C` in it first. |
| Browser says "Sign-in required. Open this app through its Cloudflare Access address." | The app is live but sign-in isn't matching. Recheck Part 5.1 and 5.2: the team address must end in `.cloudflareaccess.com` with no `https://`, and the AUD tag must be the one from this application. Re-run those two commands to replace the values, then `npm run deploy`. |
| The sign-in page appears but no code arrives | Your email isn't in the Allow policy. Add it in Part 4, step 5. Check your spam folder too. |
| `npm run deploy` shows an error mentioning `wrangler.jsonc` | A quote mark or comma went missing while editing. Open the file and compare the lines you changed against Parts 3.3 and 6.1. |
| `npm run deploy` says the domain or zone isn't found | The domain in 6.1 isn't on this Cloudflare account, or it's misspelled. |
| A large import fails on the free plan | Cloudflare's free plan limits how much database work one request can do. Send 50 records at a time, or turn on the Workers Paid plan. |

---

## Not connected yet

These come in later build steps and will each use your own accounts:

- **Google Workspace**, for sending approved emails and reading replies. It needs a separate sending domain and inboxes.
- **An AI provider key**, for pulling details out of pages, scoring and drafting emails.
- **Apify**, for finding businesses on Google Maps.

Until then the CRM sends nothing on its own. The pause switch in Settings is already there for when it does.
