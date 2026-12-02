# Noctis — Admin Panel

Next.js admin for the Noctis store: login with roles (Owner, Manager, Accountant, Staff), team management,
and forgot / reset / change password. Later phases add catalog, inventory, orders, customers, discounts,
expenses and reports.

- **Stack:** Next.js 16, React 19, Tailwind 4, TanStack Query + Table + Virtual, react-hook-form (Controller) + zod,
  zustand, lucide icons.
- **Backend:** [ecommerce-laptop-backend](https://github.com/rumanmushtaq/ecommerce-laptop-backend). The admin calls
  `/api/*`, which `next.config.ts` rewrites to `API_URL`, so auth cookies stay first-party.
- **Store:** [ecommerce-laptop](https://github.com/rumanmushtaq/ecommerce-laptop).

## Run locally

```bash
cp .env.example .env.local   # API_URL=http://127.0.0.1:4000
npm install
npm run dev                  # http://localhost:5200 (backend must be running)
```

## Tests

```bash
npx playwright test          # starts the built backend from ../noctis-api on :4100 and this app on :5210
```

## Shared code

`src/shared` (roles, permissions, money helpers, zod schemas) is the same folder as `src/shared` in the backend
and store repos. Change all three together.
