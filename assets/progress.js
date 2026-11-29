export const labels = { full: 'Вспомнил', partial: 'Частично', missed: 'На повторение' };
const key = 'arpine-trainer-progress-v1';
const project = 'arpine-trainer';
const edition = 'savelyev-2020-3';

export function validateProgress(value) {
  if (!value || value.project !== project || value.edition !== edition || value.version !== 1 ||
      !value.ratings || typeof value.ratings !== 'object' || Array.isArray(value.ratings)) {
    throw new Error('Нужен файл прогресса Arpine Trainer для 3-го издания Савельева.');
  }
  const ratings = {};
  for (const [id, entry] of Object.entries(value.ratings)) {
    if (!/^ch\d{2}-q\d{3}$/.test(id) || !entry || !Object.hasOwn(labels, entry.rating) ||
        !Number.isSafeInteger(entry.updatedAt) || entry.updatedAt < 0) {
      throw new Error('Файл содержит некорректные оценки. Загрузка отменена.');
    }
    ratings[id] = { rating: entry.rating, updatedAt: entry.updatedAt };
  }
  return ratings;
}

export function mergeRatings(current, incoming) {
  const merged = { ...current };
  for (const [id, entry] of Object.entries(incoming)) {
    const previous = merged[id];
    // The stable tie-break makes repeated imports independent of their order.
    if (!previous || entry.updatedAt > previous.updatedAt ||
        (entry.updatedAt === previous.updatedAt && entry.rating > previous.rating)) {
      merged[id] = { ...entry };
    }
  }
  return merged;
}

function envelope(ratings) {
  return { project, edition, version: 1, ratings };
}

export function loadProgress() {
  const raw = localStorage.getItem(key);
  return raw ? validateProgress(JSON.parse(raw)) : {};
}

export function saveProgress(ratings) {
  localStorage.setItem(key, JSON.stringify(envelope(ratings)));
}

export function exportProgress(ratings) {
  return JSON.stringify(envelope(ratings), null, 2);
}

export function subscribeProgress(callback) {
  window.addEventListener('storage', event => {
    if (event.key === key) callback();
  });
}
