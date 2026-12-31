# Spending Tracker

## Local development

Run from the repository root with Node.js 24 and the Vercel CLI. Link the repository root to the existing Vercel project on first setup. Its configured Root Directory already includes `spending-tracker-react`.

```sh
npm ci --prefix spending-tracker-react
node --env-file=spending-tracker-react/.env "$(command -v vercel)" dev --listen localhost:3000
```

Vercel Dev serves the receipt and transaction API routes alongside the Vite app. Plain Vite only serves the UI. If multiple pages report a password failure for `authenticator`, check that the Neon branch still exists and both local database URLs refer to its current endpoint. Use an isolated Neon database and private Blob store for write testing.

## Real Estate release

- Configure `DATABASE_URL` and `VITE_DATA_API_URL` for the same Neon database within each environment. Private receipt operations also need `BLOB_READ_WRITE_TOKEN` and the Hexclave server configuration.
- For a fresh database, apply the [base schema](spending-tracker-react/database/migrations/real-estate.up.sql). Then apply the [recurrence and receipt cleanup upgrade](spending-tracker-react/database/migrations/real-estate-recurring.up.sql) and refresh the Neon Data API schema cache. For a database with the base schema already installed, start with the upgrade. Due repeats post when Real Estate loads.
- If bringing over TurboTenant history, run the one-time import separately from the app deployment. The local importer, manifest, source workbooks, and receipts stay outside Git. Dry-run the import, select the importing user explicitly when the account has multiple active members, and reconcile counts, totals, and receipt availability afterward.
- Before release, verify sign-in, imported totals, CSV export, and transaction and receipt create, read, update, and delete on an isolated preview.

## HSA Receipts

Open Tools → HSA Receipts at `/hsa`. With VITE_HSA_API unset, Vite development uses browser IndexedDB per signed-in user for sample data. Clearing site data deletes this preview. Preview records never sync to the server.

For persistent storage, apply [the HSA migration](spending-tracker-react/database/migrations/hsa.up.sql) to an isolated database first. Use the existing Hexclave server configuration and matching Neon URLs with the table owner as the server role. Run Vercel Dev with `VITE_HSA_API=true` to test the API locally. Production builds always use the API. Verify access with two distinct users, including download and deletion, before release.

Records are personal to the signed-in user. Set the server-side `BLOB_READ_WRITE_TOKEN` for the matching private store. HSA uses the `hsa/` prefix with random file IDs for receipts and reimbursement proof (PDF, JPEG or PNG, 3 MB combined per expense). Neon stores file references, names and sizes. Back up both stores. Verify that replacement and deletion remove old files and check function logs for cleanup failures.
