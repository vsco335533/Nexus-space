// routes/users.js
const express = require('express');
const { auth } = require('../middleware/auth');

const router = express.Router();

// Get users (admin only)
router.get('/', auth, async (req, res) => {
  try {
    res.status(403).json({ message: 'Access denied' });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;