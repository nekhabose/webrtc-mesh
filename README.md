# webrtc-demo (Minimal Offer/Answer + Trickle ICE)

## What this is
A minimal WebRTC peer-to-peer demo with:
- WebSocket signaling server
- Offer/Answer SDP exchange
- Trickle ICE candidate exchange
- Candidate buffering (handles race condition where ICE arrives before remote description)

## Prereqs
- Node.js 18+ recommended

## Run
```bash
npm init -y
npm install ws
node server.js
```

Open in two tabs:
- http://localhost:8080
- http://localhost:8080

Join the same room in both tabs. Click **Start Call** in the tab that shows role **A**.

## Notes
- This demo uses audio + video. For voice-only, edit `public/client.js`:
  - Change `getUserMedia({ audio: true, video: true })` to `getUserMedia({ audio: true, video: false })`
- For enterprise networks, add a TURN server in `iceServers`.
