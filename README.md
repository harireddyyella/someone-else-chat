# Someone Else

A real-time anonymous text chat for adults. Visitors choose Woman or Man and are randomly paired with someone who made the opposite selection. Town and regional matching are not used. Gender and age are self-reported.

## Run locally

Requires Node.js 20 or later.

```sh
npm install
npm start
```

Open http://localhost:3000 in two browser windows to try a match. Messages are relayed live and are not written to disk.

## Deployment

This is a Node web service and requires WebSocket support. `render.yaml` configures a free Render Web Service. Free instances sleep after inactivity and can take time to wake.

This starter has no user accounts or message storage. Reports only disconnect the conversation; they are not delivered to moderators. Add operational moderation, stronger abuse controls, age assurance, and an appropriate privacy and safety review before promoting it broadly.

## Admin activity dashboard

Set a strong `ADMIN_PASSWORD` environment variable in Render to enable the private dashboard at `/admin`. The browser will prompt for the username `admin` and that password. It shows current connected participants, users waiting for a match, and active chats, refreshing every five seconds. Counts are in memory and reset when the service restarts; no identities, locations, IP addresses, or chat messages are shown.
