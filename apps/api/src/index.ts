import http from 'http';
import os from 'os';
import { Server } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { connectDb } from './db/connect';
import { registerChatSocket } from './socket/chatSocket';

function lanAddresses() {
  const nets = os.networkInterfaces();
  const out: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

function resolveSocketCorsOrigin(): boolean | string | string[] {
  const value = (env.corsOrigin || '*').trim();
  if (value === '*' || value.toLowerCase() === 'true') return true;
  const list = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length === 1) return list[0];
  return list;
}

async function main() {
  await connectDb();
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: resolveSocketCorsOrigin(),
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60_000,
    pingInterval: 25_000,
  });
  registerChatSocket(io);

  server.listen(env.port, env.host, () => {
    console.log(`[api] listening on http://localhost:${env.port} (host=${env.host})`);
    for (const ip of lanAddresses()) {
      console.log(`[api] LAN:       http://${ip}:${env.port}`);
    }
  });
}

main().catch((err) => {
  console.error('[api] failed to start', err);
  process.exit(1);
});
