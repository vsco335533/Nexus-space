const db = require('../config/db');
const User = require('./User');
const Note = require('./Note');

class Share {
  constructor(data) {
    this.id = data.id || null;
    this._id = data.id || null;
    this.note = data.note || data.note_id || null;
    this.noteId = data.note_id || (data.note ? (data.note.id || data.note) : null);
    this.shareToken = data.share_token || data.shareToken;
    this.createdBy = data.createdBy || data.created_by || null;
    this.createdById = data.created_by || (data.createdBy ? (data.createdBy.id || data.createdBy) : null);
    this.expiresAt = data.expires_at || data.expiresAt || null;
    this.password = data.password || null;
    this.permission = data.permission || 'view';
    this.accessCount = data.access_count !== undefined ? data.access_count : 0;
    this.maxAccess = data.max_access !== undefined ? data.max_access : null;
    this.isActive = data.is_active !== undefined ? data.is_active : true;
    this.createdAt = data.created_at || data.createdAt || new Date();
    this.updatedAt = data.updated_at || data.updatedAt || new Date();
  }

  toObject() {
    const obj = { ...this };
    obj._id = this.id;
    return obj;
  }

  toJSON() {
    return this.toObject();
  }

  // Populate associated notes and users relations
  async populate(fieldStr, selectFields) {
    if (fieldStr === 'note') {
      if (this.noteId && (!this.note || typeof this.note === 'number' || typeof this.note === 'string')) {
        const noteRes = await Note.findById(this.noteId);
        if (noteRes) {
          this.note = await noteRes.then(n => n);
        }
      }
    } else if (fieldStr === 'createdBy') {
      if (this.createdById && (!this.createdBy || typeof this.createdBy === 'number' || typeof this.createdBy === 'string')) {
        const userRes = await User.findById(this.createdById);
        if (userRes) {
          const user = await userRes.then(u => u);
          this.createdBy = {
            id: user.id,
            _id: user.id,
            username: user.username,
            email: user.email,
            avatar: user.avatar
          };
        }
      }
    }
    return this;
  }

  async save() {
    const noteIdInt = parseInt(this.noteId || (this.note ? (this.note.id || this.note) : null), 10);
    const createdByIdInt = parseInt(this.createdById || (this.createdBy ? (this.createdBy.id || this.createdBy) : null), 10);

    if (this.id) {
      // Update
      const res = await db.query(
        `UPDATE shares 
         SET note_id = $1, share_token = $2, created_by = $3, expires_at = $4, password = $5, permission = $6, access_count = $7, max_access = $8, is_active = $9, updated_at = CURRENT_TIMESTAMP
         WHERE id = $10
         RETURNING *`,
        [
          noteIdInt,
          this.shareToken,
          createdByIdInt,
          this.expiresAt,
          this.password,
          this.permission,
          this.accessCount,
          this.maxAccess,
          this.isActive,
          this.id
        ]
      );
      if (res.rows.length > 0) {
        const row = res.rows[0];
        this.updatedAt = row.updated_at;
      }
      return this;
    } else {
      // Insert
      const res = await db.query(
        `INSERT INTO shares (note_id, share_token, created_by, expires_at, password, permission, access_count, max_access, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          noteIdInt,
          this.shareToken,
          createdByIdInt,
          this.expiresAt,
          this.password,
          this.permission,
          this.accessCount,
          this.maxAccess,
          this.isActive
        ]
      );
      if (res.rows.length > 0) {
        const row = res.rows[0];
        this.id = row.id;
        this._id = row.id;
        this.createdAt = row.created_at;
        this.updatedAt = row.updated_at;
      }
      return this;
    }
  }

  static createQueryBuilder(executor) {
    const populates = [];

    const builder = {
      populate: function(field, select) {
        populates.push({ field, select });
        return builder;
      },
      then: function(onResolve, onReject) {
        return executor({ populates }).then(onResolve, onReject);
      }
    };

    return builder;
  }

  static findOne(queryObj) {
    const executor = async ({ populates }) => {
      let sql = 'SELECT * FROM shares WHERE ';
      const conditions = [];
      const params = [];

      if (queryObj.shareToken) {
        params.push(queryObj.shareToken);
        conditions.push(`share_token = $${params.length}`);
      }

      if (queryObj.isActive !== undefined) {
        params.push(queryObj.isActive);
        conditions.push(`is_active = $${params.length}`);
      }

      if (conditions.length === 0) {
        return null;
      }

      sql += conditions.join(' AND ') + ' LIMIT 1';

      const res = await db.query(sql, params);
      if (res.rows.length === 0) return null;

      const share = new Share(res.rows[0]);

      for (const pop of populates) {
        await share.populate(pop.field, pop.select);
      }

      return share;
    };

    return Share.createQueryBuilder(executor);
  }

  static findById(id) {
    const executor = async ({ populates }) => {
      if (!id) return null;
      const res = await db.query('SELECT * FROM shares WHERE id = $1', [id]);
      if (res.rows.length === 0) return null;

      const share = new Share(res.rows[0]);

      for (const pop of populates) {
        await share.populate(pop.field, pop.select);
      }

      return share;
    };

    return Share.createQueryBuilder(executor);
  }
}

module.exports = Share;
