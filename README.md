<div align="center">
  <img src="public/trace-ai-logo.png" alt="Trace AI Logo" height="44" />

  <h3>Verifiable Document Intelligence Workspace</h3>

  <p>
    A split-screen, sources-only AI workspace where every generated claim links directly to the exact highlighted paragraph in your PDF — and cleanly says <em>"Not found in your documents"</em> instead of guessing.
  </p>

  <p>
    <a href="https://trace-ai-workspace.netlify.app">
      <img src="https://img.shields.io/badge/Live_Demo-trace--ai--workspace.netlify.app-6B45FF?style=for-the-badge&logo=netlify&logoColor=white" alt="Live Demo" />
    </a>
    <a href="https://github.com/QuantamRam/trace-ai">
      <img src="https://img.shields.io/badge/License-MIT-111827?style=for-the-badge" alt="MIT License" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5" />
    <img src="https://img.shields.io/badge/PDF.js-5-EC1C24?style=flat-square" alt="PDF.js" />
    <img src="https://img.shields.io/badge/Retrieval-BM25_%2B_Dense_Vectors-6B45FF?style=flat-square" alt="Hybrid Retrieval" />
  </p>

  <br />

  <a href="https://trace-ai-workspace.netlify.app">
    <img src="docs/screenshots/01-workspace-citations.png" alt="Trace AI Split-Screen Workspace with Inline Citation Highlighting" width="100%" />
  </a>
</div>

---

## Why Trace AI?

Knowledge workers reviewing 50–200 page contracts, security policies, or research papers face an uncomfortable choice: **Ctrl+F misses meaning**, while **generic LLM chatbots invent clauses with zero proof**.

**Trace AI** makes trust structural rather than prompt-hoped:
- Every factual sentence ends with a clickable **`[Doc X • p.Y]`** badge validated against retrieved source passages.
- Clicking any badge jumps the side-by-side PDF viewer to the exact page (`12–20 ms`) with a soft yellow/indigo highlight.
- When retrieval evidence falls below the confidence gate (`τ < 0.72`), generation is **deterministically bypassed** and replaced with a *"Not found in your documents"* recovery card.
- All document text is escaped inside `<document_context>` delimiters to neutralize hidden prompt-injection directives.

---

## Product Tour

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/02-empty-state.png" alt="Trace AI Empty State Hero" />
      <br /><strong>Calm SaaS Entry &amp; Prompt Starters</strong><br />
      <sub>Conversation tabs, ⌘K search, account menu, glowing composer, and Sources-only safeguard.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/03-abstention-guardrail.png" alt="Deterministic Abstention Guardrail" />
      <br /><strong>Deterministic "Not Found" Refusal</strong><br />
      <sub>Skips answer generation on weak evidence instead of hallucinating, with one-click recovery.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/04-documents-library.png" alt="Document Library" />
      <br /><strong>Document Corpus &amp; Smart Ingestion</strong><br />
      <sub>Drag-and-drop up to 5 PDFs (25 MB max), filter pills, active toggles, and encrypted/scanned checks.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/05-insights-quality.png" alt="Insights and Quality Checks" />
      <br /><strong>Insights &amp; 30-Q&amp;A Quality Check</strong><br />
      <sub>Live Source Verification Rate plus an automated 30-question quality audit across all 3 sample PDFs.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/06-dark-mode-workspace.png" alt="Dark Mode Split-Screen Workspace" width="90%" />
      <br /><strong>Full Light &amp; Dark Theme Parity</strong><br />
      <sub>Design tokens adapted from Figma with <code>multiply</code> highlight blending so PDF text stays razor-sharp in both modes.</sub>
    </td>
  </tr>
</table>

---

## Key Highlights & PRD Coverage

| Feature | Priority | What It Does |
| :--- | :---: | :--- |
| **F1 · Multi-Document Ingestion** | `P0` | Drag-and-drop up to 5 PDFs (25 MB each), real-time progress bar, active/paused toggles, 512-token semantic chunking with 15% overlap, and automatic rejection of password-protected or scanned image-only PDFs (OCR excluded in v1). |
| **F2 · Hybrid Semantic + Keyword Search** | `P0` | Combines Okapi BM25 (`k1 = 1.5`, `b = 0.75`) with exact clause boosts (`Section 4.2`, `SLA`) and dense vector cosine similarity (`α = 0.65`) to retrieve the top-5 passages. Filter queries to **All files** or **Selected file**. |
| **F3 · Sentence-Level Inline Citations** | `P0` | System prompt and post-processing parser enforce a validated `[Doc X • p.Y]` badge on every declarative sentence. Hovering opens a snippet preview tooltip. |
| **F4 · Split-Screen Viewer & Auto-Highlight** | `P0` | Resizable `55% / 45%` layout with live `pdfjs-dist` canvas rendering, auto-fit width scaling, `PDF` / `Text` / `Passages` tabs, find-in-file, and `< 300 ms` click-to-highlight. |
| **F5 · Deterministic Abstention Gate** | `P0` | Bypasses LLM generation whenever top-1 cosine similarity `< 0.72` and renders a structured fallback card with **Search all files** and **Edit question** actions. |
| **F6 · Export Verified Brief** | `P1` | One-click export compiles the Q&A thread, citation click count, and numbered verbatim source quotes into **Markdown (`.md`)** or a styled **PDF (`.pdf`)** generated via `pdf-lib`. |
| **UX+ · Modern SaaS Shell** | `P1` | `⌘K` Quick Search (including in-PDF text matches), conversation tabs, editable profile card, Light/Dark themes, and smooth reduced-motion-safe animations. |

---

## Evaluation Snapshot (30-Q&A Golden Dataset)

Measured via `npm run eval` against the built-in 38-page, 3-PDF corpus (`NovaCloud Master SaaS Agreement`, `VertexOps Security & Compliance Policy`, and `Verifiable RAG Benchmark Paper`):

| Metric | PRD Target | Measured (v1.0) | Notes |
| :--- | :---: | :---: | :--- |
| **Groundedness / Faithfulness** | `100%` | **`100.0%`** | 0 uncited declarative claims |
| **Abstention Accuracy** *(10 out-of-scope Qs)* | `> 95%` | **`100.0%`** | All 10 OOS scores `0.273 – 0.580` (vs `τ = 0.72`) |
| **Retrieval Recall@5** *(20 grounded Qs)* | `> 90%` | **`100.0%`** | Right doc & exact page found in top-5 |
| **Valid Answer Coverage** | `≥ 90%` | **`90.0%`** | 2 borderline paraphrases (`0.660`, `0.719`) flagged for v2 embeddings |
| **PDF Jump-to-Highlight Latency** | `< 300 ms` | **`12–20 ms`** | Measured in desktop Chrome (1440×900) |
| **Password & Scanned PDF Rejection** | `100%` | **`2 / 2 PASS`** | Clean user-facing error states |

> **Transparency Note:** By default, Trace AI runs a deterministic, zero-cost **closed-book local engine** (`local-384` dense vectors + Okapi BM25 + extractive synthesis) so anyone can test the live Netlify demo immediately without an API key or cold-start failure. Plugging an **OpenAI**, **Anthropic**, or **Google Gemini** key into **Settings → AI Connection** (or `.env` on the Express server) switches generation to live LLM streaming.

---

## Architecture

```mermaid
flowchart LR
  A["PDF Upload (Max 5, 25 MB)"] --> B["Validation (Password / Scanned Check)"]
  B -->|Reject| E["Actionable Error Notice"]
  B -->|Valid Text PDF| C["Header/Footer Strip + 512-Token Chunker (15% Overlap)"]
  C --> D["Dual Index: Okapi BM25 + Dense Vectors"]
  Q["User Query + Scope"] --> F["Hybrid Search (0.65 Dense + 0.35 BM25)"]
  D --> F
  F --> G{"Top-1 Cosine >= 0.72?"}
  G -->|No| H["Bypass LLM: 'Not found' Card + Recovery"]
  G -->|Yes| I["XML Delimiter Shield (<document_context>)"]
  I --> J["Local Extractive or OpenAI / Anthropic / Gemini"]
  J --> K["Sentence Citation Enforcer ([Doc X • p.Y])"]
  K --> L["55% Chat / 45% PDF Highlight Viewer"]
```

### Dual Deployment Mode
- **Live Demo (Netlify Static + In-Browser Engine):** Pre-generated sample PDFs are served from the CDN (`/samples/*.pdf`), paired with a pre-indexed seed corpus (`/seed-corpus.json`). Uploaded PDFs are parsed directly inside the browser with `pdfjs-dist` — zero cold starts, zero server upload limits, and private user PDFs never leave the browser.
- **Self-Hosted Full-Stack (`Express 5`):** Running `npm run dev` or `npm start` activates the full Node/Express REST + SSE backend (`server/`) with server-side `.env` API keys and disk-persisted state.

---

## Quick Start (Local)

```bash
git clone https://github.com/QuantamRam/trace-ai.git
cd trace-ai
npm install

# Run full-stack dev mode (Express API :3001 + Vite UI :5173)
npm run dev

# Or run the 30-Q&A Golden Dataset eval suite + PDF rejection tests
npm run eval

# Build for production (Netlify static bundle or full-stack server)
npm run build:netlify
npm run build
```

### Optional: Connect Live LLM API Keys
- **Server-side (local/self-hosted):** Copy `.env.example` to `.env` and set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`.
- **Live Netlify demo (BYOK):** Open **Settings → AI Connection** and paste a session-only key (kept purely in browser memory, never persisted).

---

## Project Structure

```text
trace-ai/
├── docs/screenshots/          # High-DPI README product screenshots
├── public/
│   ├── samples/               # 3 multi-page PDFs (38 total pages) generated for instant demo
│   ├── seed-corpus.json       # Pre-indexed static seed built by build:netlify
│   └── trace-ai-logo.png      # Brand wordmark
├── scripts/
│   ├── build-static-seed.ts   # Generates sample PDFs + static seed corpus for Netlify
│   └── verify-eval.ts         # CLI runner for the 30-Q&A eval & PDF rejection tests
├── server/
│   ├── embeddings.ts          # OpenAI/Gemini embeddings + local-384 dense vector engine
│   ├── evalDataset.ts         # 30-question Golden Dataset & benchmark runner
│   ├── exportBrief.ts         # Markdown & pdf-lib styled PDF brief generator
│   ├── index.ts               # Express 5 REST + SSE streaming backend
│   ├── llm.ts                 # XML prompt-injection shield, streaming & citation enforcer
│   ├── pdfParser.ts           # pdfjs-dist extraction, encryption/OCR check & 512-tok chunker
│   ├── retriever.ts           # Okapi BM25 + dense cosine hybrid fusion
│   ├── samplePdfs.ts          # Multi-page legal, security & research PDF generator
│   └── store.ts               # Local JSON workspace persistence
├── src/
│   ├── components/            # Modular React 19 SaaS UI (Chat, Viewer, Docs, Insights, Settings, ⌘K)
│   ├── styles/                # Figma-derived Light/Dark tokens, app layout & motion CSS
│   ├── api.ts                 # Auto-detecting Express / in-browser engine adapter
│   └── browserEngine.ts       # Zero-cold-start browser RAG + PDF ingestion engine for Netlify
├── netlify.toml               # Netlify build & SPA routing config
└── LICENSE                    # MIT
```

---

## Production Roadmap (v2)

- **Multi-tenant Persistence & Auth:** PostgreSQL + `pgvector` (HNSW + BM25 index), S3/R2 object storage, and workspace auth (`org_id` isolation).
- **Semantic Embeddings & Structured Claims:** Async ingestion queue (`text-embedding-3-small`), threshold recalibration on 100+ real messy PDFs, structured JSON claim-to-chunk schemas, and NLI entailment verification.
- **Word-Level PDF Highlighting & Scale:** `pdfjs-dist` TextLayer bounding-box rects, virtualized page rendering for 200+ page files, and optional async OCR pipeline.
- **Observability & CI:** OpenTelemetry / Langfuse tracing, Zod validation, rate limiting, and Playwright E2E + eval CI gates.

---

## One-Click Deploy

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/QuantamRam/trace-ai)

---

## License

MIT © 2026 [Ram Chandar](https://github.com/QuantamRam)
