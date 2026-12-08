// Open-Meteo, no API key. Location is rounded and only used for this request.
export function localWeather() {
  return new Promise((resolve) => {
    const none = { snowing: false, latitude: 50 };
    if (!navigator.geolocation) return resolve(none);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const lat = coords.latitude.toFixed(1), lon = coords.longitude.toFixed(1);
      try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=snowfall`);
        const data = await r.json();
        resolve({ snowing: data.current.snowfall > 0, latitude: Number(lat) });
      } catch { resolve({ ...none, latitude: Number(lat) }); }
    }, () => resolve(none), { timeout: 8000 });
  });
}
