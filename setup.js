#!/usr/bin/env node
// ═══════════════════════════════════════════════
//  Setup Script — Run once to configure everything
//  Usage: node setup.js <your-worker-url>
// ═══════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const workerUrl = process.argv[2];

if (!workerUrl) {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║  IronForge Chatbot — Setup                              ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  Step 1: Deploy the Cloudflare Worker                    ║
║  ─────────────────────────────────────                   ║
║  1. Install Wrangler CLI:                                ║
║     npm install -g wrangler                              ║
║                                                          ║
║  2. Login to Cloudflare:                                 ║
║     wrangler login                                       ║
║                                                          ║
║  3. Deploy the worker:                                   ║
║     cd worker/                                           ║
║     wrangler deploy                                      ║
║                                                          ║
║  4. Set your OpenAI API key as a secret:                 ║
║     wrangler secret put OPENAI_API_KEY                   ║
║     (paste your key when prompted)                       ║
║                                                          ║
║  5. Get your worker URL:                                 ║
║     wrangler url                                         ║
║     It will be like:                                     ║
║     https://ironforge-llm-proxy.<your-subdomain>.workers.dev ║
║                                                          ║
║  Step 2: Run this setup script                           ║
║  ─────────────────────────────────                       ║
║     node setup.js <your-worker-url>                      ║
║                                                          ║
║  Step 3: Deploy to GitHub Pages                          ║
║  ────────────────────────────────                        ║
║     git add -A && git commit -m "deploy" && git push     ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
`);
    process.exit(1);
}

// Update app.js with the worker URL
const appPath = path.join(__dirname, 'app.js');
let appContent = fs.readFileSync(appPath, 'utf-8');
appContent = appContent.replace(
    /LLM_PROXY_URL:\s*['"][^'"]*['"]/,
    `LLLM_PROXY_URL: '${workerUrl}'`
);
fs.writeFileSync(appPath, appContent);
console.log('[Setup] Updated app.js with worker URL:', workerUrl);

console.log(`
╔══════════════════════════════════════════════════════════╗
║  Setup complete!                                         ║
║                                                          ║
║  Next steps:                                             ║
║  1. git add -A                                           ║
║  2. git commit -m "configure llm proxy"                  ║
║  3. git push                                             ║
║                                                          ║
║  GitHub Pages will deploy automatically.                 ║
║  Your chatbot will be live in ~2 minutes.                ║
╚══════════════════════════════════════════════════════════╝
`);
