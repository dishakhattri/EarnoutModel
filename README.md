# Earnout Model

Static browser app for modeling an earnout, yearly payout schedule, buyer cash flow, and debt coverage.

## Local Use

Open [index.html](/Users/zephyr/Documents/New%20project/index.html) in a browser.

The app stores your last-entered values in browser `localStorage`.

## Deploy To Vercel

This project is static, so no build step is required.

### Option 1: Vercel Dashboard

1. Push this folder to a GitHub repo.
2. In Vercel, click `Add New -> Project`.
3. Import the repo.
4. Leave the framework preset as `Other`.
5. Leave build command empty.
6. Leave output directory empty.
7. Deploy.

### Option 2: Vercel CLI

1. Install the CLI:
   `npm i -g vercel`
2. In this folder, run:
   `vercel`
3. For production deployment, run:
   `vercel --prod`

## Notes

- `vercel.json` is included for a simple static-site deployment.
- Saved model values are browser-specific and will not transfer between devices unless you add backend storage.
