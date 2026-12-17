# Relay

Relay is a founder’s office dashboard for tracking business development, delivery, and collections across multiple service lines. It brings project updates, meeting decisions, tasks, and billing into one workspace.

| Area | What you can do |
| --- | --- |
| Overview | Review collections, invoices, outstanding balances, open opportunities, and items that need attention. |
| Projects and people | Organize work by vertical, track weighted milestones, and refer to companies, projects, and contacts by generated codes. |
| Meetings and tasks | Schedule meetings, capture decisions and next actions, and turn follow-ups into assigned tasks. |
| Revenue and billing | Import sales from Excel, record invoices and payments, and apply an existing receipt to an invoice. |

## Run locally

Requires Node.js **22.12 or later** and npm. Run these commands from the repository root.

```sh
npm ci
node -e "const key=()=>require('node:crypto').randomBytes(24).toString('hex');require('node:fs').writeFileSync('.env','MEMBER_KEY='+key()+'\nFOUNDER_KEY='+key()+'\n',{flag:'wx'})"
npm start
```

The key generation command creates `.env` once and refuses to overwrite an existing file. Open the local file and use its `MEMBER_KEY` to sign in as a member or `FOUNDER_KEY` to sign in as a founder. [Open the local dashboard](http://127.0.0.1:4173/).

| Variable | Purpose |
| --- | --- |
| `MEMBER_KEY` | Shared member sign-in key. |
| `FOUNDER_KEY` | Separate key for founder actions, including approvals, archiving, and financial reversals where supported. |
| `DATABASE_URL` | PostgreSQL connection URL. Optional for local development and required on Vercel. |
| `PORT` | Optional local port. Defaults to `4173`. |
| `HOST` | Optional local bind address. Defaults to `127.0.0.1`. |

With no database URL, the local server persists records in the ignored `.relay/` directory. Run one server per local data directory. Use a fresh directory or a separate database for testing.

## Import sales

1. Create the product in **Revenue**. Download **Template** to start with valid column headers.
2. Choose **Import Excel** and select a worksheet. Use Weekly, Monthly, or Cumulative to define the reporting period.
3. Preview the rows and totals before confirming. Preserve transaction IDs as text so leading zeros survive.

The standard template uses `Transaction ID`, `Product`, `Date`, and `Amount`. Use Excel dates or YYYY-MM-DD and numeric INR amounts with up to two decimal places. The importer also supports recognized paid sales registers. Repeated transactions with matching IDs, dates, and amounts are skipped within the same product. Conflicting dates or amounts block the batch. Apply an existing receipt to the invoice when the cash has already been recorded.

## Track social visibility

Open **Socials** and add a public Instagram, Facebook, or LinkedIn page link. Use **Log metrics** to enter numbers from that account’s native analytics for a 7-day or 30-day window. Leave unavailable metrics blank. Comparison cards use the latest earlier period of the same length that does not overlap. History lets you review and correct entries.

Relay stores page links and manually entered metrics. Adding a link does not connect the account or fetch its analytics.

## Build and test

```sh
npm run build
npm test
```

The build copies browser assets into `dist/`. The test suite uses an installed Google Chrome for browser checks and temporary data for API, migration, and billing checks. Tests do not require production credentials.

## Deploy

1. Import the repository into Vercel. Use the repository root and the build settings in `vercel.json`.
2. Configure `DATABASE_URL`, `MEMBER_KEY`, and `FOUNDER_KEY` in Vercel environment settings. Use independent credentials and a separate database or branch for previews. [Vercel environment variables](https://vercel.com/docs/environment-variables)
3. Deploy and verify both roles, persistence, and financial totals. Keep a database backup before upgrading an existing workspace.

The first authenticated request initializes the PostgreSQL schema. When upgrading a legacy workspace, Relay retains the source records and reconciles the migration within a transaction. Before rolling back an upgrade with new writes, preserve both sets of records and reconcile them. An earlier application version cannot represent newer project or billing changes.

## Security and data handling

- Treat role keys and database URLs as secrets. Keep them in local environment files or your hosting provider’s secret settings. Keep access keys, client mappings, real workbooks, logs, and database exports out of commits and public issues.
- Keep the identity mapping for generated codes outside Relay. Use codes in project notes and retain only the information needed for the workflow. Identifying details can still appear in free text.
- For internet-facing deployments, use HTTPS, long random role keys, and request throttling at the hosting layer. Enable deployment access controls where available. [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- Relay uses shared role keys. Rotate a key when access changes or disclosure is suspected. Where browser dictation is available, the browser’s speech service may process audio.
- Report suspected vulnerabilities or exposed data privately to the repository owner. Include a short impact summary and redacted reproduction details.
