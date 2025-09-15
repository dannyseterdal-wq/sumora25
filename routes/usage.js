const express = require('express');
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const db = getDatabase();

// Track app usage
router.post('/track', authenticateToken, (req, res) => {
  const { appId } = req.body;
  const userId = req.user.userId;

  if (!appId) {
    return res.status(400).json({ error: 'App ID required' });
  }

  const today = new Date().toISOString().split('T')[0];

  // First check if user can use the app
  db.get(
    'SELECT subscription_status FROM users WHERE id = ?',
    [userId],
    (err, user) => {
      if (err || !user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Check current usage
      db.get(
        'SELECT usage_count FROM usage_tracking WHERE user_id = ? AND app_id = ? AND usage_date = ?',
        [userId, appId, today],
        (err, usage) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }

          const currentUsage = usage ? usage.usage_count : 0;
          let dailyLimit;

          switch (user.subscription_status) {
            case 'free':
              dailyLimit = 1;
              break;
            case 'basic':
              dailyLimit = 15;
              break;
            case 'pro':
              dailyLimit = 100;
              break;
            default:
              dailyLimit = 1;
          }

          if (currentUsage >= dailyLimit) {
            return res.status(403).json({ 
              error: 'Daily usage limit exceeded',
              currentUsage,
              dailyLimit
            });
          }

          // Update or insert usage record
          if (usage) {
            db.run(
              'UPDATE usage_tracking SET usage_count = usage_count + 1 WHERE user_id = ? AND app_id = ? AND usage_date = ?',
              [userId, appId, today],
              function(err) {
                if (err) {
                  return res.status(500).json({ error: 'Failed to update usage' });
                }

                res.json({ 
                  success: true,
                  newUsage: currentUsage + 1,
                  remainingUses: dailyLimit - (currentUsage + 1)
                });
              }
            );
          } else {
            db.run(
              'INSERT INTO usage_tracking (user_id, app_id, usage_date, usage_count) VALUES (?, ?, ?, 1)',
              [userId, appId, today],
              function(err) {
                if (err) {
                  return res.status(500).json({ error: 'Failed to track usage' });
                }

                res.json({ 
                  success: true,
                  newUsage: 1,
                  remainingUses: dailyLimit - 1
                });
              }
            );
          }
        }
      );
    }
  );
});

// Get usage statistics
router.get('/stats', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const { period = '7' } = req.query; // Default to 7 days

  const daysAgo = new Date();
  daysAgo.setDate(daysAgo.getDate() - parseInt(period));
  const startDate = daysAgo.toISOString().split('T')[0];

  db.all(
    `SELECT app_id, usage_date, usage_count 
     FROM usage_tracking 
     WHERE user_id = ? AND usage_date >= ? 
     ORDER BY usage_date DESC`,
    [userId, startDate],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      // Group by app
      const stats = {};
      let totalUsage = 0;

      rows.forEach(row => {
        if (!stats[row.app_id]) {
          stats[row.app_id] = {
            appId: row.app_id,
            totalUsage: 0,
            dailyUsage: []
          };
        }
        
        stats[row.app_id].totalUsage += row.usage_count;
        stats[row.app_id].dailyUsage.push({
          date: row.usage_date,
          count: row.usage_count
        });
        
        totalUsage += row.usage_count;
      });

      res.json({
        totalUsage,
        period: parseInt(period),
        apps: Object.values(stats)
      });
    }
  );
});

// Get today's usage for all apps
router.get('/today', authenticateToken, (req, res) => {
  const userId = req.user.userId;
  const today = new Date().toISOString().split('T')[0];

  db.all(
    'SELECT app_id, usage_count FROM usage_tracking WHERE user_id = ? AND usage_date = ?',
    [userId, today],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      const usage = {};
      rows.forEach(row => {
        usage[row.app_id] = row.usage_count;
      });

      res.json({ usage, date: today });
    }
  );
});

module.exports = router;