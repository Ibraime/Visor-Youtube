# Visor-Youtube

A personal YouTube playlist manager: save videos, tag them, search and filter them, and watch them in a built-in player with keyboard shortcuts. Built with plain **JavaScript**, **Firebase** (Authentication, Firestore, App Check) and deployed on **Google Cloud Run** with nginx.

**Live demo:** https://mi-visor-youtube-web-1085974792540.us-central1.run.app

The public page is a read-only demo with sample videos; only the owner's Google account can edit the real list.

![Video list](docs/screenshots/list.jpg)

## Features

- **Video list** with thumbnails, tags and drag-and-drop ordering (SortableJS); the order is saved in Firestore.
- **Search and tag filter** over the whole list.

  ![Filtering by tag](docs/screenshots/filter.jpg)

- **Built-in player** (YouTube IFrame API) with keyboard shortcuts:

  | Key | Action |
  |---|---|
  | `A` / `D` | Previous / next video |
  | `W` / `S` | Volume up / down |
  | `Q` / `E` | Back / forward 10 seconds |
  | `R` | Restart the video |
  | `Z` | Loop |
  | `X` | Shuffle |
  | `Esc` | Close the player |

  ![Player with the shortcut bar](docs/screenshots/player.jpg)

- **Add, edit and delete** videos from a YouTube link.
- **Import** a list of videos from a JSON file (`[{ "videoId", "title" }]`) or any text with YouTube links; videos already in the list are skipped and everything is written in a single batch.
- **Responsive:** the header and the grid adapt to phones.

  <img src="docs/screenshots/mobile.jpg" alt="Phone view" width="260">

## Security

The first version used a secret word in the URL to unlock the owner's list. It was rewritten to:

- **Google sign-in** (Firebase Authentication). The owner is identified by their Google account ID.
- **Firestore security rules** ([`firestore.rules`](firestore.rules)): only the owner's account can read or write, and every document is validated (video ID format, field names, text lengths). Visitors get the sample list from the page itself and never touch the database, so nobody else can create documents or run up costs.
- **App Check** with reCAPTCHA Enterprise, enforced for Firestore and Authentication: requests that don't come from this page are rejected.
- **No `innerHTML` with user data:** the video cards are built with DOM methods and `textContent`, so a title can't inject HTML or scripts.
- **API key restricted** to the app's websites in Google Cloud. The Firebase config in `script.js` is public by design; the rules and App Check are what protect the data.

## Project structure

| Path | Content |
|---|---|
| [`app/index.html`](app/index.html) | Page layout (Tailwind CSS from CDN, Font Awesome) |
| [`app/script.js`](app/script.js) | All the logic: Firebase, list, filters, player, import |
| [`app/style.css`](app/style.css) | Custom styles, including the Google sign-in button |
| [`firestore.rules`](firestore.rules) | Firestore security rules |
| [`Dockerfile`](Dockerfile) | nginx image for Cloud Run |

## Deployment

The app is a static site served by nginx in a container on Cloud Run:

```
gcloud run deploy mi-visor-youtube-web --source . --region us-central1
```

The Dockerfile makes nginx listen on port 8080 (the port Cloud Run expects) and adds `Cache-Control: no-cache`, so browsers always check for a new version. `index.html` loads `script.js?v=N` and `style.css?v=N`; the number goes up with every change so nobody keeps an old script.

The Firestore rules are published from the Firebase console (Firestore Database → Rules).

To run it on your own Firebase project, change `firebaseConfig`, `OWNER_GOOGLE_UID`, `OWNER_DATA_UID` and `APP_CHECK_SITE_KEY` in `script.js`, and the two IDs in `firestore.rules`.

## Running it locally

Any static server works, for example:

```
cd app
python -m http.server 8000
```

On `localhost`, App Check uses a debug token: the browser console prints it the first time, and it has to be registered in the Firebase console (App Check → Manage debug tokens) to sign in as the owner locally.
