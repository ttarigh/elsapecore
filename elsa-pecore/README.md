# Elsa Pecore

Minimal static site with a hidden seafood boil tower-stacking game (tap or click 5 times fast on the landing page to unlock it).

No build step or dependencies required — pure HTML, CSS, and Canvas.

## Push to GitHub

```bash
cd ~/Projects/elsa-pecore
git add .
git commit -m "Initial Elsa Pecore site"
git remote add origin git@github.com:<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

## Deploy on Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Keep the default **Other** framework preset (no build command, output directory `.`).
3. Click **Deploy**. Every push to `main` will auto-redeploy.

## Local Preview

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
