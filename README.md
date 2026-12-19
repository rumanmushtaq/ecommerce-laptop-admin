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
cp .env.example .env.local   # API_URL=http://127.0.0.1:4000, STORE_URL=http://127.0.0.1:5188 (product photos)
npm install
npm run dev                  # http://localhost:5200 (backend must be running)
npm run typecheck            # strict check, including unused code
```

## Tests

```bash
npx playwright test          # starts the built backend from ../ecommerce-laptop-backend on :4100 and this app on :5210
                             # (run npm run build there first; E2E_API_DIR=/path/to/backend to use another checkout)
```

## Shared code

`src/shared` (roles, permissions, money helpers, zod schemas) is the same folder as `src/shared` in the backend
and store repos. Change all three together.
