const Note = require('../models/Note');
const Share = require('../models/Share');
const { validationResult } = require('express-validator');
const crypto = require('crypto');
const QRCode = require('qr-image');
const PDFDocument = require('pdfkit');
const { Document, Packer, Paragraph, TextRun } = require('docx');

// Generate unique share token
const generateShareToken = () => {
  return crypto.randomBytes(16).toString('hex');
};

exports.createNote = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, content, tags, category, isPublic, password } = req.body;

    const note = new Note({
      title,
      content,
      author: req.user._id,
      tags: tags || [],
      category: category || 'general',
      isPublic: isPublic || false,
      isEncrypted: !!password,
      password: password || null,
      versionHistory: [{
        content,
        version: 1,
        changes: 'Initial version'
      }]
    });

    await note.save();

    // Populate author info
    await note.populate('author', 'username email avatar');

    res.status(201).json({
      message: 'Note created successfully',
      note
    });
  } catch (error) {
    console.error('Create note error:', error);
    res.status(500).json({ message: 'Server error creating note' });
  }
};

exports.getNotes = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      search, 
      tags, 
      category, 
      sortBy = 'updatedAt', 
      sortOrder = 'desc' 
    } = req.query;

    const query = { 
      author: req.user._id,
      isArchived: false 
    };

    // Search functionality
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } }
      ];
    }

    // Filter by tags
    if (tags) {
      query.tags = { $in: tags.split(',') };
    }

    // Filter by category
    if (category) {
      query.category = category;
    }

    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const notes = await Note.find(query)
      .populate('author', 'username email avatar')
      .sort(sortOptions)
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Note.countDocuments(query);

    res.json({
      notes,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('Get notes error:', error);
    res.status(500).json({ message: 'Server error fetching notes' });
  }
};

exports.getNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.query;

    const note = await Note.findById(id)
      .populate('author', 'username email avatar')
      .populate('sharedWith.user', 'username email avatar');

    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Check permissions
    const isOwner = note.author._id.toString() === req.user._id.toString();
    const isShared = note.sharedWith.some(share => 
      share.user._id.toString() === req.user._id.toString()
    );

    if (!isOwner && !isShared && !note.isPublic) {
      return res.status(403).json({ message: 'Access denied' });
    }

    // Check password for encrypted notes
    if (note.isEncrypted && !isOwner) {
      if (!password || note.password !== password) {
        return res.status(401).json({ message: 'Password required' });
      }
    }

    res.json({ note });
  } catch (error) {
    console.error('Get note error:', error);
    res.status(500).json({ message: 'Server error fetching note' });
  }
};

exports.updateNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { content, title, tags, category, isPublic, password } = req.body;

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Check permissions
    const isOwner = note.author.toString() === req.user._id.toString();
    const canEdit = note.sharedWith.some(share => 
      share.user.toString() === req.user._id.toString() && share.permission === 'edit'
    );

    if (!isOwner && !canEdit) {
      return res.status(403).json({ message: 'Edit permission denied' });
    }

    // Create version history entry if content changed
    if (content && content !== note.content) {
      note.versionHistory.push({
        content: note.content,
        version: note.currentVersion,
        changes: `Updated by ${req.user.username}`
      });
      note.currentVersion += 1;
    }

    // Update fields
    if (content !== undefined) note.content = content;
    if (title !== undefined) note.title = title;
    if (tags !== undefined) note.tags = tags;
    if (category !== undefined) note.category = category;
    if (isPublic !== undefined) note.isPublic = isPublic;
    if (password !== undefined) {
      note.isEncrypted = !!password;
      note.password = password;
    }

    note.lastSaved = new Date();

    await note.save();
    await note.populate('author', 'username email avatar');

    res.json({
      message: 'Note updated successfully',
      note
    });
  } catch (error) {
    console.error('Update note error:', error);
    res.status(500).json({ message: 'Server error updating note' });
  }
};

exports.deleteNote = async (req, res) => {
  try {
    const { id } = req.params;

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Check ownership
    if (note.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Delete permission denied' });
    }

    await Note.findByIdAndDelete(id);

    res.json({ message: 'Note deleted successfully' });
  } catch (error) {
    console.error('Delete note error:', error);
    res.status(500).json({ message: 'Server error deleting note' });
  }
};

exports.shareNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      permission = 'view', 
      expiresAt, 
      password, 
      maxAccess 
    } = req.body;

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Check ownership
    if (note.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Share permission denied' });
    }

    const shareToken = generateShareToken();

    const share = new Share({
      note: id,
      shareToken,
      createdBy: req.user._id,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      password: password || null,
      permission,
      maxAccess: maxAccess || null
    });

    await share.save();

    // Generate QR code
    const shareUrl = `${process.env.FRONTEND_URL}/shared/${shareToken}`;
    const qrCode = QRCode.imageSync(shareUrl, { type: 'png' });

    res.json({
      message: 'Note shared successfully',
      share: {
        token: shareToken,
        url: shareUrl,
        expiresAt: share.expiresAt,
        permission: share.permission
      },
      qrCode: qrCode.toString('base64')
    });
  } catch (error) {
    console.error('Share note error:', error);
    res.status(500).json({ message: 'Server error sharing note' });
  }
};

exports.getSharedNote = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.query;

    const share = await Share.findOne({ shareToken: token, isActive: true })
      .populate('note')
      .populate('createdBy', 'username email avatar');

    if (!share) {
      return res.status(404).json({ message: 'Shared note not found' });
    }

    // Check expiration
    if (share.expiresAt && new Date() > share.expiresAt) {
      return res.status(410).json({ message: 'Shared link has expired' });
    }

    // Check access limit
    if (share.maxAccess && share.accessCount >= share.maxAccess) {
      return res.status(410).json({ message: 'Access limit reached' });
    }

    // Check password
    if (share.password && share.password !== password) {
      return res.status(401).json({ message: 'Password required' });
    }

    // Increment access count
    share.accessCount += 1;
    await share.save();

    res.json({
      note: share.note,
      share: {
        permission: share.permission,
        createdBy: share.createdBy,
        expiresAt: share.expiresAt
      }
    });
  } catch (error) {
    console.error('Get shared note error:', error);
    res.status(500).json({ message: 'Server error fetching shared note' });
  }
};

exports.exportNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { format = 'pdf' } = req.query;

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    // Check permissions
    const isOwner = note.author.toString() === req.user._id.toString();
    const isShared = note.sharedWith.some(share => 
      share.user.toString() === req.user._id.toString()
    );

    if (!isOwner && !isShared && !note.isPublic) {
      return res.status(403).json({ message: 'Export permission denied' });
    }

    let exportData;

    switch (format) {
      case 'pdf':
        exportData = await generatePDF(note);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${note.title}.pdf"`);
        break;
      
      case 'docx':
        exportData = await generateDOCX(note);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${note.title}.docx"`);
        break;
      
      case 'html':
        exportData = generateHTML(note);
        res.setHeader('Content-Type', 'text/html');
        res.setHeader('Content-Disposition', `attachment; filename="${note.title}.html"`);
        break;
      
      default:
        return res.status(400).json({ message: 'Unsupported export format' });
    }

    res.send(exportData);
  } catch (error) {
    console.error('Export note error:', error);
    res.status(500).json({ message: 'Server error exporting note' });
  }
};

// Helper functions for export
const generatePDF = async (note) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument();
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // Add content to PDF
      doc.fontSize(20).text(note.title, { align: 'center' });
      doc.moveDown();
      doc.fontSize(12).text(note.content);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

const generateDOCX = async (note) => {
  const doc = new Document({
    sections: [{
      properties: {},
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text: note.title,
              bold: true,
              size: 32,
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: note.content,
              size: 24,
            }),
          ],
        }),
      ],
    }],
  });

  return await Packer.toBuffer(doc);
};

const generateHTML = (note) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${note.title}</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 40px; }
        h1 { color: #333; }
        .content { line-height: 1.6; }
      </style>
    </head>
    <body>
      <h1>${note.title}</h1>
      <div class="content">${note.content}</div>
      <p><small>Exported from Nexus on ${new Date().toLocaleDateString()}</small></p>
    </body>
    </html>
  `;
};
