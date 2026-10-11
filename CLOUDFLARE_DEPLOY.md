# Deploying Invenio to Cloudflare 🚀

This repository is fully optimized to run on **Cloudflare**! The backend routing is decoupled from Node.js dependencies, meaning it is 100% compatible with the Cloudflare V8 runtime environment.

You have **two main options** for deployment depending on your architecture preference:

---

## 🌟 Option 1: Unified Cloudflare Pages (Frontend + Backend) — **RECOMMENDED**

This is the easiest, zero-config setup. Both your React frontend (Vite) and your serverless scraper/provider APIs (`/api/*`) are deployed in a **single Cloudflare Pages project**. Cloudflare Pages will serve your frontend assets and automatically host the backend APIs via **Pages Functions** without CORS issues or separate domain configuration.

### Step-by-Step Setup:

1. **Push your code to GitHub/GitLab**.
2. **Log into the Cloudflare Dashboard** and go to **Workers & Pages** -> **Pages** -> **Connect to Git**.
3. Choose your repository and select the following build settings:
   - **Framework Preset**: `Vite` (or `None`)
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Under **Environment variables (advanced)**, add any variables you want (such as TMDB keys, if needed by your providers).
5. Click **Save and Deploy**.

> 🎉 **That's it!** Cloudflare Pages will build the React SPA, detect the `/functions` directory we created, and spin up serverless API endpoints at `/api/*` on your site's domain.

---

## ⚡ Option 2: Standalone Cloudflare Worker (Separate Backend)

If you prefer to keep your frontend and backend fully decoupled (for example, hosting your API on `api.yourdomain.com` to be consumed by multiple apps), you can deploy the backend as a standard Cloudflare Worker using Wrangler.

### Step-by-Step Setup:

#### 1. Define your Worker configuration
Create a `wrangler.toml` in your project root with the following content:

```toml
name = "invenio-api"
main = "src/worker-cloudflare-entry.ts"
compatibility_date = "2024-03-01"

[vars]
# Add environment variables here if needed
# MY_API_KEY = "example"
```

#### 2. Create the entry point file
Create a file named `/src/worker-cloudflare-entry.ts`:

```typescript
import { CloudflareRouter } from './worker/cloudflare-adapter';
import { registerWorkerRoutes } from './worker/index';

const router = new CloudflareRouter();
registerWorkerRoutes(router as any);

export default {
  async fetch(request: Request, env: any, ctx: any): Promise<Response> {
    return router.handle(request);
  }
};
```

#### 3. Deploy the Worker
Run the following commands in your local shell:

```bash
# Log in to your Cloudflare account
npx wrangler login

# Deploy your Worker
npx wrangler deploy
```

#### 4. Deploy your Frontend
Go to the Cloudflare Pages dashboard, link your Git repository, set the build output to `dist`, but change the frontend API calls to point to your new Worker URL (e.g., set `VITE_API_URL` to `https://invenio-api.yourname.workers.dev`).

---

## 🔧 Local Offline Testing

Before deploying, you can run and test the Cloudflare worker logic locally on your machine using Cloudflare's **Wrangler CLI**:

```bash
# Test the Pages Function locally
npx wrangler pages dev dist --port 3000

# Or test the standalone worker locally
npx wrangler dev src/worker-cloudflare-entry.ts
```
