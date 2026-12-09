import { get, keys, remove } from '../data/store.js';

// Lists the daily photos and the portal photo, each with its own delete button.
export async function showGallery(dialog, list, onDelete) {
  async function draw() {
    const items = (await keys('photos')).map((day) => ({ store: 'photos', key: day, label: day, alt: `Tree on ${day}` }));
    if (await get('files', 'portal')) items.push({ store: 'files', key: 'portal', label: 'Portal photo (marks your last spot)', alt: 'Where your tree last stood' });
    const figures = [];
    for (const item of items) {
      const fig = document.createElement('figure'), img = new Image(), cap = document.createElement('figcaption'), del = document.createElement('button');
      img.src = await get(item.store, item.key);
      img.alt = item.alt;
      cap.textContent = item.label;
      del.type = 'button';
      del.textContent = 'Delete photo';
      // Ask on the button itself: a system pop-up can freeze the camera on iPhone.
      del.onclick = async () => {
        if (del.textContent === 'Delete photo') { del.textContent = 'Tap again to delete for good'; return; }
        await remove(item.store, item.key);
        onDelete?.(item.key);
        await draw();
      };
      fig.append(img, cap, del);
      figures.push(fig);
    }
    list.replaceChildren(...figures);
    if (!figures.length) list.textContent = 'No photos yet.';
  }
  await draw();
  dialog.showModal();
}
