require('dotenv').config();
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

const pool = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false // Required for Neon secure server connections
  }
});

const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DB Query] executed in ${duration}ms | rows: ${res.rowCount}`);
    }
    return res;
  } catch (error) {
    console.error(`[DB Query Error] SQL: ${text} | Error:`, error);
    throw error;
  }
};

const connectDB = async () => {
  try {
    // Test the database connection
    await pool.query('SELECT NOW()');
    console.log('Connected to Neon PostgreSQL Successfully');

    // Run table initialization
    await initializeTables();
  } catch (error) {
    console.error('Fatal: Failed to connect to Neon PostgreSQL database:', error);
    process.exit(1);
  }
};

const initializeTables = async () => {
  try {
    console.log('Initializing database tables if they do not exist...');

    // 1. Users Table
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(30) UNIQUE NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) DEFAULT NULL,
        google_id VARCHAR(255) DEFAULT NULL,
        avatar TEXT DEFAULT NULL,
        preferences JSONB DEFAULT '{"theme": "light", "autoSave": true, "language": "en"}'::jsonb,
        is_verified BOOLEAN DEFAULT FALSE,
        last_login TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Notes Table
    await query(`
      CREATE TABLE IF NOT EXISTS notes (
        id SERIAL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        is_encrypted BOOLEAN DEFAULT FALSE,
        password VARCHAR(255) DEFAULT NULL,
        tags TEXT[] DEFAULT '{}',
        category VARCHAR(50) DEFAULT 'general',
        is_public BOOLEAN DEFAULT FALSE,
        is_archived BOOLEAN DEFAULT FALSE,
        is_starred BOOLEAN DEFAULT FALSE,
        current_version INTEGER DEFAULT 1,
        last_saved TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        media_files JSONB DEFAULT '[]'::jsonb,
        version_history JSONB DEFAULT '[]'::jsonb,
        shared_with JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 3. Shares Table
    await query(`
      CREATE TABLE IF NOT EXISTS shares (
        id SERIAL PRIMARY KEY,
        note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        share_token VARCHAR(255) UNIQUE NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMP DEFAULT NULL,
        password VARCHAR(255) DEFAULT NULL,
        permission VARCHAR(10) DEFAULT 'view',
        access_count INTEGER DEFAULT 0,
        max_access INTEGER DEFAULT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('Database tables successfully initialized.');
  } catch (error) {
    console.error('Error creating database tables:', error);
    throw error;
  }
};

module.exports = {
  pool,
  query,
  connectDB
};
