// public/client.js
// Minimal WebRTC with WebSocket signaling.
// Implements Offer/Answer + Trickle ICE + candidate buffering.

const logEl = document.getElementById("log");
const roleEl = document.getElementById("role");
const roomInput = document.getElementById("roomId");
const joinBtn = document.getElementById("joinBtn");
const startBtn = document.getElementById("startBtn");
const hangupBtn = document.getElementById("hangupBtn");

const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");

let ws = null;
let pc = null;
let localStream = null;

// Buffer ICE candidates that arrive before remoteDescription is set.
let pendingRemoteCandidates = [];

let joined = false;
let myRole = null; // "A" or "B"

function log(...args) {
  const msg = args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a, null, 2)))
    .join(" ");
  logEl.textContent += msg + "\n";
  logEl.scrollTop = logEl.scrollHeight;
}

function setUiState() {
  joinBtn.disabled = joined;
  startBtn.disabled = !joined;
  hangupBtn.disabled = !pc;
  roleEl.textContent = joined ? `Joined as ${myRole || "?"}` : "Not joined";
}

function send(msg) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(msg));
}

async function ensureLocalMedia() {
  if (localStream) return localStream;

  // This demo uses audio + video. For voice-only, change to { audio: true, video: false }.
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
  localVideo.srcObject = localStream;
  return localStream;
}

function createPeerConnection() {
  pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" }
      // For production, add your own TURN server for enterprise networks:
      // { urls: "turn:turn.yourdomain.com:3478", username: "user", credential: "pass" }
    ]
  });

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      send({ type: "ice", candidate: event.candidate });
    } else {
      log("ICE gathering complete (null candidate).");
    }
  };

  pc.ontrack = (event) => {
    log("Remote track received:", event.track.kind);
    remoteVideo.srcObject = event.streams[0];
  };

  pc.oniceconnectionstatechange = () => {
    log("ICE state:", pc.iceConnectionState);
  };

  pc.onconnectionstatechange = () => {
    log("PC state:", pc.connectionState);
  };

  return pc;
}

async function addPendingCandidatesIfReady() {
  if (!pc || !pc.remoteDescription) return;
  const toAdd = pendingRemoteCandidates;
  pendingRemoteCandidates = [];
  for (const c of toAdd) {
    try {
      await pc.addIceCandidate(c);
    } catch (e) {
      log("addIceCandidate failed:", String(e));
    }
  }
}

async function startCallAsCaller() {
  await ensureLocalMedia();
  if (!pc) createPeerConnection();

  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
  }

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  send({ type: "offer", sdp: pc.localDescription });
  log("Sent offer.");
  setUiState();
}

async function handleOffer(sdp) {
  await ensureLocalMedia();
  if (!pc) createPeerConnection();

  for (const track of localStream.getTracks()) {
    pc.addTrack(track, localStream);
  }

  await pc.setRemoteDescription(sdp);
  log("Set remote description (offer).");

  await addPendingCandidatesIfReady();

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  send({ type: "answer", sdp: pc.localDescription });
  log("Sent answer.");
  setUiState();
}

async function handleAnswer(sdp) {
  if (!pc) {
    log("Got answer but no PeerConnection. Ignoring.");
    return;
  }
  await pc.setRemoteDescription(sdp);
  log("Set remote description (answer).");

  await addPendingCandidatesIfReady();
}

async function handleRemoteIce(candidate) {
  if (!pc) {
    pendingRemoteCandidates.push(candidate);
    return;
  }
  if (!pc.remoteDescription) {
    pendingRemoteCandidates.push(candidate);
    return;
  }
  try {
    await pc.addIceCandidate(candidate);
  } catch (e) {
    log("addIceCandidate failed:", String(e));
  }
}

function hangup(localInitiated = true) {
  if (localInitiated) send({ type: "hangup" });

  if (pc) {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.close();
    pc = null;
  }

  remoteVideo.srcObject = null;

  pendingRemoteCandidates = [];
  log("Call ended.");
  setUiState();
}

joinBtn.onclick = () => {
  const roomId = roomInput.value.trim();
  ws = new WebSocket(`ws://${location.host}`);

  ws.onopen = () => {
    send({ type: "join", roomId });
    joined = true;
    setUiState();
    log("WebSocket connected. Joined room:", roomId);
  };

  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);

    if (msg.type === "error") {
      log("Server error:", msg.message);
      return;
    }

    if (msg.type === "room-status") {
      myRole = msg.youAre;
      setUiState();
      log("Room status. peers =", msg.peers, "role =", myRole);
      return;
    }

    if (msg.type === "offer") {
      log("Received offer.");
      await handleOffer(msg.sdp);
      return;
    }

    if (msg.type === "answer") {
      log("Received answer.");
      await handleAnswer(msg.sdp);
      setUiState();
      return;
    }

    if (msg.type === "ice") {
      await handleRemoteIce(msg.candidate);
      return;
    }

    if (msg.type === "hangup") {
      log("Remote hangup.");
      hangup(false);
      return;
    }

    if (msg.type === "peer-left") {
      log("Peer left room.");
      hangup(false);
      return;
    }
  };

  ws.onclose = () => log("WebSocket closed.");
  ws.onerror = () => log("WebSocket error.");
};

startBtn.onclick = async () => {
  if (myRole !== "A") {
    log("Waiting for offer (only role A starts call in this demo).");
    return;
  }
  await startCallAsCaller();
};

hangupBtn.onclick = () => hangup(true);

setUiState();
