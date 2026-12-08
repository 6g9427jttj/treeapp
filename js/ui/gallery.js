import { get, keys } from '../data/store.js';
export async function showGallery(dialog, list) {
  list.replaceChildren();
  for (const day of await keys('photos')) {
    const fig = document.createElement('figure'), img = new Image(), cap = document.createElement('figcaption');
    img.src = await get('photos', day);
    img.alt = `Tree on ${day}`;
    cap.textContent = day;
    fig.append(img, cap);
    list.append(fig);
  }
  if (!list.children.length) list.textContent = 'No photos yet.';
  dialog.showModal();
}
