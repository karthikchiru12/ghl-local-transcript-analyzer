# GHL Transcript Analyzer

A thin Manifest V3 extension that reads Voice AI, Conversations AI, and Agent Logs conversations and analyzes them locally in Chrome. Granite 4.0 350M is the default model; Qwen3.5 0.8B is optional. It uses TypeScript and browser DOM APIs, with no React and no backend.

## Install

Run:

```bash
npm install
npm run build
```

Then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select this repository's `dist` directory.

Open a supported call or conversation page, wait for its data to load, then click **Analyze log** at the bottom-right.

## White Labels And API Host

The observer runs on HTTP and HTTPS pages because GHL installations may use arbitrary white-label hostnames. It detects relevant requests by their API paths instead of requiring a specific hostname.

The API origin is inferred from observed Agent Logs, Voice AI, or Conversation AI requests. If no request has been observed, the configured API base URL is used. Its default is:

```text
https://services.leadconnectorhq.com
```

Set the fallback base URL from the extension popup.

## Local Models

Choose the local model from the extension popup:

- Granite 4.0 350M, default
- Qwen3.5 0.8B, optional

Model files are downloaded from Hugging Face on first use and cached by Chrome. Switching models disposes the active runtime before loading the selected model.

## Prompts

The extension starts with one JSON conversation-metrics prompt. Use the popup to add, edit, copy, enable, disable, or delete prompts.

The local model receives no system prompt and does not receive the GHL agent prompt. Input uses this structure:

```text
# Task Instructions
<selected prompt>

# Conversation to analyze
<conversation turns>
```

## Privacy

For Agent Logs, a page-world observer captures the already-authorized interactions response and passes only that response to the extension. It does not store authentication tokens. Transcript analysis runs locally. Transcripts, prompts, requests, and generated results are not sent to an external AI service.

## Verification

```bash
npm run lint
npm run test
npm run build
```
