const bcrypt = require('bcryptjs');
const db = require('../config/db');

class User {
  constructor(data) {
    this.id = data.id || null;
    this._id = data.id || null;
    this.username = data.username;
    this.email = data.email;
    this.password = data.password;
    this.googleId = data.google_id || data.googleId || null;
    this.avatar = data.avatar || null;
    this.preferences = data.preferences || { theme: 'light', autoSave: true, language: 'en' };
    this.isVerified = data.is_verified || data.isVerified || false;
    this.lastLogin = data.last_login || data.lastLogin || new Date();
    this.createdAt = data.created_at || data.createdAt || new Date();
    this.updatedAt = data.updated_at || data.updatedAt || new Date();
  }

  // toObject method for toJSON serialization matching Mongoose
  toObject() {
    const obj = { ...this };
    obj._id = this.id; // ensure _id is populated as same type (number or string)
    return obj;
  }

  // toJSON serialization matching Mongoose
  toJSON() {
    const obj = this.toObject();
    delete obj.password;
    return obj;
  }

  // Compare candidate password with stored hash
  async comparePassword(candidatePassword) {
    if (!this.password) return false;
    return await bcrypt.compare(candidatePassword, this.password);
  }

  // Pre-save hashing and persistence
  async save() {
    // If password is updated and not hashed, hash it
    if (this.password && !this.password.startsWith('$2a$') && !this.password.startsWith('$2b$')) {
      const salt = await bcrypt.genSalt(12);
      this.password = await bcrypt.hash(this.password, salt);
    }

    if (this.id) {
      // Update
      const res = await db.query(
        `UPDATE users 
         SET username = $1, email = $2, password = $3, google_id = $4, avatar = $5, preferences = $6, is_verified = $7, last_login = $8, updated_at = CURRENT_TIMESTAMP
         WHERE id = $9
         RETURNING *`,
        [
          this.username,
          this.email,
          this.password,
          this.googleId,
          this.avatar,
          JSON.stringify(this.preferences),
          this.isVerified,
          this.lastLogin,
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
        `INSERT INTO users (username, email, password, google_id, avatar, preferences, is_verified, last_login)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          this.username,
          this.email,
          this.password,
          this.googleId,
          this.avatar,
          JSON.stringify(this.preferences),
          this.isVerified,
          this.lastLogin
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

  // Static query method findOne
  static async findOne(queryObj) {
    let sql = 'SELECT * FROM users WHERE ';
    const conditions = [];
    const params = [];

    // Support Mongoose $or query (e.g. User.findOne({ $or: [{ email }, { username }] }))
    if (queryObj.$or) {
      const orConditions = [];
      queryObj.$or.forEach(cond => {
        Object.entries(cond).forEach(([key, val]) => {
          const sqlKey = key === 'googleId' ? 'google_id' : key;
          params.push(val.toLowerCase ? val.toLowerCase() : val);
          orConditions.push(`LOWER(${sqlKey}) = $${params.length}`);
        });
      });
      conditions.push(`(${orConditions.join(' OR ')})`);
    } else {
      Object.entries(queryObj).forEach(([key, val]) => {
        const sqlKey = key === 'googleId' ? 'google_id' : key;
        params.push(val.toLowerCase ? val.toLowerCase() : val);
        conditions.push(`LOWER(${sqlKey}) = $${params.length}`);
      });
    }

    if (conditions.length === 0) {
      return null;
    }

    sql += conditions.join(' AND ') + ' LIMIT 1';
    
    const res = await db.query(sql, params);
    if (res.rows.length === 0) {
      return null;
    }

    const user = new User(res.rows[0]);
    
    // Provide fluent chain object to support User.findOne(...).select('-password')
    return {
      select: function(fields) {
        return user;
      },
      then: function(onResolve) {
        return Promise.resolve(user).then(onResolve);
      }
    };
  }

  // Static query method findById
  static async findById(id) {
    if (!id) return null;
    
    const res = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    if (res.rows.length === 0) {
      return null;
    }

    const user = new User(res.rows[0]);

    // Return chaining interface to support User.findById(id).select('-password')
    return {
      select: function(fields) {
        return user;
      },
      then: function(onResolve) {
        return Promise.resolve(user).then(onResolve);
      }
    };
  }
}

module.exports = User;
