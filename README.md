# Someone Else

A small real-time anonymous text chat for adults in Andhra Pradesh and Telangana. Users self-select Woman or Man, and the matcher only pairs different selections. The server uses a locally installed MaxMind GeoLite2 City database to infer whether a visitor IP maps to Andhra Pradesh (AP) or Telangana (TG); it does not send the IP to a geolocation API. IP location can be inaccurate, so only the inferred state is used for eligibility and town is entered manually. The other person sees the town and inferred state. Messages are relayed live and not written to disk.

## Run locally

Requires Node.js 20 or later and a GeoLite2 City MMDB database. Set `GEOIP_DB=/path/to/GeoLite2-City.mmdb`. Download the database from MaxMind after creating an account and accepting its license. Behind a trusted reverse proxy, set `TRUST_PROXY=1` so the server uses the forwarded client IP; only do this when the proxy strips client-supplied forwarding headers. For local testing, set `DEV_GEO_REGION=AP` or `DEV_GEO_REGION=TG` outside production.

```sh
npm install
npm start
```

Open http://localhost:3000 in two browser windows to try a real match. Each person chooses Woman or Man and a town, and confirms they are 18 or older. The server infers AP/TG from IP; same-gender selections are not paired. Same-gender selections are not paired. Gender is self-reported, not verified.

## Publish

Deploy this folder to a Node host that supports WebSockets (for example, a VPS or a WebSocket-capable app host). Set the start command to `npm start`, expose the host's port, and serve it over HTTPS/WSS. Static-only hosting will not support matchmaking. Configure the host's domain and social preview metadata before promotion.

This starter has no user accounts or message storage. It does not yet include production moderation, abuse-report review, rate limits by IP, age verification, or regional privacy/legal review. Add these before inviting the public. Never claim reports are reviewed until a moderation process exists.
