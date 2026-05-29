const db = require('../config/db');
const User = require('./User');

class Note {
  constructor(data) {
    this.id = data.id || null;
    this._id = data.id || null;
    this.title = data.title;
    this.content = data.content;
    this.author = data.author || null; // populated object or raw ID
    this.authorId = data.author_id || (data.author ? (data.author.id || data.author) : null);
    this.isEncrypted = data.is_encrypted !== undefined ? data.is_encrypted : false;
    this.password = data.password || null;
    this.tags = data.tags || [];
    this.category = data.category || 'general';
    this.isPublic = data.is_public !== undefined ? data.is_public : false;
    this.isArchived = data.is_archived !== undefined ? data.is_archived : false;
    this.isStarred = data.is_starred !== undefined ? data.is_starred : false;
    this.currentVersion = data.current_version || 1;
    this.lastSaved = data.last_saved || data.lastSaved || new Date();
    this.mediaFiles = data.media_files || [];
    this.versionHistory = data.version_history || [];
    this.sharedWith = data.shared_with || [];
    this.createdAt = data.created_at || data.createdAt || new Date();
    this.updatedAt = data.updated_at || data.updatedAt || new Date();
  }

  // toObject method for matching Mongoose object serialization
  toObject() {
    const obj = { ...this };
    obj._id = this.id;
    return obj;
  }

  toJSON() {
    return this.toObject();
  }

  // Populate helper to map relational joins and subdocument structures
  async populate(fieldStr, selectFields) {
    if (fieldStr === 'author') {
      if (this.authorId && (!this.author || typeof this.author === 'number' || typeof this.author === 'string')) {
        const userRes = await User.findById(this.authorId);
        if (userRes) {
          const user = await userRes.then(u => u);
          this.author = {
            id: user.id,
            _id: user.id,
            username: user.username,
            email: user.email,
            avatar: user.avatar
          };
        }
      }
    } else if (fieldStr === 'sharedWith.user') {
      if (this.sharedWith && this.sharedWith.length > 0) {
        const userIds = this.sharedWith.map(s => s.user).filter(id => id && (typeof id === 'number' || typeof id === 'string'));
        if (userIds.length > 0) {
          const res = await db.query('SELECT id, username, email, avatar FROM users WHERE id = ANY($1)', [userIds]);
          const userMap = {};
          res.rows.forEach(row => {
            userMap[row.id] = {
              id: row.id,
              _id: row.id,
              username: row.username,
              email: row.email,
              avatar: row.avatar
            };
          });
          this.sharedWith = this.sharedWith.map(s => ({
            ...s,
            user: userMap[s.user] || s.user
          }));
        }
      }
    }
    return this;
  }

  async save() {
    // Ensure tags format is clean array
    const tagsArr = Array.isArray(this.tags) ? this.tags : [];
    
    // Ensure authorId is integer
    const authorIdInt = parseInt(this.authorId || (this.author ? (this.author.id || this.author) : null), 10);

    if (this.id) {
      // Update
      const res = await db.query(
        `UPDATE notes 
         SET title = $1, content = $2, author_id = $3, is_encrypted = $4, password = $5, tags = $6, category = $7, is_public = $8, is_archived = $9, is_starred = $10, current_version = $11, last_saved = $12, media_files = $13, version_history = $14, shared_with = $15, updated_at = CURRENT_TIMESTAMP
         WHERE id = $16
         RETURNING *`,
        [
          this.title,
          this.content,
          authorIdInt,
          this.isEncrypted,
          this.password,
          tagsArr,
          this.category,
          this.isPublic,
          this.isArchived,
          this.isStarred,
          this.currentVersion,
          this.lastSaved,
          JSON.stringify(this.mediaFiles),
          JSON.stringify(this.versionHistory),
          JSON.stringify(this.sharedWith),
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
        `INSERT INTO notes (title, content, author_id, is_encrypted, password, tags, category, is_public, is_archived, is_starred, current_version, last_saved, media_files, version_history, shared_with)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          this.title,
          this.content,
          authorIdInt,
          this.isEncrypted,
          this.password,
          tagsArr,
          this.category,
          this.isPublic,
          this.isArchived,
          this.isStarred,
          this.currentVersion,
          this.lastSaved,
          JSON.stringify(this.mediaFiles),
          JSON.stringify(this.versionHistory),
          JSON.stringify(this.sharedWith)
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

  // Builder class to handle .populate(), .sort(), .limit(), .skip(), and .then()
  static createQueryBuilder(executor) {
    const populates = [];
    let sortOptions = null;
    let limitValue = null;
    let skipValue = null;

    const builder = {
      populate: function(field, select) {
        populates.push({ field, select });
        return builder;
      },
      sort: function(options) {
        sortOptions = options;
        return builder;
      },
      limit: function(num) {
        limitValue = num;
        return builder;
      },
      skip: function(num) {
        skipValue = num;
        return builder;
      },
      then: function(onResolve, onReject) {
        return executor({ populates, sortOptions, limitValue, skipValue }).then(onResolve, onReject);
      }
    };

    return builder;
  }

  // Static query method find
  static find(queryObj) {
    const executor = async ({ populates, sortOptions, limitValue, skipValue }) => {
      let sql = 'SELECT * FROM notes WHERE ';
      const conditions = [];
      const params = [];

      // Build WHERE filters
      if (queryObj.author) {
        params.push(queryObj.author);
        conditions.push(`author_id = $${params.length}`);
      }
      
      if (queryObj.isArchived !== undefined) {
        params.push(queryObj.isArchived);
        conditions.push(`is_archived = $${params.length}`);
      }

      if (queryObj.isPublic !== undefined) {
        params.push(queryObj.isPublic);
        conditions.push(`is_public = $${params.length}`);
      }

      if (queryObj.category) {
        params.push(queryObj.category);
        conditions.push(`category = $${params.length}`);
      }

      // Support search $or filters (e.g. title or content like search)
      if (queryObj.$or) {
        const orConditions = [];
        queryObj.$or.forEach(cond => {
          Object.entries(cond).forEach(([key, val]) => {
            if (val.$regex) {
              params.push(`%${val.$regex}%`);
              orConditions.push(`${key} ILIKE $${params.length}`);
            } else {
              params.push(val);
              orConditions.push(`${key} = $${params.length}`);
            }
          });
        });
        conditions.push(`(${orConditions.join(' OR ')})`);
      }

      // Support tag $in filters (overlapping arrays in Postgres)
      if (queryObj.tags && queryObj.tags.$in) {
        params.push(queryObj.tags.$in);
        conditions.push(`tags && $${params.length}::text[]`);
      }

      if (conditions.length === 0) {
        sql = 'SELECT * FROM notes';
      } else {
        sql += conditions.join(' AND ');
      }

      // Build sorting
      if (sortOptions) {
        const orderClauses = [];
        Object.entries(sortOptions).forEach(([key, order]) => {
          const sqlKey = key === 'updatedAt' ? 'updated_at' : (key === 'createdAt' ? 'created_at' : key);
          const dir = order === -1 || order === 'desc' ? 'DESC' : 'ASC';
          orderClauses.push(`${sqlKey} ${dir}`);
        });
        sql += ` ORDER BY ${orderClauses.join(', ')}`;
      } else {
        sql += ' ORDER BY updated_at DESC';
      }

      // Pagination
      if (limitValue !== null) {
        sql += ` LIMIT ${parseInt(limitValue, 10)}`;
      }
      if (skipValue !== null) {
        sql += ` OFFSET ${parseInt(skipValue, 10)}`;
      }

      const res = await db.query(sql, params);
      const notes = res.rows.map(row => new Note(row));

      // Perform populate transformations
      for (const note of notes) {
        for (const pop of populates) {
          await note.populate(pop.field, pop.select);
        }
      }

      return notes;
    };

    return Note.createQueryBuilder(executor);
  }

  // Static query method findById
  static findById(id) {
    const executor = async ({ populates }) => {
      if (!id) return null;
      const res = await db.query('SELECT * FROM notes WHERE id = $1', [id]);
      if (res.rows.length === 0) return null;

      const note = new Note(res.rows[0]);
      
      // Perform populate
      for (const pop of populates) {
        await note.populate(pop.field, pop.select);
      }
      
      return note;
    };

    return Note.createQueryBuilder(executor);
  }

  // Static countDocuments helper for pagination counts
  static async countDocuments(queryObj) {
    let sql = 'SELECT COUNT(*) FROM notes WHERE ';
    const conditions = [];
    const params = [];

    if (queryObj.author) {
      params.push(queryObj.author);
      conditions.push(`author_id = $${params.length}`);
    }

    if (queryObj.isArchived !== undefined) {
      params.push(queryObj.isArchived);
      conditions.push(`is_archived = $${params.length}`);
    }

    if (queryObj.category) {
      params.push(queryObj.category);
      conditions.push(`category = $${params.length}`);
    }

    if (queryObj.$or) {
      const orConditions = [];
      queryObj.$or.forEach(cond => {
        Object.entries(cond).forEach(([key, val]) => {
          if (val.$regex) {
            params.push(`%${val.$regex}%`);
            orConditions.push(`${key} ILIKE $${params.length}`);
          } else {
            params.push(val);
            orConditions.push(`${key} = $${params.length}`);
          }
        });
      });
      conditions.push(`(${orConditions.join(' OR ')})`);
    }

    if (queryObj.tags && queryObj.tags.$in) {
      params.push(queryObj.tags.$in);
      conditions.push(`tags && $${params.length}::text[]`);
    }

    if (conditions.length === 0) {
      sql = 'SELECT COUNT(*) FROM notes';
    } else {
      sql += conditions.join(' AND ');
    }

    const res = await db.query(sql, params);
    return parseInt(res.rows[0].count, 10);
  }

  // Static findByIdAndDelete helper
  static async findByIdAndDelete(id) {
    if (!id) return null;
    const res = await db.query('DELETE FROM notes WHERE id = $1 RETURNING *', [id]);
    if (res.rows.length === 0) return null;
    return new Note(res.rows[0]);
  }
}

module.exports = Note;
