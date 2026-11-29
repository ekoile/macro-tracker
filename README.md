# Macro Tracker

An iPhone app you install from Safari to your Home Screen. It works fully offline, needs no account, and keeps all data on your phone.

Enter your **total weight** and **lean body mass** (both in pounds) and it shows:

- **Total protein** (grams)
- **Total fat** (grams)
- **Total carbs** (grams)
- **Carb range** (grams to grams)

All results show one decimal place. Save an entry with its date to build a **history**, so you can see how your numbers change over time.

## Features

- **Live results** that update as you type.
- **Checks your inputs.** The app shows no results and won't save while the numbers can't be right: a blank or zero value, lean body mass that isn't less than total weight, or numbers that leave no room for carbs. A short message says what to fix.
- **Dated history:** one entry per date. You can save today's entry or pick an earlier date. Saving to a date that already has an entry asks before replacing it. Each entry shows its change since the previous entry.
- **Chart** of weight, lean body mass, protein, fat or carbs over time, with first, latest and total change.
- **CSV export** for Google Sheets, plus **full backup and restore**.
- **Dark mode:** automatic, or choose light or dark in Settings.

## The formula

```
S  = 370 + (21.6 × (LBM lbs ÷ 2.2))
V  = S × 1.5
A  = 1 × LBM lbs          → total protein (g)
B  = 0.2 × total lbs      → total fat (g)
X  = A × 4
F  = B × 9
W  = X + F
Y  = V − W
D  = Y ÷ 4                → total carbs (g)
C1 = D × 0.75             → carb range low (g)
C2 = D × 0.8              → carb range high (g)
```

Every step uses full precision. Rounding to one decimal place only happens when a number is shown. The formula lives in `js/logic.js` (`calculate`).

## Putting it on your iPhone

1. **Make the repo public (one time).** On GitHub, open the repo → **Settings → General** → *Danger Zone* → **Change visibility** → **Public**. Free GitHub Pages hosting needs a public repo.
2. **Turn on hosting (one time).** **Settings → Pages** → *Build and deployment* → Source: **Deploy from a branch**. Pick the branch that holds this code (e.g. `main`), folder **/ (root)**, and click **Save**. After a minute or two the page shows your link, e.g. `https://ekoile.github.io/macro-tracker/`.
3. **Install it.** Open that link in **Safari** on your iPhone, tap the **Share** button, then **Add to Home Screen**.
4. **Use it from the Home Screen icon.** After the first open it works with no internet at all.

> Use the Home Screen app, not a Safari tab. The installed app keeps its own data, separate from Safari.

### Exporting to Google Sheets
Settings → **Export CSV** → in the Share sheet choose **Save to Files** (or the Google Drive app). Then in Google Sheets: **File → Import → Upload**.

### Backups
Your data lives only on the phone. Use Settings → **Back up everything** now and then, and save the file to iCloud Drive or Files. **Restore from backup** brings everything back, for example on a new phone.

## Development

Plain HTML/CSS/JavaScript with no build step and no dependencies.

```sh
npm test          # unit tests for the formula, input checks, rounding, history, CSV and backup
npm run serve     # serves the app at http://localhost:8080
```

When you change any app file, bump `VERSION` in `sw.js`. That makes installed phones download the update; the app then shows an "update ready" message.
