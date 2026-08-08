const express = require('express');
const router = express.Router();
const { dbAll } = require('../db');

// GET /api/pulls - Fetch all non-closed/non-merged pull requests
router.get('/pulls', async (req, res) => {
  try {
    const pulls = await dbAll(
      `SELECT id, title, author, status, url 
       FROM pull_requests 
       WHERE status NOT IN ('merged', 'closed')`
    );

    // Ensure types match requirement (id is number)
    const formattedPulls = pulls.map(pr => ({
      id: Number(pr.id),
      title: pr.title,
      author: pr.author,
      status: pr.status,
      url: pr.url
    }));

    return res.json(formattedPulls);
  } catch (error) {
    console.error('Error fetching pull requests:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/reviewers/load - Fetch active reviewer workload counts
router.get('/reviewers/load', async (req, res) => {
  try {
    const loads = await dbAll(
      `SELECT r.reviewer, COUNT(p.id) as load
       FROM pr_reviewers r
       JOIN pull_requests p ON r.pr_id = p.id
       WHERE p.status NOT IN ('merged', 'closed')
       GROUP BY r.reviewer`
    );

    const formattedLoads = loads.map(row => ({
      reviewer: row.reviewer,
      load: Number(row.load)
    }));

    return res.json(formattedLoads);
  } catch (error) {
    console.error('Error fetching reviewer loads:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
