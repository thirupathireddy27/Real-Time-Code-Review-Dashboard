const express = require('express');
const router = express.Router();
const { dbRun, dbGet } = require('../db');
const { pubClient } = require('../redis');

router.post('/', async (req, res) => {
  try {
    const event = req.headers['x-github-event'] || req.body.event;
    const { action, pull_request, review } = req.body;

    if (!action) {
      return res.status(400).json({ error: 'Missing action field in payload.' });
    }

    // Helper to get PR ID from payload
    const getPrId = (prObj) => {
      if (!prObj) return null;
      return prObj.number || prObj.id;
    };

    if (event === 'pull_request') {
      const prId = getPrId(pull_request);
      if (!prId) {
        return res.status(400).json({ error: 'Missing pull_request ID/number.' });
      }

      if (action === 'opened') {
        const title = pull_request.title || 'Untitled PR';
        const author = pull_request.user ? pull_request.user.login : (pull_request.author || 'unknown');
        const status = 'opened';
        const url = pull_request.html_url || pull_request.url || '';

        // Store PR in SQLite
        await dbRun(
          `INSERT OR REPLACE INTO pull_requests (id, title, author, status, url) VALUES (?, ?, ?, ?, ?)`,
          [prId, title, author, status, url]
        );

        // Store reviewers if present
        // Support both GitHub structure (requested_reviewers: [{ login: 'username' }]) 
        // and simplified structure (reviewers: ['username'])
        let reviewers = [];
        if (Array.isArray(pull_request.requested_reviewers)) {
          reviewers = pull_request.requested_reviewers.map(r => r.login);
        } else if (Array.isArray(pull_request.reviewers)) {
          reviewers = pull_request.reviewers;
        }

        // Clean previous reviewers just in case
        await dbRun(`DELETE FROM pr_reviewers WHERE pr_id = ?`, [prId]);
        for (const reviewer of reviewers) {
          await dbRun(
            `INSERT OR IGNORE INTO pr_reviewers (pr_id, reviewer) VALUES (?, ?)`,
            [prId, reviewer]
          );
        }

        const wsPayload = {
          id: prId,
          title,
          author,
          status,
          url
        };

        // Publish to Redis channel
        await pubClient.publish('pr-updates', JSON.stringify({
          type: 'pr:opened',
          payload: wsPayload
        }));

        return res.status(202).end();

      } else if (action === 'closed') {
        const isMerged = pull_request.merged === true || pull_request.merged === 'true';
        const status = isMerged ? 'merged' : 'closed';

        // Update database
        await dbRun(
          `UPDATE pull_requests SET status = ? WHERE id = ?`,
          [status, prId]
        );

        // Broadcast if it's merged (requirement 8 asks specifically for merged status broadcast)
        // Note: we can broadcast for both merged and closed, but let's match the topic pr:updated.
        const wsPayload = {
          id: prId,
          status: status
        };

        await pubClient.publish('pr-updates', JSON.stringify({
          type: 'pr:updated',
          payload: wsPayload
        }));

        return res.status(202).end();
      }
    } else if (event === 'pull_request_review') {
      const prId = getPrId(pull_request);
      if (!prId) {
        return res.status(400).json({ error: 'Missing pull_request ID/number.' });
      }

      if (action === 'submitted') {
        const status = 'in_review';

        // Ensure PR exists, if not, we can insert with placeholder title/author
        const pr = await dbGet(`SELECT id FROM pull_requests WHERE id = ?`, [prId]);
        if (!pr) {
          const title = pull_request ? (pull_request.title || `PR #${prId}`) : `PR #${prId}`;
          const author = pull_request && pull_request.user ? pull_request.user.login : 'unknown';
          const url = pull_request ? (pull_request.html_url || pull_request.url || '') : '';
          await dbRun(
            `INSERT INTO pull_requests (id, title, author, status, url) VALUES (?, ?, ?, ?, ?)`,
            [prId, title, author, status, url]
          );
        } else {
          await dbRun(
            `UPDATE pull_requests SET status = ? WHERE id = ?`,
            [status, prId]
          );
        }

        // Add reviewer to pr_reviewers if they submitted a review and are not already added
        const reviewer = review && review.user ? review.user.login : (review && review.reviewer ? review.reviewer : null);
        if (reviewer) {
          await dbRun(
            `INSERT OR IGNORE INTO pr_reviewers (pr_id, reviewer) VALUES (?, ?)`,
            [prId, reviewer]
          );
        }

        const wsPayload = {
          id: prId,
          status: status
        };

        await pubClient.publish('pr-updates', JSON.stringify({
          type: 'pr:updated',
          payload: wsPayload
        }));

        return res.status(202).end();
      }
    }

    // Default response for unhandled events/actions
    return res.status(202).end();

  } catch (error) {
    console.error('Error handling webhook event:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
