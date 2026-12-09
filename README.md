# Treestake (version 2)

[Demo Website](https://6g9427jttj.github.io/treeapp/)

Upload this folder to an HTTPS static host (GitHub Pages, Netlify) and open it on your phone.
The break is 30 seconds for now (planned: 10 minutes). Add ?test to the address for a 6 second break.

Loop: plant outside, short break, photo, tree jumps into the backpack,
next time line up the photo and open the portal.

Watering: tap Water. A watering can shows at the bottom of the screen and pours water that falls to the ground.
Tilt the phone down to pour more, up to pour less. Drops that hit the tree make it grow.
The button stays on until you press it again. The tree only takes 100 water per day; ?test removes that limit.

Placement: the phone sensors give the direction, and a small ground tracker (js/ar/tracker.js) follows the
ground in the camera picture to find out how far you walked. The tree stays on the spot where it was planted,
and gets bigger and lower in the picture as you come closer. It needs some texture on the ground (grass, gravel,
pavement) and assumes the phone starts about 1.4 m high; after that it measures the height too, so crouching or standing up works. On a blank floor it keeps the last position.
Fine tuning in the address: ?fov=67 (field of view of the camera's long side) and ?lag=50 (milliseconds the
camera picture trails behind the sensors).

"Outside" is on trust. Data stays in this browser. Not yet built: friends, apples.
Weather: Open-Meteo (free for non-commercial use).
