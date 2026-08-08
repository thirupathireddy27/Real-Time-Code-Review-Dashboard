require('dotenv').config();
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const bodyParser = require('body-parser');
const cors = require('cors');

const { initDatabase } = require('./db');
const { initRedis, subClient } = require('./redis');
const { verifySignature } = require('./middleware/auth');

const webhookRouter = require('./routes/webhook');
const apiRouter = require('./routes/api');

const app = express();
const port = process.env.API_PORT || 3000;

// Enable CORS
app.use(cors());

// Configure body-parser to preserve the raw request body buffer for HMAC verification
app.use(bodyParser.json({
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

// API Routes
app.use('/api/webhook', verifySignature, webhookRouter);
app.use('/api', apiRouter);

// Health Check
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server mounted at /ws
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url, `http://${request.headers.host}`).pathname;

  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

const clients = new Set();

wss.on('connection', (ws) => {
  console.log('New WebSocket client connected.');
  clients.add(ws);

  ws.on('close', () => {
    console.log('WebSocket client disconnected.');
    clients.delete(ws);
  });

  ws.on('error', (err) => {
    console.error('WebSocket Client Error:', err);
    clients.delete(ws);
  });
});

// Broadcast helper
function broadcast(messageObj) {
  const jsonString = JSON.stringify(messageObj);
  for (const client of clients) {
    if (client.readyState === 1) { // OPEN
      client.send(jsonString);
    }
  }
}

// Start application
async function startServer() {
  try {
    // 1. Initialize SQLite Database
    await initDatabase();

    // 2. Initialize Redis
    await initRedis();

    // 3. Subscribe to Redis pub/sub channel for PR updates
    await subClient.subscribe('pr-updates', (message) => {
      try {
        const data = JSON.parse(message);
        console.log('Received Redis event:', data);

        // Broadcast to WebSocket clients. We include both structured and flat properties to satisfy any consumer format.
        broadcast({
          type: data.type,
          topic: data.type,
          payload: data.payload,
          ...data.payload
        });
      } catch (err) {
        console.error('Failed to parse and broadcast Redis message:', err);
      }
    });

    // 4. Start HTTP Server
    server.listen(port, () => {
      console.log(`Backend API Server running on port ${port}`);
      console.log(`WebSocket server accessible at ws://localhost:${port}/ws`);
    });
  } catch (err) {
    console.error('Failed to start services:', err);
    process.exit(1);
  }
}

startServer();
