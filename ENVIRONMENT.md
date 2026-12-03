# CHOVIA Environment Setup

This repository contains multiple independently configured applications. Do not put all environment variables in one root `.env` file.

## Backend

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `DATABASE_URL` (PostgreSQL 18 + PostGIS; optional `DIRECT_URL` for Neon migrations) and `REDIS_URL` (`redis://...` locally, `rediss://...` in staging/production).
3. Set distinct `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `OTP_HMAC_SECRET` (at least 32 characters each). Development defaults exist in code for `development`/`test`, but explicit local values are preferable.
4. Set `KYC_ENCRYPTION_KEY` to a 64-character hex string (32 bytes for AES-256-GCM encryption of rider NIN/BVN/ID numbers and bank account numbers). In production/staging this is mandatory and default dev keys are rejected.
5. Configure the integrations you intend to test. Placeholder Paystack, Cloudinary, Resend, and Google Maps values are not usable credentials:
   - **Paystack (`PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`)**: Real Paystack test keys (`sk_test_...`) work in development/staging; `sk_live_...` is required in production. Paystack webhook signatures are checked with the secret key.
   - **Cloudinary (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`)**: Required when `MOCK_INTEGRATIONS=false` for avatar uploads and private authenticated KYC document uploads.
   - **Resend (`RESEND_API_KEY`, `EMAIL_FROM`)**: Requires a valid `re_...` key for OTP/password-reset email delivery when `MOCK_INTEGRATIONS=false`.
   - **Mapping Stack (`MAP_STACK`)**: Select `GOOGLE`, `GEOAPIFY_MAPLIBRE`, or `OPENSTREETMAP` (default `GOOGLE`). Only credentials for the active `MAP_STACK` are required when `MOCK_INTEGRATIONS=false`:
     - `MAP_STACK=GOOGLE`: `GOOGLE_MAPS_API_KEY` (server), optional `GOOGLE_MAPS_BROWSER_API_KEY`.
     - `MAP_STACK=GEOAPIFY_MAPLIBRE`: `GEOAPIFY_API_KEY` (server), optional `GEOAPIFY_BROWSER_API_KEY` (domain-restricted for MapLibre client tiles/styles).
     - `MAP_STACK=OPENSTREETMAP`: `OSM_TILE_URL`, `OSM_GEOCODING_URL`, `OSM_ROUTING_URL`, optional `OSM_PLACES_URL` for Overpass-backed Nearby Search (self-hosted/commercial endpoints; public `nominatim.openstreetmap.org`, `tile.openstreetmap.org`, and `overpass-api.de` are forbidden in staging/production).
   - **Sentry / Expo Push (`SENTRY_DSN`, `EXPO_ACCESS_TOKEN`)**: Optional locally; required in staging/production.
6. Keep `MOCK_INTEGRATIONS` aligned with your intended test mode (`true` allows local development without external API calls, while `false` exercises real providers). Do not use mock mode as evidence that a real provider integration works.

The backend `.env` is loaded by the backend process and worker process. The monorepo root does not load a root `.env` for the mobile apps.

## Customer mobile app

1. Copy `apps/mobile/customer/.env.example` to `apps/mobile/customer/.env`.
2. Set `EXPO_PUBLIC_API_URL` to the backend API base URL, including `/api/v1`.

## Rider mobile app

1. Copy `apps/mobile/rider/.env.example` to `apps/mobile/rider/.env`.
2. Set `EXPO_PUBLIC_API_URL` to the same backend API base URL, including `/api/v1`.

## Selecting the API URL

- Android emulator: `http://10.0.2.2:4000/api/v1`
- iOS simulator: `http://localhost:4000/api/v1`
- Web running on the development computer: `http://localhost:4000/api/v1`
- Physical Android/iPhone: `http://<DEVELOPMENT_COMPUTER_LAN_IP>:4000/api/v1`

A physical phone's `localhost` refers to the phone, not the development computer. The phone and computer must be on the same reachable network. The backend must listen on `0.0.0.0` (the current backend default) and the computer firewall must allow inbound TCP traffic on port `4000` for the private network.

After creating or changing a mobile `.env`, stop and restart Expo (clearing cache if needed, e.g. `npx expo start -c`) so the `EXPO_PUBLIC_` variable is embedded in the app bundle. These variables are public client configuration: never put API secrets, database credentials, JWT secrets, `KYC_ENCRYPTION_KEY`, or provider secret keys in a mobile `.env` file.

Runtime behavior in `apps/mobile/customer/utils/env.ts` and `apps/mobile/rider/utils/env.ts`:

- Emulators/simulators and Web resolve to `http://10.0.2.2:4000/api/v1` (Android emulator) or `http://localhost:4000/api/v1` (iOS simulator/Web) when `EXPO_PUBLIC_API_URL` is unset.
- Physical devices (`Constants.isDevice === true`) **refuse** to silently fall back to `localhost` or a hardcoded LAN IP and display a clear diagnostic configuration error until `EXPO_PUBLIC_API_URL` is configured.

## Recommended Local Startup Sequence

1. Ensure PostgreSQL (with PostGIS enabled) and Redis are running.
2. Start the backend API server:
   `pnpm --filter @chovia/backend dev`
3. Start the BullMQ background worker (for queued OTP emails, push notifications, and dispatch jobs):
   `pnpm --filter @chovia/backend worker`
4. Start the Customer or Rider mobile app:
   `pnpm --filter @chovia/mobile-customer dev`
   `pnpm --filter @chovia/mobile-rider dev`

## Determining Your LAN IP for Physical Devices

Run `ipconfig` (Windows) or `ifconfig` / `ip addr` (macOS/Linux) to find your active Wi-Fi IPv4 address (for example `http://192.168.1.50:4000/api/v1`) and place it in each mobile app's `.env` file as `EXPO_PUBLIC_API_URL`. Do not hardcode LAN IP addresses in source code.

## Web Portals (Restaurant & Admin) & LAN Invitation Testing

- Restaurant Portal dev server binds to `0.0.0.0:3001` (`pnpm --filter @chovia/web-restaurant dev`).
- Admin Portal dev server binds to `0.0.0.0:3002` (`pnpm --filter @chovia/web-admin dev`).
- Copy `apps/web/restaurant/.env.example` to `apps/web/restaurant/.env` and `apps/web/admin/.env.example` to `apps/web/admin/.env`.
- In `backend/.env`:
  - Set `RESTAURANT_PORTAL_URL="http://<LAN_IP>:3001"` (or `http://localhost:3001` when testing locally) so staff invitation emails link to `${RESTAURANT_PORTAL_URL}/invite/accept?token=...&email=...`.
  - Add `http://<LAN_IP>:3001` and `http://<LAN_IP>:3002` to `CORS_ORIGIN` when testing web portals across LAN devices.
- In `apps/web/restaurant/.env` and `apps/web/admin/.env`:
  - Set `NEXT_PUBLIC_API_URL=http://<LAN_IP>:4000/api/v1` and `BACKEND_API_URL=http://localhost:4000/api/v1` (or `http://<LAN_IP>:4000/api/v1`) so remote LAN browsers reach the backend API cleanly.

## Live Mapping Provider Testing Instructions (`MAP_STACK`)

1. **Google Maps (`MAP_STACK=GOOGLE`):**
   - Set `MOCK_INTEGRATIONS=false`, `MAP_STACK=GOOGLE`, `GOOGLE_MAPS_API_KEY=<server-key>` (Places API New, Geocoding API, Routes API enabled with billing), and `GOOGLE_MAPS_BROWSER_API_KEY=<referrer-restricted-browser-key>`.
   - Restart backend and verify `GET /api/v1/locations/config` returns `renderProvider: "GOOGLE"` and only the browser key.
2. **Geoapify + MapLibre (`MAP_STACK=GEOAPIFY_MAPLIBRE`):**
   - Set `MOCK_INTEGRATIONS=false`, `MAP_STACK=GEOAPIFY_MAPLIBRE`, `GEOAPIFY_API_KEY=<server-key>`, and `GEOAPIFY_BROWSER_API_KEY=<domain-restricted-key>`.
   - Restart backend and verify `GET /api/v1/locations/config` returns `renderProvider: "MAPLIBRE"` with `styleUrl` and `tileUrlTemplate`.
3. **OpenStreetMap (`MAP_STACK=OPENSTREETMAP`):**
   - Deploy self-hosted/commercial OSM infrastructure (TileServer GL/OpenMapTiles, Nominatim/Photon, OSRM, and optional Overpass API for Nearby Search) and set `OSM_TILE_URL`, `OSM_GEOCODING_URL`, `OSM_ROUTING_URL`, and optional `OSM_PLACES_URL` (public `nominatim.openstreetmap.org`, `tile.openstreetmap.org`, and `overpass-api.de` are rejected in staging/production).
   - Restart backend and verify `GET /api/v1/locations/config` returns `renderProvider: "OSM_TILE"` and `GET /api/v1/locations/capabilities` reports capability support accurately.

## Mobile Native Development Builds (Maps & Background GPS)

Native `react-native-maps`, `@maplibre/maplibre-react-native`, and `expo-location` background tasks require a native Expo development build (not Expo Go):

```bash
cd apps/mobile/customer # or apps/mobile/rider
npx expo prebuild --clean
npx expo run:android   # or: npx expo run:ios
# Or via EAS Build:
eas build --profile development --platform android
eas build --profile development --platform ios
```
