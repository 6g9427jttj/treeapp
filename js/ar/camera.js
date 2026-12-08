export async function openCamera(video) {
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  await video.play();
}
// Crop like CSS object-fit: cover, so photos line up with the live view.
export function capture(video, overlay) {
  const c = document.createElement('canvas');
  c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext('2d');
  const k = Math.max(c.width / video.videoWidth, c.height / video.videoHeight);
  const w = video.videoWidth * k, h = video.videoHeight * k;
  g.drawImage(video, (c.width - w) / 2, (c.height - h) / 2, w, h);
  if (overlay) g.drawImage(overlay, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
