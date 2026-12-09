# Treestake

Plant a tree in augmented reality, right in your phone's browser. It only grows when you take a break outside with it.

**[Open the demo](https://6g9427jttj.github.io/treeapp/)** (on your phone)

## How to play

1. Tap **Open camera** and allow camera and motion access.
2. Aim at the ground and tap **Plant here**.
3. Take your break (30 seconds for now, planned: 10 minutes).
4. Tap **Water**, then tilt the phone to pour. Drops that hit the tree help it grow, up to 100 water a day.
5. Sometimes a bird lands beside your tree and waits. Tap it to pet it.
6. Tap **Take photo and pack**. The tree goes into your backpack.
7. Next time, line up with the photo of your last spot and open the portal, or plant somewhere new.

The tree grows from a sapling into a full tree, changes with the seasons and gets snow when it snows where you are, if you turn on local weather in Settings (⚙).

## Privacy

- The camera picture is processed on your phone and is never uploaded.
- Your tree and photos are stored only in this browser. You can delete photos in the **Gallery**. Clearing website data deletes everything.
- Location and weather are off by default. Without them, seasons follow the northern hemisphere.
- If you turn on local weather and allow location, it is rounded to one decimal (roughly 11 km) and sent to [Open-Meteo](https://open-meteo.com/en/terms) to check for snow. Open-Meteo may log it, with your IP address, for up to 90 days.
- The demo is hosted on GitHub Pages, so GitHub sees visitors' IP addresses.

## Run your own

Put the repository on any HTTPS static host. There is no build step and no server.

| Address option | Effect |
| --- | --- |
| `?demo` | Growth demo: set age, season, thirst and snow by hand, or call the bird. Your real tree is untouched |
| `?test` | 6 second break, no daily water limit |
| `?fov=67` | Camera field of view (long side) |
| `?lag=50` | Milliseconds the camera picture trails the motion sensors |

## How it works

| Path | Contents |
| --- | --- |
| `js/ar/` | Camera, 3D scene, tree model and ground tracker |
| `js/game/` | Growth and season rules |
| `js/data/` | Browser storage and weather |
| `js/ui/` | Gallery |
| `vendor/` | three.js 0.160.0 (MIT) |

The motion sensors give the direction the phone points. The ground tracker follows texture such as grass or gravel to estimate how far you walked. It assumes the phone starts about 1.4 m high, and holds the last position on a blank floor.

## Limits

Being outside is on trust. Friends and apples are not built yet.

## Credits and licence

[GPL-3.0](LICENSE). Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0, free for non-commercial use). 3D by [three.js](https://threejs.org/) ([MIT](vendor/three.LICENSE)).
