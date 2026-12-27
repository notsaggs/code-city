<p align="center">
  <a href="https://notsag.art/code-city/"><img src="social.png" alt="A road sign that says Your GitHub as a city, next to an island full of buildings" width="840"></a>
</p>

# Your GitHub as a city

Type a GitHub name and its code becomes a 3D city. Every file is a building, every folder a district and documents are parks. Watch it grow from the first commit, then fly over it, drive through it or walk its streets.

**[Build yours](https://notsag.art/code-city/)**. It's free, and there is nothing to install or sign in to.

![The city of Excalidraw growing from 2020 to today, and a plane between its towers](docs/demo.gif)

## What you can do

- **Build any public code.** A person, an organization or a single repository.
- **Watch it grow.** Move through the history and see every building go up.
- **Go in.** Take the plane, the car, walk, or bunnyhop with a karambit.
- **Read the city.** Click a building to see its file. Color them by language, age, last change or number of changes.
- **Share it.** Save a video of up to 24 seconds, a postcard or an A3 poster at 300 dpi.

| Fly | Walk | Bhop |
| --- | --- | --- |
| ![A small red plane between green towers](docs/fly.jpg) | ![A street at dusk with lit shops](docs/street.jpg) | ![A karambit in first person over an avenue](docs/bhop.jpg) |

## Make your city

Open the [page](https://notsag.art/code-city/), or `index.html` from your disk. Type a name or `owner/repository` and choose **Build my city**.

| What you type | What the city has |
| --- | --- |
| A repository | Its files today, up to 4,000, and how they grew, from up to nine moments of its history |
| A person or an organization | Up to 40 public repositories, those with the most stars first, each one appearing on the day it was created |
| Nothing: **Open a folder** | The files of a folder on your computer. Only names and sizes are read, and they stay in the page |

The address of the page is the link to share: `?name` or `?owner/repository`.

There is no server: your browser asks GitHub directly. GitHub answers 60 requests an hour to each connection without a key. A city usually needs up to 11, because the rest comes from the public copy at [jsDelivr](https://www.jsdelivr.com). Cities you already made are kept in the browser for six hours.

### Every commit, or a private repository

```
node cli.js path/to/repo -o my-city.html
```

It needs Node and Git, and no packages. The page it makes holds file names, sizes and dates, never the code itself. Every commit is read, so the history is exact.

## Controls

| Mode | Keys |
| --- | --- |
| Fly | Arrows or WASD to steer, Shift to go faster. Q and E to roll, or to loop while you climb |
| Drive | Arrows or WASD, Space to brake, Shift to go faster |
| Walk | WASD, Shift to run, Space to jump. Click to look with the mouse and Escape to let it go |
| Bhop | Hold Space or use the wheel to hop. In the air let go of W, hold A or D and move the mouse to the same side to gain speed. F to inspect, click to slash, right click to stab. `[` and `]` change the sensitivity |
| Sound | M, or the button with the speaker |

On a phone there is a joystick on the screen. Escape leaves the city.

## How it works

- **One HTML file** with [three.js](https://threejs.org), and no game engine.
- **Built from numbers.** Buildings, cars, people, trees and the plane are made in [`src/kit.js`](src/kit.js). The knife is the only 3D model that was downloaded.
- **Rooms that don't exist.** Each window is flat, and a shader works out what you would see inside (interior mapping).
- **Only what you see is drawn.** The city is split into blocks, with simpler models in the distance.
- **Bunnyhopping with the public settings of Counter-Strike 2**, in steps of 1/64 of a second: `sv_airaccelerate 12`, `sv_air_max_wishspeed 30`, `sv_gravity 800`.

The city shows files that exist today, so the ones deleted along the way don't appear in the past. Between two moments of a repository read from GitHub, the page only knows that a file appeared, so it spreads those dates evenly. Excalidraw, Flask and Express have the exact day. WordPress is a photo of its 40 repositories with the most stars, saved with `node save.js WordPress`. Linux is too big for a building per file, so there every building is a folder. It comes from the file lists of 21 versions, from 0.01 to 7.4, and what happened between two of them is spread evenly.

## Work on the code

Edit `src/`, never the built `index.html`.

```
npm run build
npm test
```

| File in `src` | What it does |
| --- | --- |
| `github.js` | Reads a person or a repository from GitHub and jsDelivr |
| `layout.js` | Decides where every district, street and building goes |
| `kit.js` | Models: people, cars, trees, the plane |
| `scene.js` | Draws the city, its light, its water and its traffic |
| `ride.js`, `bhop.js` | Flying, driving, walking and bunnyhopping |
| `knife.js` | The karambit and its animations, painted with the languages of the project |
| `sound.js` | The engine, the wind, the sea and the birds, made with oscillators and noise |
| `movie.js` | The video, the postcard and the poster |
| `app.js` | The page: the sign, the bar and the panels |

To host your own copy, put `index.html` and `social.png` on any static host. Write its address in `"homepage"` in `package.json` and build again.

## Credits

- [Karambit](https://sketchfab.com/3d-models/karambit-dfd7606f189a413681305a39b8841ce8) by Diamonddogkz, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was turned, compressed and its blade painted again.
- [three.js](https://threejs.org) and [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), both MIT, load from a CDN. The typeface is [Overpass](https://github.com/RedHatOfficial/Overpass).

Not affiliated with GitHub or Valve.
