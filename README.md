# Relay

## Sign in locally

Open the local .env in this folder. MEMBER_KEY signs in as Pratham. FOUNDER_KEY signs in as the founder. Keep two distinct random secrets. Anyone with access to this file can use either role. Never send the whole file to a team member. A host administrator should manage production secrets.

Run `npm ci` once with Node 22.12 or later, then `npm start`. Visit [Relay](http://127.0.0.1:4173/#revenue). Local key changes apply on the next request. Use distinct keys of at least 10 characters. Quote values containing #. Shell variables take precedence over .env. Restart for other configuration changes. Sign out through the profile. Sessions last up to 12 hours. Rotating a key invalidates its sessions.

On a fresh checkout, create .env by running this once in PowerShell.

```powershell
node -e "const key=()=>require('node:crypto').randomBytes(24).toString('hex');require('node:fs').writeFileSync('.env','MEMBER_KEY='+key()+'\nFOUNDER_KEY='+key()+'\n',{flag:'wx'})"
```

## Excel workflow

1. Create each product under Revenue. Use **Template** to download an empty Excel file.
2. Enter one sale per row on the single worksheet. Use exactly the four header names below in row 1. Paste values, omit subtotals and leave no gaps.
3. Choose **Import Excel**, then weekly with the first day of any seven-day period, or monthly with a calendar month. Preview, verify product totals and the number skipped, then confirm.
4. Filter by product and period to reconcile the saved figures. Overview shows the current month.

| Column | Rule |
| --- | --- |
| Transaction ID | Stable text ID per product. Preserve leading zeros. IDs are case-sensitive. |
| Product | Existing product name. Outer spaces and case are ignored. |
| Date | Excel date or YYYY-MM-DD in the selected period. |
| Amount | Nonnegative numeric INR amount, up to two decimal places. No currency symbols or thousands separators in text. |

The browser reads .xlsx files up to 4 MB and 5,000 transactions. The server rechecks the rows, totals in paise, and saves each accepted batch atomically. A repeated product and transaction ID with the same date and amount is skipped. A conflict blocks the entire upload. Only the founder can remove an imported transaction for correction. Manual entries have no transaction IDs, so keep those sales out of uploaded sheets. Refunds and summary-only spreadsheets are unsupported. Keep your original files separately.

## Vercel deployment

1. From this folder run `npm run build`, `npx vercel login`, then `npx vercel link`. Select your team and create or link the project. Use the Other framework preset with the project root here. vercel.json specifies dist and the API rewrite.
2. In the Vercel project connect [Neon Postgres through Marketplace](https://vercel.com/docs/postgres). Check that the production environment has the Neon connection string under DATABASE_URL. Use a separate database or branch for previews. The app initializes relay_workspace on first authenticated access, so the database user needs permission to create tables.
3. In [Settings, Environment Variables](https://vercel.com/docs/environment-variables), add MEMBER_KEY and FOUNDER_KEY as distinct secrets. Set them for the intended environment. Prefer independent production secrets. Never include .env or .relay in source control or deploy them.
4. For a preview with separate test settings run `npx vercel`. Check sign-in, edit a task, reload and verify persistence. Check both roles. Run `npx vercel --prod` for [production deployment](https://vercel.com/docs/cli/deploy). Redeploy after changing environment variables. Use Vercel access controls or rate limiting before sharing broadly.
5. Production starts empty. Local data lives in .relay/workspace.json and is not copied to Vercel. Back up the database. Run only one local process per file. This small-team version stores one versioned workspace with a 3.5 MB limit. Before scaling, move transactions to a paginated table.

Run `npm test` with Chrome installed to exercise mobile and desktop sessions, Excel imports, duplicates, conflicts, task reviews and founder-only deletion on a temporary local workspace.
