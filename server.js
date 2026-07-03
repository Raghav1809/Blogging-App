const path = require('path');
const fs = require('fs');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'blog-secret-key';
const DB_FILE = path.resolve(__dirname, 'db.sqlite');

const db = new sqlite3.Database(DB_FILE);

app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

function runSql(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function getSql(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function allSql(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function initializeDatabase() {
  await runSql(
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  await runSql(
    `CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      author_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(author_id) REFERENCES users(id)
    )`
  );

  await runSql(
    `CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(post_id) REFERENCES posts(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    )`
  );
}

function generateToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, {
    expiresIn: '12h'
  });
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await getSql('SELECT id, username FROM users WHERE id = ?', [payload.id]);

    if (!user) {
      return res.status(401).json({ error: 'Invalid token.' });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password || password.length < 6) {
      return res.status(400).json({ error: 'Please provide a username and password with at least 6 characters.' });
    }

    const existing = await getSql('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) {
      return res.status(409).json({ error: 'Username already taken.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await runSql('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, passwordHash]);

    const user = { id: result.lastID, username };
    const token = generateToken(user);
    res.json({ user, token });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const user = await getSql('SELECT id, username, password_hash FROM users WHERE username = ?', [username]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = generateToken(user);
    res.json({ user: { id: user.id, username: user.username }, token });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Login failed.' });
  }
});

app.get('/api/auth/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

app.get('/api/posts', async (req, res) => {
  try {
    const rows = await allSql(
      `SELECT p.id, p.title, p.content, p.author_id, p.created_at, p.updated_at, u.username AS author,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments_count
       FROM posts p
       JOIN users u ON p.author_id = u.id
       ORDER BY p.created_at DESC`
    );
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to load posts.' });
  }
});

app.get('/api/posts/:postId', async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    const post = await getSql(
      `SELECT p.id, p.title, p.content, p.author_id, p.created_at, p.updated_at, u.username AS author
       FROM posts p
       JOIN users u ON p.author_id = u.id
       WHERE p.id = ?`,
      [postId]
    );

    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const comments = await allSql(
      `SELECT c.id, c.content, c.created_at, u.username AS author
       FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`,
      [postId]
    );

    res.json({ post, comments });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to load post details.' });
  }
});

app.post('/api/posts', authenticate, async (req, res) => {
  try {
    const { title, content } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required.' });
    }

    const result = await runSql(
      'INSERT INTO posts (title, content, author_id) VALUES (?, ?, ?)',
      [title, content, req.user.id]
    );

    const post = await getSql('SELECT id, title, content, author_id, created_at, updated_at FROM posts WHERE id = ?', [result.lastID]);
    res.status(201).json(post);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to create post.' });
  }
});

app.put('/api/posts/:postId', authenticate, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    const { title, content } = req.body;

    const existing = await getSql('SELECT * FROM posts WHERE id = ?', [postId]);
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own posts.' });
    }

    await runSql(
      'UPDATE posts SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [title || existing.title, content || existing.content, postId]
    );

    const updated = await getSql('SELECT id, title, content, author_id, created_at, updated_at FROM posts WHERE id = ?', [postId]);
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to update post.' });
  }
});

app.delete('/api/posts/:postId', authenticate, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    const existing = await getSql('SELECT * FROM posts WHERE id = ?', [postId]);
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }

    await runSql('DELETE FROM comments WHERE post_id = ?', [postId]);
    await runSql('DELETE FROM posts WHERE id = ?', [postId]);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to delete post.' });
  }
});

app.post('/api/posts/:postId/comments', authenticate, async (req, res) => {
  try {
    const postId = Number(req.params.postId);
    const { content } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'Comment content cannot be empty.' });
    }

    const post = await getSql('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const result = await runSql(
      'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
      [postId, req.user.id, content]
    );

    const comment = await getSql(
      `SELECT c.id, c.content, c.created_at, u.username AS author
       FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.id = ?`,
      [result.lastID]
    );

    res.status(201).json(comment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to post comment.' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Blog platform running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  });
