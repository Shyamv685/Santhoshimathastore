# Deploying Santhoshi Matha Store to Cloudflare Workers

When deployed to Cloudflare, the app automatically connects to Cloudflare D1 so any product added, edited, or deleted and published in `/smstoreadmin` immediately updates `/stationery` for all customers on every device. The old `/admin` URL returns `404` and is disabled.

The Admin Console allows **only 1 account** with the fixed username **`Smstoreadmin`**. Multiple admin accounts are blocked at both the API and D1 database levels, and `/smstoreadmin` is served with `noindex`, `no-store`, and `no-referrer` security headers plus brute-force login lockout.

## 1. Install dependencies & build
```bash
npm install
npm run build
```

## 2. D1 database configuration
The D1 binding `DB` is already configured in `wrangler.toml` for database **`santhoshi-matha-store`** (`f07578ad-5b47-4166-b693-daa780340266`).

## 3. Run the database schema (safe / non-destructive)
```bash
npx wrangler login
npx wrangler d1 execute santhoshi-matha-store --remote --file=cloudflare/schema.sql
```

## 4. Configure the single admin account (`Smstoreadmin`) & Email OTP
Set your admin notification email and SMTP settings so **Change password / Forgot password** can send real 6-digit OTP emails (note: Gmail SMTP via Nodemailer runs directly on the Node.js server `server.ts`; if deploying strictly on Cloudflare Workers, bind a custom `env.SEND_OTP_EMAIL` email sender):
```bash
npx wrangler secret put ADMIN_EMAIL
npx wrangler secret put SMTP_HOST
npx wrangler secret put SMTP_PORT
npx wrangler secret put SMTP_SECURE
npx wrangler secret put SMTP_USER
npx wrangler secret put SMTP_PASS
npx wrangler secret put EMAIL_FROM
# Optional: initial password (or set it once in /smstoreadmin first-run setup)
npx wrangler secret put ADMIN_PASSWORD
```

If you deploy without `ADMIN_PASSWORD`, open `/smstoreadmin` once to set the initial password for **`Smstoreadmin`**. Once created, the setup form locks permanently and no other account can be created.

## 5. (Optional) Enable product image uploads with R2
```bash
npx wrangler r2 bucket create santhoshi-matha-images
```
Then uncomment the `[[r2_buckets]]` section in `wrangler.toml`.

## 6. Deploy
```bash
npm run build && npx wrangler deploy
```

Note: In the AI Studio / Vite local preview (`npm run dev`), the app uses local browser storage with live cross-tab syncing and a clearly labelled preview OTP flow so you can test login, single-account locking, and OTP password changes immediately.
