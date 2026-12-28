# OliveTrack frontend

The frontend is a React and Vite PWA. `src/AppRoutes.tsx` defines its routes and `src/layouts/AppLayout.tsx` provides the shared header and content area.

The protected workspace starts at `/app`. `App` supplies the session status to the route guard in `src/routing/RequireSession.tsx`. The current shell starts signed out. P4.1 connects its session verification at this point and supplies `checking` during validation, `authenticated` when access is confirmed, `signed-out` when sign-in is required, or `unavailable` when verification fails. Add private views under the guarded `/app` route. P4.1 also covers API access checks for protected data and operations.

## Develop and verify

Run commands from the repository root. See the [local setup](../README.md#local-development) for starting the frontend, API and PostgreSQL together.

```sh
npm run dev -w frontend
npm run lint -w frontend
npm run typecheck -w frontend
npm run build -w frontend
npm run test:pwa -w frontend
```

Use the development server for UI changes. Use the production build for installation and offline verification because it generates the manifest and service worker.

## Local offline store

`src/offline` keeps prepared data and pending proposals in IndexedDB through Dexie, behind the same `DataRepository` the screens already use. See [the P3.3 note](../docs/p3.3-offline-storage.md) for tables, the operation envelope and how synchronisation uses it.

```sh
npm test -w frontend
VITE_DEV_SESSION=authenticated VITE_DEV_LOCAL_STORE=true npm run dev -w frontend
```

## Install and test on desktop

After building the frontend, run `npm run preview -w frontend` and open `http://localhost:4173/` in Chrome or Edge. Use the browser’s installation option and open OliveTrack from its app icon. It should open in its own window.

While connected, check that `/app` shows **Sign-in required**. Return home, set **Network → Offline** in DevTools and reload normally. The home page should still load and show **Offline**. Restore the network setting when finished.

## Install and test on a physical phone

Open the frontend production build over HTTPS. A temporary tunnel works for this installation test when there is no deployed test URL. The example uses Python and npm on the computer and serves the files in `frontend/dist`.

1. Run these commands from the repository root and keep the first terminal open.

   ```powershell
   npm run build -w frontend
   python -m http.server 4173 --bind 127.0.0.1 --directory frontend/dist
   ```

2. Check that the home page opens at `http://127.0.0.1:4173/` on the computer. Open a second terminal and start a [temporary HTTPS tunnel](https://developers.cloudflare.com/workers/wrangler/commands/tunnel/#tunnel-quick-start).

   ```powershell
   npx wrangler tunnel quick-start http://127.0.0.1:4173
   ```

3. Open the generated `https://…trycloudflare.com` link on the phone. On [Android with Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid), use **Add to Home screen → Install**. On [iPhone with Safari](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26), use **Share → Add to Home Screen**, turn on **Open as Web App**, and tap **Add**.
4. Open OliveTrack from its installed icon while connected. After the home page loads, close the app, enable airplane mode and make sure Wi-Fi is off. Open OliveTrack again from the icon. The home page should load and show **Offline**.
5. Enable connectivity again. Press `Ctrl+C` in both terminals when finished. The temporary link is public while the tunnel is running.

The installation test exercises the application shell on a real device. Business offline entry, account-scoped storage and synchronisation are separate feature tests planned for P3 and P4.

## Icons

Update `public/favicon.svg` and run `node scripts/gen-icons.mjs` from the frontend folder to regenerate the two PNG icons.

## Develop the P5 screens with mock data

Until P4.1 provides sign-in, start the dev server with a development session backed by synthetic data:

```sh
VITE_DEV_SESSION=authenticated npm run dev -w frontend
```

`/app` then opens the mobile workspace and `/app/dev/ui` shows the component catalogue. The data lives in `src/mocks` and is never part of a production build. Screens read and write only through `src/data` (repository, workspace-scoped query keys and hooks). The approved design is in `docs/design/`.
