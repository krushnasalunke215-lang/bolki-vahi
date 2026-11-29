# बोलकी वही · Bolki Vahi

**A bachat gat meeting book that listens and reads itself back.**

**Try it:** https://krushnasalunke215-lang.github.io/bolki-vahi/ (Chrome or Edge, allow the microphone) · **Run it:** `docker compose up --build`, then open http://localhost:8080

Women's self-help groups (bachat gats) keep their money in a handwritten notebook that most members cannot read. In my two grandmothers' village groups in Maharashtra, one member writes for everyone. The rest hand over their savings and trust a book they can't check.

Bolki Vahi runs the meeting by voice on one shared phone, in **Marathi and 10 more Indian languages**: Hindi, English, Bengali, Tamil, Telugu, Kannada, Gujarati, Malayalam, Punjabi and Odia. Pick the language from the 🌐 menu on the home screen. Each language has its own demo group.

1. The writer says **"बैठक सुरू करा"** (start the meeting).
2. Attendance: the app calls each name, and the member says **"हजर"**.
3. Savings: **"सुनीताताई, आजची बचत किती?"** → **"दोनशे"** → **"बचत दोनशे रुपये. बरोबर?"** → **"हो"**. Nothing is saved without her own "हो".
4. Loan repayments: the app tells her what she owes and the interest due, then splits the payment into interest and principal.
5. New loans: **"मीना जाधव, पाच हजार"** → the leader says **"मंजूर"**. The app refuses a loan larger than the group's cash.
6. Cash check: the writer counts today's cash. The app compares it with the book.
7. Read-back: the whole group hears the totals. Any member says her name to hear her own savings and loan balance.
8. The Marathi summary goes on WhatsApp, and a printable register page matches the paper format.

India has **90.9 lakh women's SHGs with 10.05 crore members** (DAY-NRLM, Dec 2025). "Up-to-date books of accounts" is one of the five rules used to grade SHGs for bank loans (Lok Sabha unstarred question 4622, 2019).

## Screens

| Home | Listening | Read-back | Meeting done |
|---|---|---|---|
| ![Home](docs/screens/mr_1_home.jpg) | ![Listening](docs/screens/mr_2_listening.jpg) | ![Read-back](docs/screens/mr_3_speaking.jpg) | ![Summary](docs/screens/mr_4_summary.jpg) |

The orb shows what the app is doing: orange to talk, green while it listens, blue while it speaks (with a caption of what it says). The heard words appear above it, with what the app understood (→ ₹200). The row of circles is the meeting circle: who has paid ✓, who is absent, and who is next.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:8080** in **Chrome or Edge**, then allow the microphone. No API keys are needed. The app opens with a demo group of 12 members and three past meetings.

- **No microphone?** Type what was said in the box under the mic, or use the ✓ / ✗ buttons and the number keypad. Every step works without voice.
- **Speech recognition** uses the browser's own engine (Web Speech API, `mr-IN`, with a Hindi retry for numbers). It needs an internet connection. When it's unavailable, the app switches to the keypad.
- **Voice:** the browser's Marathi voice if it has one (Android Chrome and Edge do), otherwise Hindi.
- **Optional, better Indian-language speech:** add a Sarvam API key, either in the app's Settings (saved only on that phone, and never sent to our server or put in backups) or as `SARVAM_API_KEY` on the server (see `.env.example`). The app then uses Sarvam speech-to-text (`saaras:v4`) and text-to-speech (`bulbul:v3`) in the chosen language. If Sarvam fails, it falls back to the browser. Without a key, Settings shows "key not set" and everything still works.

## Languages

| Language | Spoken meeting | Screens | Checked by |
|---|---|---|---|
| मराठी Marathi | ✓ | full | automated tests; tried by my grandmother (a bachat gat member who can't read or write) over a video call |
| हिन्दी Hindi, English | ✓ | full | automated tests |
| Bengali, Tamil, Telugu, Kannada, Gujarati, Malayalam, Punjabi, Odia | ✓ | meeting and home screens; other screens in English | automated tests; translations are machine-drafted and need a native speaker's review |

The tests run a full 12-member meeting in every language (`tools/e2e_cdp.py`) and check that every spoken line exists and that the app understands its own suggested answers (`test/i18n.test.js`).

Without Docker: `node server.js` (Node 20+). Tests: `npm test`.

## How it handles noise, accents and mixed languages

- It never listens while it is speaking, and every amount is read back and confirmed.
- Listening stops as soon as a usable answer is heard ("दोनशे", "हो", "हजर"), instead of waiting for the speech engine to decide the person has finished. A short beep tells members when to speak.
- Amounts are understood as digits in all 11 languages and their scripts (২০০, ௨௦௦, ૨૫૦…), and in words in Marathi, Hindi and English, plus simple number words in the other languages: `दोनशे`, `साडेतीनशे` (350), `पावणेदोनशे` (175), `दीड हजार` (1,500), `ढाई सौ` (250), `two fifty`, `₹२००`. There are 72 test phrases in `test/numbers.test.js`.
- Names are matched by sound, so `सुनिता` finds सुनीता, `मीनाताईंना` finds मीना, and the honorific `सौ.` is ignored. When two names are close, it asks "सुनीता पाटील का?"
- If a member says nothing, the app asks once more. If it still can't understand an answer, it opens a large keypad for the writer.
- An unusual amount (more than 5× her usual saving, or over ₹10,000) gets an extra "खात्री आहे का?" before it is saved.
- Each confirmed entry is saved on the phone at once. If the phone switches off, the meeting resumes at the same member.

## Project layout

| Path | What it is |
|---|---|
| `public/js/numbers.js` | Spoken amounts → rupees, and rupees → Marathi words |
| `public/js/intents.js` | Yes/no, present/absent, commands (पुढे, मागे, पुन्हा सांगा, थांबा) and name matching |
| `public/js/ledger.js` | The book: balances, interest, cash in hand, the five SHG rules, summaries |
| `public/js/flow.js` | The meeting, step by step |
| `public/js/speech.js` | Browser speech, or Sarvam through the server |
| `public/js/store.js` | Saves on the phone first, then syncs to the server |
| `public/js/app.js` | Screens |
| `server.js` | Static files, `/api/state`, optional Sarvam proxy. No dependencies |
| `test/` | Unit tests (`node --test`) |
| `tools/e2e_cdp.py` | Runs a whole meeting in a hidden browser and takes screenshots |

## Limits

- It's a prototype of one core flow. It isn't connected to LokOS or bank systems.
- Browser speech recognition needs internet and works best in Chrome or Edge.
- Fines and bank deposits are not modelled yet. Interest is simple monthly interest on what a member still owes.

MIT License.
