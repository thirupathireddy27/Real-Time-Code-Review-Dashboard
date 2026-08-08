const http = require('http');
const crypto = require('crypto');

// Load environment variables if dotenv is available, or use defaults
const secret = process.env.WEBHOOK_SECRET || 'super-secret-key';
const port = process.env.API_PORT || 3000;
const host = 'localhost';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function computeSignature(payloadString) {
  return 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(payloadString)
    .digest('hex');
}

function sendWebhook(event, payload) {
  return new Promise((resolve, reject) => {
    const payloadString = JSON.stringify(payload);
    const signature = computeSignature(payloadString);

    const options = {
      hostname: host,
      port: port,
      path: '/api/webhook',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': event,
        'X-Hub-Signature-256': signature,
        'Content-Length': Buffer.byteLength(payloadString)
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: res.statusCode, body: data });
        } else {
          reject(new Error(`Server responded with status ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(payloadString);
    req.end();
  });
}

async function runSimulation() {
  console.log('=== Webhook Simulation Starting ===');
  console.log(`Using secret: ${secret}`);
  console.log(`Target endpoint: http://${host}:${port}/api/webhook`);

  try {
    const prId = Math.floor(Math.random() * 900) + 100; // Generate random PR number to allow multiple runs

    // Event 1: Open Pull Request
    console.log(`\n[Event 1] Opening Pull Request #${prId}...`);
    const openPayload = {
      event: 'pull_request',
      action: 'opened',
      pull_request: {
        number: prId,
        title: 'feat: Add 3D Secure Authentication support',
        html_url: `https://github.com/partnr/code-review-dashboard/pull/${prId}`,
        user: { login: 'alex_dev' },
        requested_reviewers: [
          { login: 'sarah_reviewer' },
          { login: 'mike_reviewer' }
        ]
      }
    };
    let res = await sendWebhook('pull_request', openPayload);
    console.log(`Response: Success (${res.status})`);

    await sleep(3000);

    // Event 2: Submit Review
    console.log(`\n[Event 2] Submitting Review for PR #${prId}...`);
    const reviewPayload = {
      event: 'pull_request_review',
      action: 'submitted',
      pull_request: {
        number: prId,
        title: 'feat: Add 3D Secure Authentication support',
        html_url: `https://github.com/partnr/code-review-dashboard/pull/${prId}`,
        user: { login: 'alex_dev' }
      },
      review: {
        reviewer: 'sarah_reviewer',
        user: { login: 'sarah_reviewer' },
        state: 'approved'
      }
    };
    res = await sendWebhook('pull_request_review', reviewPayload);
    console.log(`Response: Success (${res.status})`);

    await sleep(3000);

    // Event 3: Close & Merge PR
    console.log(`\n[Event 3] Merging Pull Request #${prId}...`);
    const mergePayload = {
      event: 'pull_request',
      action: 'closed',
      pull_request: {
        number: prId,
        title: 'feat: Add 3D Secure Authentication support',
        html_url: `https://github.com/partnr/code-review-dashboard/pull/${prId}`,
        user: { login: 'alex_dev' },
        merged: true
      }
    };
    res = await sendWebhook('pull_request', mergePayload);
    console.log(`Response: Success (${res.status})`);

    console.log('\n=== Simulation Completed Successfully ===');

  } catch (error) {
    console.error('\n❌ Simulation Failed:', error.message);
    console.error('Make sure the backend container is running and healthy on port 3000.');
  }
}

runSimulation();
