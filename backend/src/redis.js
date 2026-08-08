const { createClient } = require('redis');

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

const pubClient = createClient({ url: redisUrl });
const subClient = pubClient.duplicate();

pubClient.on('error', (err) => console.error('Redis Publisher Error:', err));
subClient.on('error', (err) => console.error('Redis Subscriber Error:', err));

async function initRedis() {
  await pubClient.connect();
  await subClient.connect();
  console.log('Connected to Redis.');
}

module.exports = {
  pubClient,
  subClient,
  initRedis
};
