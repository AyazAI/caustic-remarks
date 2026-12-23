# Caustic Remarks

**A clear tile that bends sunlight into your picture.**

![A clear tile in a red frame slides away from a sheet of paper, and the light behind it gathers into a Vermeer portrait. The tile turns round to show it is only bumps. A fish is drawn and the light follows.](demo.gif)

> **Nobody has made one from this page yet.** Everything here is a simulation. If you make one, please open an issue with a photo, even if it comes out blurry.

> **This is a magnifying glass. Treat it like one.** Past the paper, the light from the Vermeer tile gathers to about 50 times the strength of plain sunlight. That can start a fire. Never leave a tile in a sunny window, never look through it at the sun, and cover it when you put it down. The page works out the hottest spot for every tile.

## Try it

Open the [live page](https://ayazai.github.io/caustic-remarks/), or download `index.html` and open it. It is one file. It needs no server, no account and no internet, and your photos stay on your device.

- **Pick a picture**, draw one, type words or use a photo.
- **Slide the tile** back and forth to watch the picture gather and fall apart.
- **Set the size and distance.** The sun is not a point, so it blurs everything a little: 1.9 mm at 20 cm. Closer is sharper but needs steeper bumps.
- **Add polishing mistakes** and see how quickly they spoil it. Lumps a few thousandths of a millimetre high already show.
- **Save the tile** as an STL, or as a 16-bit height map for a CNC router.

## How it works

There is no AI in it. It is geometry, in plain JavaScript.

1. **Decide where the light goes.** Bright parts of the picture need light from a bigger patch of tile, dark parts from a smaller one. The page finds the plan that moves the light the shortest total distance. This is called optimal transport, and it uses the back-and-forth method of Jacobs and Léger. One nice result is that no two rays cross before they reach the paper.
2. **Bend it there.** Each spot on the tile needs a certain slope to send its light to the right place. Snell's law gives the slope, and the slopes are joined into one smooth surface.
3. **Check it.** The page traces light through the finished surface, fixes what missed, and repeats.
4. **Draw the light.** The picture on the paper is not pasted on. The graphics card sends light through the bumps and blurs it by the width of the sun.

## Is it right?

| Check | Result |
|---|---|
| A million random sunbeams through the triangles of the saved STL, with separate code. 2 pictures, 3 sizes each | the light matches the picture, correlation 0.997 to 0.999 |
| The same light compared with a mirrored picture | much worse, so the tile is the right way round |
| The STL | a closed solid, no gaps |
| Light drawn on the page against the picture you asked for | 0.98 or better for the three paintings and the words |

`node test/tile.test.js` checks the files. `node test/page.test.js` drives the real page and needs Playwright.

## Making one

These are steps other people have used for tiles like this. We have not tried them.

1. Cut it from clear acrylic on a CNC router with a small ball-nose bit, or print it in clear resin.
2. Wet-sand the bumpy side with finer and finer paper, then polish it until it is as clear as a window. Go gently, because the bumps are the picture.
3. Mount it in a card frame bigger than the tile, so the paper behind is in shade.
4. Point the flat side straight at the sun, with the bumps facing the paper. Measure the distance from the bumpy side.

In the STL the flat side is down and the bumps are up. In the height map, black is the lowest point and white the highest, and the file name says how many millimetres that is.

Good write-ups of real ones: [Matt Ferraro](https://mattferraro.dev/posts/caustics-engineering) cut a 10 cm cat from acrylic, and [Huanyu Ren](https://fab.cba.mit.edu/classes/863.25/people/HuanyuRen/3dprinting.html) printed one in resin.

## What it can't do

- It assumes acrylic (it bends light by 1.49), and a tile facing the sun squarely.
- Sunlight can't draw fine detail. A 10 cm tile at 20 cm has room for about 50 dots across.
- Shadows are never fully black, because the solver keeps a little light everywhere.
- It ignores light lost to reflections and dust.
- It has only been tested in Chrome, on a computer with no graphics card, so speed on a real phone is unknown.

## Others who got here before

- [High-contrast Computational Caustic Design](https://infoscience.epfl.ch/record/201509) (Schwartzburg and others, EPFL, 2014) is the research this follows. They milled and polished real ones.
- [causticsEngineering](https://github.com/MattFerraro/causticsEngineering) by Matt Ferraro does it in Julia and explains it beautifully.
- [Caustic Studio](https://github.com/Backfire-22/CausticStudio) is a fuller tool that you install, with mirrors as well as lenses. If you are serious about making one, look at it too. No code from it is used here.
- [fast_caustic_design](https://github.com/dylanmsu/fast_caustic_design) is a command-line version.

EPFL also holds [a US patent](https://patents.google.com/patent/US9576553) on a way of designing surfaces like this, listed as active until 2035. If you want to sell tiles, check that first.

## Build

`npm install`, then `node build.js` puts everything in `src/` into `index.html`.

## Credits

The paintings are *Study of a Young Woman* (Vermeer), *Under the Wave off Kanagawa* (Hokusai) and *Self-Portrait with a Straw Hat* (Van Gogh), all public domain, from [The Met's Open Access collection](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access). Drawn with [three.js](https://threejs.org) (MIT). Fonts are Monoton and Rethink Sans, under the SIL Open Font License.

Code is MIT.
