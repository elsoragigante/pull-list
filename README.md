# Pull List

A private list of the comics and manga you still need to get. It answers two questions: what is new since you last checked, and what is left to get. Double-click **`index.html`** to open it. There is no server, no account, nothing to install and no build step.

<img src="icons/new-issue.png" width="160" alt="The Pull List icon: a comic book with a red burst">

![The To get page: new releases on top, and what is still to get for each series below](docs/to-get.jpg)

*The list and dates shown are made up. Covers belong to their publishers.*

It is not a catalog. If you keep your files in [Komga](https://komga.org), the app can read what is there and check things off for you.

## Using it

- **Following**: search for a series, choose what you collect and where you start, and press **Follow**. Volumes, chapters and issues can be mixed. Chapters that are inside a volume you have, or one on your list, are left off. A new volume that only repeats chapters you have is offered instead of added.
- **To get**: new releases are at the top, and everything still to get is below. Press **Got it** or **Skip**, or check off several at once. **Undo** reverses any of it, and so does Cmd+Z. **Got** and **Skipped** let you change your mind later.
- **Check now** looks for new releases. The app also checks when you open it, once a day at most. You can turn that off in Settings.
- Your list works offline. Checking, searching and covers need the internet.
- If a release is missing, add it yourself: **Following**, **More**.

![The Following page: each series with what to collect and where to start](docs/following.jpg)

## Where releases come from

| Source | Used for | Key |
| --- | --- | --- |
| Wikipedia | Manga volumes with English release dates, and the chapters in each | No |
| Open Library | Collected books, and covers | No |
| Comic Vine | Comic issues and books, with store dates and covers | Yes, free |
| AniList | Manga titles and series covers | No |

For single comic issues, get a free key at [comicvine.gamespot.com/api](https://comicvine.gamespot.com/api/) and paste it into **Settings**. People keep these lists up by hand, so a date can be late or wrong.

## Connecting Komga

Komga refuses pages like this one until you allow them.

1. On the computer that runs Komga, open or create `application.yml` in Komga's settings folder: usually `.komga` in your user folder, or the folder mapped to `/config` with Docker. Add this and restart Komga:

   ```yaml
   komga:
     cors:
       allowed-origins: "null"
   ```

   `"null"`, with the quotes, is what a browser calls a page opened from a file. A web page could use the same opening while you are signed in to Komga, so only do this if Komga stays on your home network.
2. In Komga, open your account settings and make an API key.
3. In Pull List, open **Settings** and fill in Komga's address and the key.

To leave Komga as it is, sign in to it in your browser, open its address followed by `/api/v1/books?unpaged=true`, save the page as a file, and load that file in **Settings**.

The app only reads from Komga. File names decide the numbers: `v01`, `Vol. 01` and `TPB 01` are volumes or books, and `012` or `#12` is a chapter or issue. Annuals and specials are left out.

## Your data

- Everything is saved in your browser as you go, on this computer only. Another browser starts empty, and clearing the browser's website data erases it.
- **Back up** (or Cmd+S) downloads a copy, `pull-list-YYYY-MM-DD.json`. A red dot on the button means a backup is due. **Restore a backup** in Settings loads one.
- **Export spreadsheet** in Settings downloads the whole list as a CSV file for Numbers or Excel.
- Your Comic Vine key, Komga key and Komga address stay in your browser. They are never in a backup, a spreadsheet or this repository.

## Giving it a Mac icon

The app's icon is `icons/new-issue.png`. The `icons` folder also has seven alternatives, each as a PNG and an SVG.

1. In Finder, right-click `index.html` and choose **Make Alias**. Put the alias wherever you like, such as the Desktop, and name it Pull List.
2. Open the PNG in Preview, then press Cmd+A and Cmd+C.
3. Click the alias, press Cmd+I, click the small icon at the top of the window that opens, and press Cmd+V.

## Moving to a new version

Press **Back up** first, replace the folder with the new one in the same place, and open it. If it opens empty, restore the backup.

The typeface is Archivo, under the SIL Open Font License (`fonts/LICENSE.txt`).
