XCBLOX multiplayer: how to launch (all from a phone is fine)

1) GitHub: create ONE repository and upload 3 files to its root: index.html, server.js, package.json

2) Server on Render.com (free):
   - New + > Web Service > connect the repository
   - Runtime: Node
   - Build Command:  npm install
   - Start Command:  node server.js
   - Environment > add variable ADMIN_PASS = any secret password you choose
   - Wait for "Live". Render shows an address like https://xcblox-abc.onrender.com
   Your game address is the same but with wss://   ->   wss://xcblox-abc.onrender.com

3) Put that address into index.html. Find this line near the top of the script:
   var MP_URL=window.XCBLOX_MP||'wss://YOUR-SERVER.onrender.com';
   and replace YOUR-SERVER.onrender.com with your name from Render. Commit.

4) Site on Vercel: import the same repository (framework: Other, no build command). Open the Vercel link.
   Everyone who opens the Vercel link and enters a game is placed into a shared room (max 16 players per room).

5) Admin online: log in as lightning_splashe, open Admin panel, type ADMIN_PASS in "Multiplayer server password" and Save.
   Without the right password the server renames that nickname to fake_lightning_splashe.

Notes
- Free Render sleeps when idle: the first player waits up to a minute.
- Accounts, XCB and items are still stored in each player's own browser.
- The server checks distance and hit rate, but health is counted on the victim's side, so a determined cheater can still cheat.
- Survival rounds are shared (same disaster for everyone). Baseplate bricks and zombies/gifts are not synced yet.
