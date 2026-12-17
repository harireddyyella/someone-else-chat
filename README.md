# Someone Else

A small real-time anonymous text chat for adults in Andhra Pradesh and Telangana. Users self-select Woman or Man, and the matcher pairs different selections. The server uses a locally built IP range index to check whether a visitor connection is associated with AP or Telangana. Visitor IP addresses are not sent to ipapi.is or another geolocation API. IP location is approximate and can be wrong, especially for mobile networks, VPNs, and shared connections; users enter their town manually and only the inferred state is used for regional eligibility.

## Run locally

Requires Node.js 20 or later. The checked-in AP/Telangana prefix file is used by default. To refresh it from ipapi.is's downloadable IPv4 and IPv6 datasets, run `REFRESH_GEO_DATA=1 npm run build`, then commit the updated `region-ranges.json`.

```sh
npm install
npm run build
npm start
```

Open http://localhost:3000 in two browser windows to try a real match. For local interface work, set `DEV_GEO_REGION=AP` or `DEV_GEO_REGION=TG` outside production. Behind Render's proxy, `TRUST_PROXY=1` reads the client IP from `X-Forwarded-For`.

## Geolocation data license

The generated `region-ranges.json` is derived from ipapi.is's free geolocation datasets and is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The app credits [ipapi.is](https://ipapi.is/) in its footer and exposes the generated AP/Telangana subset at `/region-ranges.json`.

## Deployment

This is a Node web service and requires WebSocket support. `render.yaml` configures a free Render Web Service. Free instances sleep after inactivity and can take time to wake.

This starter has no user accounts or message storage. It does not yet provide staffed moderation or deliver reports to moderators; the report action only disconnects the conversation. Age confirmation and gender are self-reported. Add operational moderation, stronger abuse controls, age assurance, and an appropriate privacy and safety review before promoting it broadly.
