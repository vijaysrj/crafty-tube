# Crafty Tube 🎨

Fun, safe art and craft videos for kids, gathered from hand-picked kid-friendly YouTube channels.
Drawing, painting, paper and origami, clay, recycled crafts, yarn and beads, and holiday crafts.

- **Live:** https://crafty-tube.vercel.app
- Installable on phones and desktops (PWA): open it, then "Add to Home Screen".
- Videos play with YouTube's privacy-enhanced embed (`youtube-nocookie.com`), no related-video rabbit holes.
- Favourites ("My Craft Box") and watched marks are kept on the device only.

## How it works

`api/videos.ts` is a Vercel function that reads the public RSS feed of each channel in its `CHANNELS`
list (no API key), checks the feed really belongs to that channel, drops titles with words on a block list,
and sorts each video into categories by keywords. The CDN caches the result for 6 hours.

To add or remove a channel, edit `CHANNELS` in `api/videos.ts`.

## Develop

```bash
npm install
npm run dev      # front end only; /api/videos needs `vercel dev`
npm run build
```

Stack: React + TypeScript + Vite + Tailwind, same as vadivelu-tube.
