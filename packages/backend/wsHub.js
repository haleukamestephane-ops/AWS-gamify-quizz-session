import crypto from 'node:crypto';
import { WebSocket } from 'ws';

const BATCH_SIZE = 50;

export class WsHub {
  constructor() {
    this.connections = new Map(); // connId -> { connId, ws, sessionId, role, playerId, isAlive }
    this.sessionConns = new Map(); // sessionId -> Set<connId>
    this.heartbeatTimer = null;
  }

  startHeartbeat(intervalMs = 25000) {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      for (const [connId, entry] of this.connections.entries()) {
        if (!entry.isAlive || entry.ws.readyState !== WebSocket.OPEN) {
          this.removeConnection(connId);
          try {
            entry.ws.terminate();
          } catch {
            // ignore
          }
          continue;
        }
        entry.isAlive = false;
        try {
          entry.ws.ping();
        } catch {
          this.removeConnection(connId);
        }
      }
    }, intervalMs);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  addConnection({ ws, sessionId, role, playerId = null }) {
    const connId = crypto.randomUUID();
    const entry = { connId, ws, sessionId, role, playerId, isAlive: true };
    this.connections.set(connId, entry);

    let set = this.sessionConns.get(sessionId);
    if (!set) {
      set = new Set();
      this.sessionConns.set(sessionId, set);
    }
    set.add(connId);

    ws.on('pong', () => {
      entry.isAlive = true;
    });
    ws.on('close', () => {
      this.removeConnection(connId);
    });
    ws.on('error', () => {
      this.removeConnection(connId);
    });

    return connId;
  }

  removeConnection(connId) {
    const entry = this.connections.get(connId);
    if (!entry) return;
    this.connections.delete(connId);
    const set = this.sessionConns.get(entry.sessionId);
    if (set) {
      set.delete(connId);
      if (set.size === 0) this.sessionConns.delete(entry.sessionId);
    }
  }

  getConnectionCounts(sessionId) {
    const set = this.sessionConns.get(sessionId);
    if (!set) return { total: 0, players: 0, stages: 0, admins: 0 };
    let players = 0;
    let stages = 0;
    let admins = 0;
    for (const connId of set) {
      const c = this.connections.get(connId);
      if (!c || c.ws.readyState !== WebSocket.OPEN) continue;
      if (c.role === 'PLAYER') players += 1;
      else if (c.role === 'STAGE') stages += 1;
      else if (c.role === 'ADMIN') admins += 1;
    }
    return { total: players + stages + admins, players, stages, admins };
  }

  sendDirect(ws, messageObj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve(false);
    const payload = JSON.stringify(messageObj);
    return new Promise((resolve) => {
      ws.send(payload, (err) => {
        resolve(!err);
      });
    });
  }

  /**
   * Broadcasts to all sockets in a session in parallel batches of 50 using Promise.allSettled.
   * Stale/closed connections are automatically purged.
   */
  async broadcastToSession(sessionId, basePayload, personalByPlayer = null) {
    const set = this.sessionConns.get(sessionId);
    if (!set || set.size === 0) return { sent: 0, staleRemoved: 0 };

    const targets = Array.from(set)
      .map((connId) => this.connections.get(connId))
      .filter(Boolean);

    const baseJson = JSON.stringify(basePayload);
    let sent = 0;
    let staleRemoved = 0;

    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
      const batch = targets.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (entry) => {
          if (entry.ws.readyState !== WebSocket.OPEN) {
            throw new Error('SOCKET_NOT_OPEN');
          }
          let msg = baseJson;
          if (personalByPlayer && entry.playerId && personalByPlayer[entry.playerId]) {
            msg = JSON.stringify({
              ...basePayload,
              personal: personalByPlayer[entry.playerId],
            });
          }
          await new Promise((resolve, reject) => {
            entry.ws.send(msg, (err) => (err ? reject(err) : resolve()));
          });
        }),
      );

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          sent += 1;
        } else {
          staleRemoved += 1;
          this.removeConnection(batch[idx].connId);
        }
      });
    }

    return { sent, staleRemoved };
  }
}
