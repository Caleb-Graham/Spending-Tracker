# Spending Tracker

## Local development

Run these commands from `spending-tracker-react` using Node.js 24.

```sh
npm ci
npx vercel dev --listen localhost:3000
```

Vercel Dev serves the receipt and transaction API routes alongside the Vite app. Use an isolated Neon database and private Blob store for write testing.

## Real Estate release

- Configure `DATABASE_URL` and `VITE_DATA_API_URL` for the same Neon database within each environment. Private receipt operations also need `BLOB_READ_WRITE_TOKEN` and the Hexclave server configuration.
- For a fresh database, apply the [base schema](spending-tracker-react/database/migrations/real-estate.up.sql). Then apply the [recurrence and receipt cleanup upgrade](spending-tracker-react/database/migrations/real-estate-recurring.up.sql) and refresh the Neon Data API schema cache. For a database with the base schema already installed, start with the upgrade. Due repeats post when Real Estate loads.
- If bringing over TurboTenant history, run the one-time import separately from the app deployment. The local importer, manifest, source workbooks, and receipts stay outside Git. Dry-run the import, select the importing user explicitly when the account has multiple active members, and reconcile counts, totals, and receipt availability afterward.
- Before release, verify sign-in, imported totals, CSV export, and transaction and receipt create, read, update, and delete on an isolated preview.
