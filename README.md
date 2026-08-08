# Real-Time Code Review Dashboard

A containerized, real-time code review dashboard that receives simulated GitHub webhooks, validates them using HMAC-SHA256, tracks pull request state machines, and broadcasts live updates to an interactive, premium frontend dashboard via WebSockets.

## Technology Stack

- **Frontend**: Single Page Application, HTML5, CSS3 (Vanilla Glassmorphism/Dark Theme), Vanilla Javascript, Chart.js.
- **Proxy**: Nginx (serves static frontend files and reverse proxies API/WebSocket traffic).
- **Backend**: Node.js, Express, `ws` (WebSockets), SQLite (Persistence), Redis (Pub/Sub).
- **Orchestration**: Docker, Docker Compose.

---

## Getting Started

### 1. Configuration

An example environment file is provided at `.env.example`. Create your local `.env` by copying it:

```bash
cp .env.example .env
```

By default, the docker-compose deployment uses:
- `API_PORT=3000`
- `WEBHOOK_SECRET=super-secret-key`

### 2. Launching the Application

Start all services (Redis, Backend, Frontend) with a single command:

```bash
docker-compose up --build
```

Wait a few seconds for all containers to complete their health checks. The entire stack will be fully up, healthy, and accessible:
- **Dashboard UI**: [http://localhost](http://localhost) (Port 80)
- **API Backend**: [http://localhost:3000](http://localhost:3000)
- **WebSocket Endpoint**: `ws://localhost/ws` (routed via Nginx) or `ws://localhost:3000/ws` (direct)

### 3. Simulating Webhook Events

A simulation script is included under `scripts/simulate.js`. This script calculates the HMAC-SHA256 signature using the `WEBHOOK_SECRET` and submits the sequence of pull request events to the API.

To run the simulation:

1. Ensure the Node backend dependencies are installed locally, or just run the script with native Node.js (it has **zero** external dependencies!):
   ```bash
   node scripts/simulate.js
   ```

2. Watch the dashboard at `http://localhost` update in real time! You will see toast notifications and updated metrics/charts immediately.

---

## API Endpoints

### Webhooks
- `POST /api/webhook`: Webhook listener endpoint.
  - Requires header `X-Hub-Signature-256` matching the computed hex HMAC-SHA256 digest of the request body with `WEBHOOK_SECRET`.
  - Body type: `application/json`

### REST Endpoints
- `GET /api/pulls`: Fetches list of all active (non-merged, non-closed) pull requests.
- `GET /api/reviewers/load`: Fetches active review counts (load) grouped by reviewer.

### WebSockets
- Connection URL: `ws://localhost/ws`
- Message structure format:
  ```json
  {
    "type": "pr:opened",
    "id": 123,
    "title": "feat: Add 3D Secure Authentication support",
    "author": "alex_dev",
    "status": "opened",
    "url": "https://github.com/..."
  }
  ```
