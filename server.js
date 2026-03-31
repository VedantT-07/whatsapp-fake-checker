require('dotenv').config();
const express = require('express');
const session = require('express-session');
const app = express();

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));

// ── Session (stores chat history) ───────────────────────────────────────────
app.use(session({
    secret: 'whatscheck-secret',
    resave: false,
    saveUninitialized: true
}));

// ── Gemini AI Analysis (Free Tier) ─────────────────────────────────────────
async function analyzeWithGemini(message) {
    const prompt = `You are an expert fake-message and misinformation detector specialising in WhatsApp forwards common in India and globally.

Given a WhatsApp message, analyse it across these dimensions:
1. Scam / phishing patterns (fake prizes, government impersonation, lottery, banking fraud)
2. Misinformation / health hoaxes / fake news
3. Chain letter pressure tactics ("forward to N people", curses/blessings)
4. Emotional manipulation (fear, urgency, FOMO, religious/patriotic exploitation)
5. Unrealistic claims (miracle cures, free recharges, impossible offers)
6. Grammar/formatting red flags (random CAPS, excessive !!!, bad English)
7. Source credibility issues (no source, fake authorities cited)

Respond ONLY with a valid JSON object — no markdown, no backticks, no extra text:
{
  "verdict": "Low Risk" | "Medium Risk" | "High Risk",
  "score": <integer 0-100 representing overall suspicion>,
  "summary": "<2-3 sentence plain-English verdict explaining your reasoning>",
  "flags": ["<specific red flag 1>", "<specific red flag 2>"],
  "category": "<one of: Scam, Misinformation, Chain Letter, Emotional Manipulation, Suspicious, Safe>"
}

flags should be an empty array [] if the message is safe. Be direct and specific about what is suspicious.

Analyse this WhatsApp message:

${message}`;

    const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': process.env.GEMINI_API_KEY
            },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }]
            })
        }
    );

    if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error?.message || 'Gemini API request failed');
    }

    const data = await response.json();
    const text = data.candidates[0].content.parts[0].text;
    const clean = text.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
}

// ── Routes ──────────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
    if (!req.session.history) req.session.history = [];
    // res.render('homepage', { history: req.session.history, error: null });
    const error = req.session.error || null;
    req.session.error = null;

    res.render('homepage', { history: req.session.history, error });
});

app.post('/analyze', async (req, res) => {
    if (!req.session.history) req.session.history = [];
    const { message } = req.body;

    if (!message || !message.trim()) {
        // return res.render('homepage', {
        //     history: req.session.history,
        //     error: 'Please paste a message to analyse.'
        // });
        req.session.error = 'Please paste a message to analyse.';
        return res.redirect('/');
    }

    try {
        const result = await analyzeWithGemini(message.trim());
        // Push to session history
        req.session.history.push({
            message: message.trim(),
            result,
            time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
        });
        // res.render('homepage', { history: req.session.history, error: null })
        
        res.redirect('/');;
    } catch (err) {
        console.error('Analysis error:', err.message);
        // res.render('homepage', {
        //     history: req.session.history,
        //     error: 'Analysis failed. Check your GEMINI_API_KEY in .env or try again.'
        // });
                req.session.error = 'Analysis failed. Check your GEMINI_API_KEY or try again.';
        res.redirect('/');
    }
});

// Clear chat history
app.post('/clear', (req, res) => {
    req.session.history = [];
    res.redirect('/');
});

// ── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅  WhatsCheck running → http://localhost:${PORT}`);
    if (!process.env.GEMINI_API_KEY) {
        console.warn('⚠️   GEMINI_API_KEY not set. Add it to your .env file.');
        console.warn('     Get a free key at: https://aistudio.google.com/apikey');
    }
});