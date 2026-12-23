/** Загрузка каталогов картин и киноплёнок. */
async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadGalleryData() {
  const loadErr = document.getElementById('loadError');
  let GALLERY = {};
  try {
    const res = await fetchWithTimeout('gallery.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    GALLERY = await res.json();
    console.log('Загружено художников:', Object.keys(GALLERY).length);
  } catch (e) {
    loadErr.textContent = 'Не удалось загрузить gallery.json.\nЗапусти: python generate_gallery.py\nЗатем обнови страницу.';
    console.error(e);
  }

  const paintings = [];
  for (const artist in GALLERY) {
    for (const file of GALLERY[artist]) {
      paintings.push({ artist, file, src: `images/${artist}/${file}` });
    }
  }
  console.log('Всего картин:', paintings.length);

  let MOVIES = [];
  try {
    const movieRes = await fetchWithTimeout('movies.json');
    if (movieRes.ok) {
      const movieData = await movieRes.json();
      MOVIES = Array.isArray(movieData) ? movieData : (Array.isArray(movieData.movies) ? movieData.movies : []);
    }
  } catch (e) {
    console.info('movies.json пока не найден. Кинозал откроется без плёнок.');
  }
  console.log('Загружено плёнок:', MOVIES.length);
  return { GALLERY, paintings, MOVIES };
}
