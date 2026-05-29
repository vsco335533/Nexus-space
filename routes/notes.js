const express = require('express');
const { body } = require('express-validator');
const { 
  createNote, 
  getNotes, 
  getNote, 
  updateNote, 
  deleteNote, 
  shareNote, 
  getSharedNote,
  exportNote 
} = require('../controllers/noteController');
const { auth, optionalAuth } = require('../middleware/auth');
const Note = require('../models/Note');
const multer = require('multer');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || 
        file.mimetype.startsWith('video/') ||
        file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'), false);
    }
  }
});

// Validation rules
const noteValidation = [
  body('title')
    .notEmpty()
    .withMessage('Title is required')
    .isLength({ max: 200 })
    .withMessage('Title must be less than 200 characters'),
  body('content')
    .notEmpty()
    .withMessage('Content is required')
];

// Routes
router.post('/', auth, noteValidation, createNote);
router.get('/', auth, getNotes);
router.get('/:id', auth, getNote);
router.put('/:id', auth, updateNote);
router.delete('/:id', auth, deleteNote);
router.post('/:id/share', auth, shareNote);
router.get('/shared/:token', optionalAuth, getSharedNote);
router.get('/:id/export', auth, exportNote);

// File upload route
router.post('/:id/upload', auth, upload.array('files', 5), async (req, res) => {
  try {
    const { id } = req.params;
    const note = await Note.findById(id);
    
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Add uploaded files to note
    req.files.forEach(file => {
      note.mediaFiles.push({
        filename: file.filename,
        originalName: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        url: `/uploads/${file.filename}`
      });
    });

    await note.save();
    res.json({ message: 'Files uploaded successfully', files: req.files });
  } catch (error) {
    console.error('File upload error:', error);
    res.status(500).json({ message: 'Server error uploading files' });
  }
});

module.exports = router;
