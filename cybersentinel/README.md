<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/1ea006ae-2535-4fc9-8997-e53b6489d4e7

## Run Locally

**Prerequisites:** Node.js 22.18 or newer (24 recommended)

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` and/or `GROQ_API_KEY` (Gemini is tried first, Groq is the automatic fallback)
3. Run the app: `npm run dev`, then open http://localhost:3000

## Deploy

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for step-by-step deployment on Render (backend) and Vercel (frontend).
