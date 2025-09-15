const jwt = require('jsonwebtoken');
const { getDatabase } = require('../database/init');

const db = getDatabase();

// Middleware to authenticate JWT tokens
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    // Verify user still exists in database
    db.get('SELECT id, email FROM users WHERE id = ?', [user.userId], (dbErr, dbUser) => {
      if (dbErr || !dbUser) {
        return res.status(403).json({ error: 'User not found' });
      }

      req.user = user;
      next();
    });
  });
}

// Middleware to authenticate admin tokens
function authenticateAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Admin access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, admin) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired admin token' });
    }

    if (!admin.role || admin.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    req.admin = admin;
    next();
  });
}

module.exports = {
  authenticateToken,
  authenticateAdmin
};