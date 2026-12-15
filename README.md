# Snowbonanza

A play-money winter tumbling slot. Match five or more of the same symbol where they touch by a side, watch the winners fall away, and chase free spins whose multiplier climbs and stays up for the rest of the feature.

Credits are virtual. Nothing in this demo is real money, and nothing can be withdrawn.

## Run it

```sh
npm install
npm run dev
```

Open the URL Vite prints. The in-game **i** button holds the paytable, the rules, and the controls. Pays follow the bet you have selected.

## Sound effects

The speaker button next to the language selector toggles sound effects and remembers the choice in this browser. Sound starts only after an interaction with the game. Effects accompany spins, symbol landings, winning cascades, scatter reveals, bonus awards, retriggers, winning bonus totals, maximum wins, and collection. Cascades and scatters rise in pitch as they progress. A zero-payout feature does not play a winning finale.

The effects are original PCM sounds synthesized in `src/audio/effects.ts`, with no downloaded recordings or extra audio dependencies. `src/audio/gameAudio.ts` lazily creates a Web Audio context, caches buffers, controls playback, and limits the output level. Rapid repeated cues fade out their predecessors, and returning from a background tab never replays missed effects. Hiding the tab stops playback; unmounting the game closes its context. Browsers without audio support or permission can still play the game.

Audio tests check waveform bounds and envelopes, gesture activation, preference persistence, background handling, buffer reuse, cleanup, and the gameplay events that trigger the sounds. Device-specific playback quality and browser audio policies still benefit from a listening check on the target device.

## How a round works

The grid is 6 columns by 5 rows. A cluster is five or more matching symbols that share a side. Corners do not connect. Winning symbols are removed, the ones above drop down, and new symbols fall in from the top until nothing else pays. The base game pays at 1×.

The aurora does not pay and does not join a cluster. Auroras that are still on the grid when the tumbles finish award free spins: 4 award 20, 5 award 25, and 6 or more award 30. The same count can award more spins during the feature, up to 50 spins in total.

The feature starts at 5×. Every winning tumble adds 1, and that multiplier carries into the next free spin. When the free spins end, the total stays on screen until you press Collect.

With an account, your first visit each day adds €50 in play money. Bets range from €0.20 to €160. Auto pauses briefly between spins. Turbo starts the next one as soon as the last one finishes. Both stop at the end of a feature until you collect.

## Accounts and play money

The **Top wins** board shows one winning record per bet size, ordered by payout multiplier (`win / bet`) rather than the euro amount. It includes the player, payout, bet, and multiplier. Equal multipliers are ordered by the larger payout; tied wins at the same bet retain the earlier stored record. The separate **Leaderboard** still shows each player's biggest monetary win across all bets. Existing stored wins are reused without a database migration.

With the Cloudflare database connected, accounts receive €50 on their first login or resumed visit of each Estonian calendar day (`Europe/Tallinn`). Existing balances and winnings remain. Missed days earn nothing; refreshing or signing in on another device does not earn another grant that day. New accounts start with that day's €50, regardless of any balance saved in the browser. The static Vite demo retains its local manual deposits for development.

When less than the minimum €0.20 bet remains, **Ask for more** sends a request to `krispihlak56@gmail.com`. Players can include an optional message of up to 200 characters, which is included as plain text in the email. One request can be pending per account. The email opens a page where the owner enters an amount in euros and confirms it. Previewing the link does not grant anything, and confirming twice does not grant twice. Links expire after seven days. The waiting game checks for approval every ten seconds while visible; returning to the tab also refreshes the balance.

Accounts, daily grants and requests are stored in D1. The additional tables are created automatically; existing account balances are preserved. Grants are accounted for separately from gameplay saves so a delayed save cannot overwrite an approval. As before, gameplay runs in the browser: this is a casual play-money game, not a server-verified currency ledger.

### Enable request emails

The feature is implemented, but sending requires a verified sender domain and email binding. Until configured, requesting money displays an error and allows retry; no request is left stuck.

1. Onboard a domain in [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/configuration/domains/).
2. Verify `krispihlak56@gmail.com` as a [destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/).
3. Add a binding and variables to `wrangler.jsonc`, replacing the example sender and site origin with your own:

```json
{
  "send_email": [
    { "name": "EMAIL", "destination_address": "krispihlak56@gmail.com" }
  ],
  "vars": {
    "EMAIL_FROM": "manguraha@your-domain.example",
    "APP_ORIGIN": "https://your-site.example"
  }
}
```

Merge those fields into the existing configuration, preserving the database and asset settings. `APP_ORIGIN` is the canonical site address used in approval links. The recipient is fixed on the server; players cannot choose another destination. Keep approval links private: possession of a link authorizes that one request.

After configuring and deploying, test one request from a depleted account, choose an amount from the email, and confirm the waiting game receives it. Local automated tests use a fake email sender and real SQLite; they do not send real email. See the [Workers email API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) for binding details.

## Randomness and the math

Live spins use the Web Crypto generator (`crypto.getRandomValues`). A draw that would fall in the leftover tail of the 32-bit range is thrown away and taken again, so a symbol bag that is not a power of two does not favor the low numbers. Web Crypto is a cryptographic generator. A gaming-lab certificate is a separate report from a test house, and this project does not have one.

The unit tests replay fixed seeds through the pay model. They check that symbols land in proportion to their weights, and that return, hit rate, and bonus rate on long samples stay inside the band the model was tuned for. The math does not import the renderer, so those checks run without a canvas.

## Portfolio inquiries

`POST /api/contact` serves the contact form on the separate `KrisPihlak.github.io` portfolio. It reuses this Worker's `EMAIL` and `DB` bindings and sends from `CONTACT_EMAIL_FROM` (`portfolio@krismas.dev`) to the fixed, verified owner address. The visitor's validated email is set as Reply-To. No contact messages or reply addresses are stored in D1.

The endpoint supports CORS only for `https://krismas.dev` and `https://www.krismas.dev`. It requires JSON, bounds the request body to 16 KiB, validates field sizes, and ignores a honeypot field. Atomic D1 counters cap send attempts at three per connecting IP per UTC hour and fifty overall per UTC day. IPs are stored only as time-bucketed hashes, and expired counters are removed on later requests. Failed mail attempts also consume quota. Sending or database errors fail closed with a retryable response.

Deploy this backend before the portfolio frontend. No new DNS or mail-provider setup is required when the existing sender domain, owner destination, email binding and D1 binding are already working. Contact tests use a fake email sender and real SQLite; they never send actual email.

## Project

Vue 3 and TypeScript draw the page. PixiJS draws the board. Vitest covers the engine, the math samples, and the shell.

```sh
npm run test:unit
npm run type-check
npm run build
```
