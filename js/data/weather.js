// Local weather is off unless the player turns it on in Settings.
export const weatherOn = () => localStorage.getItem('weather') === 'on';
export const setWeatherOn = (on) => localStorage.setItem('weather', on ? 'on' : 'off');

// Open-Meteo, no API key. Location is rounded and only used for this request.
// Resolves to null when weather is off or the location is not available.
export function localWeather() {
  return new Promise((resolve) => {
    if (!weatherOn() || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (!weatherOn()) return resolve(null); // switched off while waiting: send nothing
      const lat = coords.latitude.toFixed(1), lon = coords.longitude.toFixed(1);
      try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=snowfall`);
        const data = await r.json();
        resolve({ snowing: data.current.snowfall > 0, latitude: Number(lat) });
      } catch { resolve({ snowing: false, latitude: Number(lat) }); }
    }, () => resolve(null), { timeout: 8000 });
  });
}
