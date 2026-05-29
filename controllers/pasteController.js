// controllers/pasteController.js
const { query } = require('../config/db');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

// Ensure the pastes table exists (idempotent)
const ensureTable = async () => {
  await query(`
    CREATE TABLE IF NOT EXISTS pastes (
      id SERIAL PRIMARY KEY,
      code VARCHAR(100) UNIQUE NOT NULL,
      title VARCHAR(200) DEFAULT 'Untitled',
      content TEXT NOT NULL,
      password_hash VARCHAR(255) DEFAULT NULL,
      expires_at TIMESTAMP DEFAULT NULL,
      delete_token VARCHAR(64) NOT NULL,
      view_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

// POST /api/paste — create a paste
const createPaste = async (req, res) => {
  try {
    await ensureTable();
    const { title, content, code, password, expiresAt } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Content is required' });
    }

    // Validate / generate code
    let pasteCode = code ? code.trim().toLowerCase() : null;
    if (pasteCode) {
      if (!/^[a-z0-9_-]+$/.test(pasteCode)) {
        return res.status(400).json({ message: 'Code may only contain lowercase letters, numbers, hyphens, and underscores' });
      }
      if (pasteCode.length < 3 || pasteCode.length > 60) {
        return res.status(400).json({ message: 'Code must be between 3 and 60 characters' });
      }
      // Check uniqueness
      const existing = await query('SELECT id FROM pastes WHERE code = $1', [pasteCode]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ message: 'This code is already taken. Please choose another.' });
      }
    } else {
      // Auto-generate a short random code
      pasteCode = crypto.randomBytes(4).toString('hex'); // 8-char hex
      // Ensure uniqueness with retry
      for (let i = 0; i < 5; i++) {
        const check = await query('SELECT id FROM pastes WHERE code = $1', [pasteCode]);
        if (check.rows.length === 0) break;
        pasteCode = crypto.randomBytes(4).toString('hex');
      }
    }

    // Hash password if provided
    let passwordHash = null;
    if (password && password.trim()) {
      passwordHash = await bcrypt.hash(password.trim(), 10);
    }

    // Generate a delete token (so creator can delete it later)
    const deleteToken = crypto.randomBytes(32).toString('hex');

    const result = await query(
      `INSERT INTO pastes (code, title, content, password_hash, expires_at, delete_token)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        pasteCode,
        (title && title.trim()) ? title.trim() : 'Untitled',
        content.trim(),
        passwordHash,
        expiresAt || null,
        deleteToken,
      ]
    );

    const row = result.rows[0];
    res.status(201).json({
      id: row.id,
      code: row.code,
      title: row.title,
      passwordProtected: !!row.password_hash,
      expiresAt: row.expires_at,
      deleteToken: row.delete_token, // return this so the creator can delete it
      createdAt: row.created_at,
    });
  } catch (err) {
    console.error('createPaste error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/paste/:code — read a paste (public)
const getPaste = async (req, res) => {
  try {
    await ensureTable();
    const { code } = req.params;
    const result = await query('SELECT * FROM pastes WHERE code = $1', [code]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Paste not found' });
    }

    const row = result.rows[0];

    // Check expiry
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      // Optionally auto-delete expired pastes
      await query('DELETE FROM pastes WHERE id = $1', [row.id]);
      return res.status(410).json({ message: 'This paste has expired' });
    }

    // If password protected, return metadata only
    if (row.password_hash) {
      return res.json({
        code: row.code,
        title: row.title,
        passwordProtected: true,
        viewCount: row.view_count,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      });
    }

    // Increment view count
    await query('UPDATE pastes SET view_count = view_count + 1 WHERE id = $1', [row.id]);

    return res.json({
      code: row.code,
      title: row.title,
      content: row.content,
      passwordProtected: false,
      viewCount: row.view_count + 1,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    });
  } catch (err) {
    console.error('getPaste error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/paste/:code — unlock password-protected paste
const unlockPaste = async (req, res) => {
  try {
    await ensureTable();
    const { code } = req.params;
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: 'Password required' });

    const result = await query('SELECT * FROM pastes WHERE code = $1', [code]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Paste not found' });

    const row = result.rows[0];
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      return res.status(410).json({ message: 'This paste has expired' });
    }

    if (!row.password_hash) {
      // Not password protected, just return it
      await query('UPDATE pastes SET view_count = view_count + 1 WHERE id = $1', [row.id]);
      return res.json({ code: row.code, title: row.title, content: row.content, passwordProtected: false, viewCount: row.view_count + 1, createdAt: row.created_at, expiresAt: row.expires_at });
    }

    const match = await bcrypt.compare(password, row.password_hash);
    if (!match) return res.status(401).json({ message: 'Incorrect password' });

    await query('UPDATE pastes SET view_count = view_count + 1 WHERE id = $1', [row.id]);

    return res.json({
      code: row.code,
      title: row.title,
      content: row.content,
      passwordProtected: true,
      viewCount: row.view_count + 1,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    });
  } catch (err) {
    console.error('unlockPaste error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/paste/:code — delete a paste using its deleteToken
const deletePaste = async (req, res) => {
  try {
    await ensureTable();
    const { code } = req.params;
    const { deleteToken } = req.body;
    if (!deleteToken) return res.status(400).json({ message: 'deleteToken required' });

    const result = await query('SELECT * FROM pastes WHERE code = $1', [code]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Paste not found' });

    const row = result.rows[0];
    if (row.delete_token !== deleteToken) return res.status(403).json({ message: 'Invalid delete token' });

    await query('DELETE FROM pastes WHERE id = $1', [row.id]);
    return res.json({ message: 'Paste deleted' });
  } catch (err) {
    console.error('deletePaste error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { createPaste, getPaste, unlockPaste, deletePaste };
