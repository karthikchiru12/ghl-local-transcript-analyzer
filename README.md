# GHL Transcript Analyzer

A thin Manifest V3 extension that reads shared Voice AI and Conversations AI Agent Logs and runs private transcript analysis in Chrome with Granite 4.0 350M. It uses TypeScript and browser DOM APIs, with no React and no backend.

## Install

Run:

```bash
npm install
npm run build
```

Then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select this repository's `dist` directory.

Open a call at a route shaped like:

```text
https://<your-white-label-host>/v2/location/<locationId>/ai-agents/agent-logs/log/<callId>
```

Wait for the log to load, then click **Analyze log** at the bottom-right of the page.

## Voice AI And Conversations AI

Both channels use the same Agent Logs route. The extension captures the already-authorized interactions response from:

```text
GET https://services.leadconnectorhq.com/agent-logs/logs/<callId>/interactions?locationId=<locationId>&page=1&limit=50
```

The page route is also parsed directly, so analysis still works when the request completed before the extension service worker observed it.

White-labelled GHL installations can use arbitrary HTTPS hostnames. Chrome therefore shows a broad page-access permission. The content script performs no work beyond route detection unless the URL matches the GHL Agent Logs route.

## Prompts

Click the extension icon to add, edit, copy, enable, disable, or delete analysis prompts. Enabled prompts appear in the side panel. Prompt settings are the only conversation-related values saved in `chrome.storage.local`.

## Privacy

For Agent Logs, a page-world observer captures the already-authorized interactions response and passes only that response to the extension. It does not read or store an authentication token for this route. Transcript analysis runs locally; model files are downloaded from Hugging Face and cached by the browser. Transcripts, GHL prompts, requests, and generated results are not sent to an external AI service.

## Verification

```bash
npm run lint
npm run test
npm run build
```
