'use strict';

const express = require('express');
const path    = require('path');
const apiRouter = require('./routes/api');

const PORT = process.env.PORT || 8000;

const app = express();

app.use(express.json());

// ── API proxy routes (must be before static) ──────────────────────────────────
app.use('/api', apiRouter);

// ── Static frontend ───────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'public')));

// ── Fallback: serve index.html for any unmatched GET ─────────────────────────
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
    const level = (process.env.LOG_LEVEL || 'info').toUpperCase();
    console.log(`[INFO] Sungrow Power Plant server running on port ${PORT} (log_level=${level})`);
});
