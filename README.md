# Family Recipe Agent

Preserve your family's recipes before they're forgotten.

Each family member gets her own AI agent trained on her kitchen. You describe a dish from memory. The agent reconstructs the recipe.

Live demo: [familyrecipe.swapniltamse.com](https://familyrecipe.swapniltamse.com)

Built with Claude Code. Inspired by moms who never measured anything.

---

## How it works

The web app has no backend of its own. Recipe requests go from the browser to a lightweight server proxy (`/api/messages`), which adds your Anthropic API key and forwards to Claude. The key never touches the browser.

```
Browser (kitchen id + conversation) → /api/messages (builds the kitchen's prompt) → Anthropic API
```

The browser never sends a system prompt. The function looks up the kitchen in `api/_family-data.js`, builds the prompt in `api/_prompt.js`, and rejects anything else, so the endpoint cannot be used as a free general-purpose model proxy.

---

## Make your own version

A step-by-step guide lives at **[familyrecipe.swapniltamse.com/make-your-own](https://familyrecipe.swapniltamse.com/make-your-own)**. The short version is below.

Your copy runs on your own free Vercel account and your own Claude API key, so it costs the original site nothing, and your family's details stay in your own private repository.

## What you need

- A GitHub account, plus Git, Python 3.7+ and Node.js
- A free [Vercel](https://vercel.com) account
- A Claude API key from the [Claude Console](https://console.anthropic.com). Pay per use: one recipe measured 548 input and 469 output tokens, about $0.003 on Claude Haiku 4.5 (December 2026)

---

## Setup

**1. Make a private copy**

Click **Use this template → Create a new repository** on GitHub, choose **Private**, then clone your new repository. A private copy keeps your family's names and stories out of public view (a fork of a public repository cannot be private).

**2. Install PyYAML**
```bash
pip install pyyaml
```

**3. Fill in your family**

Copy `family-profile.example.yaml` to `family-profile.yaml` and edit it. The more detail you add per member, the more accurate the recipes.

Core fields: `name`, `skill_id`, `location`, `specialties`, `style`, `signature_dish`

Optional but high-impact fields:
- `story` — who this person is, what cooking means to them
- `tips` — techniques specific to their kitchen
- `avoid` — things they never do that generic recipes often suggest
- `substitutions` — how they handle missing ingredients
- `corrections` — what AI commonly gets wrong about their cooking (injected as explicit instructions into the system prompt)

`family-profile.yaml` is listed in `.gitignore` so the original family's file never lands in this public repository. In your private copy, delete that line so your profile is saved with the code.

**Make the page yours:** search `web/index.html` for `MAKE IT YOURS` and change each marked line (title, share tags, story line, footer, analytics). Replace `web/og.png` or remove its tags, and rewrite or delete `web/llms.txt` and `web/how-it-works.html`. Shared links and the share text adapt to your domain and your cooks on their own.

**4. Generate the web config**
```bash
python setup.py
```

This creates `web/family-data.js` (for the page) and `api/_family-data.js` (for the server) with your family's data, plus `CLAUDE.md` and skill files if you use Claude Code. Run it again whenever you edit the profile; `npm test` checks the two data files match.

**5. Add your API key**

The API key goes in your environment, not in any file that could be committed.

For local development:
```bash
export ANTHROPIC_API_KEY=sk-ant-...
npx vercel dev
```

Then open the local URL it prints (usually http://localhost:3000).

**6. Optional: override the model**

The server picks the model, so the browser cannot change it. Set the `ANTHROPIC_MODEL` environment variable (locally, or in Vercel → Settings → Environment Variables) to use a different Claude model. It defaults to Claude Haiku 4.5.

---

## Deploy to Vercel (recommended)

Vercel runs the `/api/messages` proxy automatically. No server setup needed.

1. Push your repo to GitHub
2. Import it at [vercel.com](https://vercel.com)
3. Add `ANTHROPIC_API_KEY` in Vercel → Settings → Environment Variables
4. Deploy

Your family URL is live. Share it with family members. No installs, no accounts.

The Vercel Hobby plan is free; when a site passes its monthly allowance, Vercel pauses it instead of billing ([Hobby plan](https://vercel.com/docs/plans/hobby)). Set a monthly spend limit in the Claude Console too, so a widely shared link can never run up your API bill.

---

## Cost and limits

Each recipe request costs roughly **$0.002–0.003** using Claude Haiku (the default model). That is about $0.05 per user if they use all 25 recipes in a day.

The demo at [familyrecipe.swapniltamse.com](https://familyrecipe.swapniltamse.com) is limited to **25 recipes per day** on each device to keep it free for everyone.
<img width="370" height="345" alt="bai2" src="https://github.com/user-attachments/assets/bd247aaf-4a61-48dd-88cb-4bb7a6ee86c5" />

When you build your own version, you control the limit. Set it in `web/app.js`:

```js
const DAILY_LIMIT = 25; // change to whatever suits your family
```

This count lives in the browser, so treat it as a courtesy limit. The server (`api/_validate.js`) builds the prompt itself from the kitchen id and caps input and output size; the spend cap below is the real backstop.

To protect against runaway costs, set a monthly spend cap in [Anthropic Console](https://console.anthropic.com) under Billing. A cap of $10–20/month is plenty for a family app.

---

## Features

- **Kitchen picker**: each family member gets her own card with cuisine tags
- **Memory input**: describe a dish, optionally add serving size and occasion
- **Recipe output**: formatted with ingredients, method, serving suggestions, and a personal tip from that kitchen
- **AI corrections**: tips, avoid, and corrections fields are injected into the system prompt — the AI is explicitly told what each cook never does and what generic recipes always get wrong
- **Follow-up chat**: adjust the recipe inline, swap ingredients, change quantities, simplify steps
- **Save as PDF**: browser print dialog, formatted for paper
- **Save as TXT**: plain text download
- **Dark mode**: persists across sessions
- **Share button**: Web Share API with clipboard fallback

---

## Using it with Claude Code

If you use Claude Code, the generated skills let you query recipes directly in your terminal:

```
/mom "rava thalipeeth, no spices, the way she makes it for breakfast"
```

---

## Privacy

Your family profile stays on your machine. Recipe queries go to Anthropic's API with your key. See [Anthropic's privacy policy](https://www.anthropic.com/privacy).

The API key is stored as an environment variable. It never touches the browser or git.

---

## Security

- API key is injected server-side (`/api/messages` proxy). Never sent to the browser.
- All AI-generated HTML is sanitised with [DOMPurify](https://github.com/cure53/DOMPurify) before DOM injection.
- CDN scripts are pinned to specific versions with SRI integrity hashes.
