let prs = [];
let reviewerLoads = [];
let reviewerChart = null;
let statusChart = null;

// Determine appropriate API / WebSocket endpoints
const apiBase = window.location.protocol === 'file:' ? 'http://localhost:3000/api' : '/api';
const wsBase = window.location.protocol === 'file:' 
  ? 'ws://localhost:3000/ws' 
  : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

// DOM elements
const prsTbody = document.getElementById('prs-tbody');
const connDot = document.getElementById('connection-dot');
const connStatusText = document.getElementById('connection-status-text');
const toastContainer = document.getElementById('toast-container');
const prCountBadge = document.getElementById('pr-count-badge');

const statActivePRs = document.getElementById('stat-active-prs');
const statInReview = document.getElementById('stat-in-review');
const statActiveReviewers = document.getElementById('stat-active-reviewers');

// Initialize Charts
function initCharts() {
  const reviewerCtx = document.getElementById('reviewerLoadChart').getContext('2d');
  reviewerChart = new Chart(reviewerCtx, {
    type: 'bar',
    data: {
      labels: [],
      datasets: [{
        label: 'Active Reviews',
        data: [],
        backgroundColor: 'rgba(129, 140, 248, 0.4)',
        borderColor: '#818cf8',
        borderWidth: 1,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: { color: '#94a3b8', stepSize: 1 },
          grid: { color: 'rgba(255, 255, 255, 0.05)' }
        },
        x: {
          ticks: { color: '#94a3b8' },
          grid: { display: false }
        }
      },
      plugins: {
        legend: { display: false }
      }
    }
  });

  const statusCtx = document.getElementById('statusDistChart').getContext('2d');
  statusChart = new Chart(statusCtx, {
    type: 'doughnut',
    data: {
      labels: ['Opened', 'In Review'],
      datasets: [{
        data: [0, 0],
        backgroundColor: [
          'rgba(34, 211, 238, 0.4)',
          'rgba(251, 146, 60, 0.4)'
        ],
        borderColor: [
          '#22d3ee',
          '#fb923c'
        ],
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: '#94a3b8', boxWidth: 12 }
        }
      }
    }
  });
}

// Toast alerts helper
function showToast(title, body, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div class="toast-header">
      <span>${title}</span>
    </div>
    <div class="toast-body">${body}</div>
  `;
  toastContainer.appendChild(toast);

  // Auto remove toast after 5s
  setTimeout(() => {
    toast.style.animation = 'fadeOut 0.4s ease-in forwards';
    setTimeout(() => toast.remove(), 400);
  }, 5000);
}

// Update charts and statistics
function updateVisuals() {
  // Update Stats Cards
  const activePRsCount = prs.filter(pr => pr.status !== 'merged' && pr.status !== 'closed').length;
  const inReviewCount = prs.filter(pr => pr.status === 'in_review').length;
  const uniqueReviewers = reviewerLoads.length;

  statActivePRs.innerText = activePRsCount;
  statInReview.innerText = inReviewCount;
  statActiveReviewers.innerText = uniqueReviewers;
  prCountBadge.innerText = `${activePRsCount} Active`;

  // Update Reviewers Chart
  reviewerChart.data.labels = reviewerLoads.map(r => r.reviewer);
  reviewerChart.data.datasets[0].data = reviewerLoads.map(r => r.load);
  reviewerChart.update();

  // Update Status Distribution Chart
  const openedCount = prs.filter(pr => pr.status === 'opened').length;
  statusChart.data.datasets[0].data = [openedCount, inReviewCount];
  statusChart.update();
}

// Render PRs in Table
function renderPRs() {
  if (prs.length === 0) {
    prsTbody.innerHTML = `
      <tr class="empty-state">
        <td colspan="5">No active pull requests. Send a webhook to simulate activity!</td>
      </tr>
    `;
    return;
  }

  prsTbody.innerHTML = prs.map(pr => `
    <tr id="pr-row-${pr.id}">
      <td>#${pr.id}</td>
      <td><strong>${pr.title}</strong></td>
      <td>${pr.author}</td>
      <td><span class="status-pill ${pr.status}">${pr.status.replace('_', ' ')}</span></td>
      <td>
        <a href="${pr.url || '#'}" target="_blank" class="btn-view">
          View on GitHub ↗
        </a>
      </td>
    </tr>
  `).join('');
}

// Fetch pulls and workloads from API
async function fetchData() {
  try {
    const pullsResponse = await fetch(`${apiBase}/pulls`);
    prs = await pullsResponse.json();

    const loadResponse = await fetch(`${apiBase}/reviewers/load`);
    reviewerLoads = await loadResponse.json();

    renderPRs();
    updateVisuals();
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    showToast('Fetch Error', 'Failed to retrieve latest data from server.', 'warning');
  }
}

// WebSocket Connection Management
function connectWebSocket() {
  connDot.className = 'dot disconnected';
  connStatusText.innerText = 'Connecting...';

  const ws = new WebSocket(wsBase);

  ws.onopen = () => {
    console.log('WebSocket connection established.');
    connDot.className = 'dot connected';
    connStatusText.innerText = 'Connected';
    fetchData(); // Sync up on initial connection/reconnection
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      console.log('Received WebSocket broadcast:', data);

      const topic = data.type || data.topic;
      const payload = data.payload || data;

      if (topic === 'pr:opened') {
        showToast('🚀 Pull Request Opened', `#${payload.id}: "${payload.title}" by @${payload.author}`, 'info');
        // Fetch new state to sync tables and graphs
        fetchData();
      } else if (topic === 'pr:updated') {
        let statusLabel = payload.status === 'in_review' ? '🔍 In Review' : '🎉 Merged';
        let alertType = payload.status === 'in_review' ? 'warning' : 'success';
        
        // Find title locally if possible
        const existingPr = prs.find(p => p.id === payload.id);
        const prTitle = existingPr ? `"${existingPr.title}"` : `PR #${payload.id}`;
        
        showToast(`PR State Updated: ${statusLabel}`, `#${payload.id} is now ${payload.status.replace('_', ' ')}`, alertType);
        // Fetch new state to sync tables and graphs
        fetchData();
      }
    } catch (err) {
      console.error('Error parsing WS message:', err);
    }
  };

  ws.onclose = () => {
    console.warn('WebSocket connection closed. Retrying in 5 seconds...');
    connDot.className = 'dot disconnected';
    connStatusText.innerText = 'Disconnected';
    setTimeout(connectWebSocket, 5000);
  };

  ws.onerror = (error) => {
    console.error('WebSocket Error:', error);
    ws.close();
  };
}

// App Entry Point
document.addEventListener('DOMContentLoaded', () => {
  initCharts();
  connectWebSocket();
});
