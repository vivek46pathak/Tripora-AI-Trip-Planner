# Tripora — AI Travel Planner

A React + TypeScript + Vite travel-planning website based on your Tripora project direction. This package is a replacement frontend plus a small private Node API for Gemini. The UI includes a responsive landing page, trip preferences form, AI itinerary results, budget breakdown, stay ideas, local tips, Google Maps search links, saved trips (local browser storage), and itinerary export as a text file.

## Project structure

- `frontend/` — React + TypeScript website
- `backend/` — Express API; keeps the Gemini API key off the browser

## Run on macOS

Open two VS Code terminals.

### Terminal 1 — backend

```bash
cd backend
npm install
cp .env.example .env
```

Open `backend/.env`, add a **new** Gemini API key from Google AI Studio, then run:

```bash
npm run dev
```

### Terminal 2 — frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open the localhost URL printed by Vite (normally `http://localhost:5173`).

## Important security note

The source ZIP supplied for adaptation contained Google AI and Google Maps API keys directly in browser-side source code. Treat those keys as exposed: revoke/rotate them in the relevant Google consoles and do not reuse them. This updated project does not include those keys. The Gemini key belongs only in `backend/.env`, which must never be committed to GitHub. Restrict any Google Maps/Places key by API and website origin if you add Maps autocomplete later.

## Current implementation boundaries

- AI itinerary generation is real when the backend has a valid Gemini key.
- Saved trips are stored in the current browser's `localStorage`; they are not synced across devices and there is no account login yet.
- Map links open Google Maps search for a place; the website does not yet show an embedded interactive route map.
- Stay options, costs, and itinerary suggestions are AI-generated estimates, not live hotel inventory, booking availability, or verified prices.
- For production, add authentication, server-side database storage, API rate limits, request validation, logging, and deployment secrets. Firebase can be added after the first working version.
