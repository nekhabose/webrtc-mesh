// server.js
// Simple WebSocket signaling server for 2 peers per room.
//
// Run:
//   npm init -y
//   npm i ws
//   node server.js
//
// Then open http://localhost:8080 in 2 browser tabs.

const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = 8080;

const server = http.createServer((req, res) => {
  // Serve static files from ./public
  let filePath = req.url === "/" ? "/index.html" : req.url;
  filePath = path.join(__dirname, "public", filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    const contentType =
      ext === ".html" ? "text/html" :
      ext === ".js" ? "application/javascript" :
      ext === ".css" ? "text/css" :
      "application/octet-stream";

    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });

// roomId -> Set of sockets
const rooms = new Map();

function joinRoom(ws, roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, new Set());
  const set = rooms.get(roomId);

  if (set.size >= 2) {
    ws.send(JSON.stringify({ type: "error", message: "Room is full (max 2 peers)." }));
    return false;
  }

  ws.roomId = roomId;
  set.add(ws);

  // Inform peers about readiness
  const peers = Array.from(set);
  peers.forEach((peer, idx) => {
    peer.send(JSON.stringify({ type: "room-status", peers: set.size, youAre: idx === 0 ? "A" : "B" }));
  });

  return true;
}

function leaveRoom(ws) {
  const roomId = ws.roomId;
  if (!roomId) return;
  const set = rooms.get(roomId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) rooms.delete(roomId);
  else {
    // Notify remaining peer
    for (const peer of set) {
      peer.send(JSON.stringify({ type: "peer-left" }));
      peer.send(JSON.stringify({ type: "room-status", peers: set.size, youAre: "A" }));
    }
  }
  ws.roomId = null;
}

function relayToOtherPeer(ws, msgObj) {
  const roomId = ws.roomId;
  if (!roomId) return;
  const set = rooms.get(roomId);
  if (!set) return;

  for (const peer of set) {
    if (peer !== ws && peer.readyState === WebSocket.OPEN) {
      peer.send(JSON.stringify(msgObj));
    }
  }
}

wss.on("connection", (ws) => {
  ws.on("message", (buf) => {
    let msg;
    try {
      msg = JSON.parse(buf.toString());
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
      return;
    }

    if (msg.type === "join") {
      const roomId = String(msg.roomId || "").trim();
      if (!roomId) {
        ws.send(JSON.stringify({ type: "error", message: "Missing roomId" }));
        return;
      }
      joinRoom(ws, roomId);
      return;
    }

    // Relay offer/answer/ice and control messages
    if (["offer", "answer", "ice", "hangup"].includes(msg.type)) {
      relayToOtherPeer(ws, msg);
      return;
    }
  });

  ws.on("close", () => leaveRoom(ws));
  ws.on("error", () => leaveRoom(ws));
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
