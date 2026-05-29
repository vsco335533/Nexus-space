// routes/paste.js — fully public routes, no auth required
const express = require('express');
const { createPaste, getPaste, unlockPaste, deletePaste } = require('../controllers/pasteController');

const router = express.Router();

// Create a new paste
router.post('/', createPaste);

// Get a paste by code (public or returns metadata-only if password-protected)
router.get('/:code', getPaste);

// Unlock a password-protected paste
router.post('/:code', unlockPaste);

// Delete a paste using its deleteToken
router.delete('/:code', deletePaste);

module.exports = router;
