# Krillion Studio

Build and play custom Krillion dives in your browser. Choose **Edit this dive** to change the starter or **New dive** to start fresh. Enter prompts, accepted answers, and rarity tiers, then choose **Save & play**. Turn off the 25-second timer when staging marketing captures.

**My dives** lists games saved in this browser on this origin. The Pages site serves the editor and starter dive. Custom games stay in local browser storage. Choose **Share → Copy link** to send a playable snapshot, or **Export file** for a backup. Recipients can use **My dives → Import file** and **Save & play** to add a separate copy.

## Local preview

For a worked example, read the [guide to custom Krillion questions and marketing videos](https://mindlesstruffle.github.io/krillion-studio/custom-krillion-guide/).

Run preview.cmd on Windows, or run the following command from the repository root. Open http://127.0.0.1:8765/.

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

## Source and hosting

GitHub Pages serves docs/ from main. No build step or backend is required.

Krillion stage artwork, sprites, descent rendering, and game-screen styles come from [Krillion](https://krillion.io/). The renderer in docs/vendor/ is adapted for local asset paths, custom prompt counts, and the default krill character. VT323 is distributed with its SIL Open Font License in docs/assets/OFL.txt.
