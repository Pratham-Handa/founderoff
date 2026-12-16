# Relay 2.0

## Sign in locally

Open the local .env in this folder. MEMBER_KEY signs in as Member. FOUNDER_KEY signs in as the founder. Keep two distinct random secrets. Anyone with access to this file can use either role. Never send the whole file to a team member. A host administrator should manage production secrets.

Run `npm ci` once with Node 22.12 or later, then `npm start`. Visit [Relay](http://127.0.0.1:4173/#overview). Local key changes apply on the next request. Use distinct keys of at least 10 characters. Quote values containing #. Shell variables take precedence over .env. Restart for other configuration changes. Sign out through the profile. Sessions last up to 12 hours. Rotating a key invalidates its sessions.

On a fresh checkout, create .env by running this once in PowerShell.

```powershell
node -e "const key=()=>require('node:crypto').randomBytes(24).toString('hex');require('node:fs').writeFileSync('.env','MEMBER_KEY='+key()+'\nFOUNDER_KEY='+key()+'\n',{flag:'wx'})"
```

## Excel workflow

1. Create each product under Revenue. Use **Template** to download an empty Excel file.
2. Enter one sale per row on a worksheet. Use exactly the four header names below in row 1. Paste values, omit subtotals and leave no gaps.
3. Choose **Import Excel**, select the file, then select a worksheet. Weekly covers seven days from the selected date. Monthly covers one calendar month. Cumulative includes all dates through the selected month. Dates outside the chosen period block the batch. Preview, verify product totals and the number skipped, then confirm.
4. Filter by product and period to reconcile the saved figures. Overview shows the current month.

For a paid sales register, select its worksheet and choose the corresponding product. Relay recognizes Registration ID, Date, Status, Base Amount, Discount and Net Amount Received within the first 20 rows. It accepts PAID rows and confirmed invoiced Order ID / Order Date rows with a payment reference, ignores the formula total, and uses registration IDs to detect duplicates. Net revenue equals base minus discount. The separate 5% commission applies only to sales imported with this format. Check the monthly breakdown before confirming. Other worksheets remain untouched.

The standard template uses these columns.

| Column | Rule |
| --- | --- |
| Transaction ID | Stable text ID per product. Preserve leading zeros. IDs are case-sensitive. |
| Product | Existing product name. Outer spaces and case are ignored. |
| Date | Excel date or YYYY-MM-DD in the selected period. |
| Amount | Nonnegative numeric INR amount, up to two decimal places. No currency symbols or thousands separators in text. |

The browser reads .xlsx files up to 4 MB and 5,000 transactions. The server rechecks the rows, totals in paise, and saves each accepted batch atomically. A repeated product and transaction ID with the same date and amount is skipped. A conflict blocks the entire upload. Only the founder can remove an imported transaction for correction. Manual entries have no transaction IDs, so keep those sales out of uploaded sheets. Refunds and summary-only spreadsheets are unsupported. Keep your original files separately.

## Vercel deployment

1. From this folder run `npm run build`, `npx vercel login`, then `npx vercel link`. Select your team and create or link the project. Use the Other framework preset with the project root here. vercel.json specifies dist and the API rewrite.
2. In the Vercel project connect [Neon Postgres through Marketplace](https://vercel.com/docs/postgres). Check that the production environment has the Neon connection string under DATABASE_URL. Use a separate database or branch for previews. The app initializes the relational schema on first authenticated access. The database role needs CREATE permission and access to the original relay_workspace table.
3. In [Settings, Environment Variables](https://vercel.com/docs/environment-variables), add MEMBER_KEY and FOUNDER_KEY as distinct secrets. Set them for the intended environment. Prefer independent production secrets. Never include .env or .relay in source control or deploy them.
4. For a preview with separate test settings run `npx vercel`. Check sign-in, edit a task, reload and verify persistence. Check both roles. Run `npx vercel --prod` for [production deployment](https://vercel.com/docs/cli/deploy). Redeploy after changing environment variables. Use Vercel access controls or rate limiting before sharing broadly.
5. Follow the migration and rollback procedure below. Local data stays local.

Run `npm test` with Chrome installed to exercise mobile and desktop sessions, Excel imports, duplicates, conflicts, task reviews and founder-only deletion on a temporary local workspace.

## Faster daily workflows

Use Quick task and press Enter to add a task. The defaults are today and the signed-in user, or the active assignee and category filters. Meeting presets fill the next available quarter-hour at least 15 minutes ahead without checking calendar conflicts. The agenda uses a snapshot of current tasks or revenue.

Draft summary extracts up to five lines or sentences from notes, prioritizing decisions and actions. Review and edit before saving. Save & draft task saves the meeting and opens a follow-up draft due tomorrow. Save the task separately. Copy recap copies text locally.

The bell lists meetings starting within 15 minutes or in progress, tasks due or overdue for you, reviews and the latest teammate comment on each task. Read state and optional desktop alert preferences are per role on this browser. Leave Relay open. Sleeping tabs, browser permissions and closed windows can prevent alerts. No background push, email or calendar sync.

Where supported, the microphone button starts English dictation after confirmation. Your browser may process audio remotely. Relay saves only the text you submit. Use the keyboard when speech services are unavailable.

## Business workspace

Use Add → Company to generate a company alias, then open a project in the relevant vertical. Use one company code across verticals. Never enter identifying names into service categories, notes, products or titles. Keep the identity key separately. Alerts for common email and phone patterns do not catch every identifier. Review migrated records under Settings before linking them. New notes and voice drafts must be reviewed.

Sales stages and delivery weights are independent. Only completed milestones count toward delivery. A founder confirms acceptance. Use a project's Meeting shortcut to carry forward the prior agenda and participants. Complete meeting commits the situation, attendance, confirmed stage, reminders and optional task in one operation. Drafts leave the current situation unchanged. Use Full history for older records.

Overview defaults to this month for collections and invoice issue dates. Pipeline and balances are live snapshots. Legacy and product-only receipts appear under Unassigned until classified. Revenue is measured by cash receipts, including existing Excel sales. Link an existing receipt to one project when applying it to invoices. It can cover multiple invoices on that project. Never enter it again as new cash. Reverse any allocations before voiding cash or invoices. Reversing an allocation alone keeps the original cash receipt. No tax documents are generated.

## Migration, backup and rollback

- Use a separate Neon branch for preview. During cutover keep older deployments read-only and refresh open tabs. Do not mix clients from different releases.
- On the first authenticated request, the PostgreSQL initializer takes an advisory transaction lock. It saves the original JSON in relay_backup_v1, leaves relay_workspace intact, populates the new tables, and checks the round-tripped records and financial totals before commit. Failed verification rolls the transaction back. Repeated starts reuse relay_meta. For an additional independent backup use a Neon snapshot.
- The local server keeps the old .relay/workspace.json intact and writes .relay/workspace-v2.json atomically. Run one local server per data directory.
- Check Settings for the number of legacy receipts and reconciled total, inspect the project logs for failed requests and test both roles. Verify the deployed version before accepting writes.
- If rollback is required, pause edits and snapshot all tables first. Restore the previous deployment against the original relay_workspace only if there have been no new business writes. V1 cannot represent V2 projects or allocations. If the data has diverged, preserve both versions and reconcile before reopening writes or switching back to V2. Never delete relay_meta as a rollback shortcut.
- Run npm test for browser checks, API permissions, financial reconciliation, PostgreSQL migration and forced rollback using isolated data. The database test uses PGlite and does not connect to your production database.
