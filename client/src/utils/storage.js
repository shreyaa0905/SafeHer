// localStorage can be full, blocked or contain damaged data. None of that may crash the app.
export const readJSON = (key, fallback = null) => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw) ?? fallback;
  } catch {
    remove(key);
    return fallback;
  }
};

export const readText = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const write = (key, value) => {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch (error) {
    console.warn(`Could not save "${key}"`, error.name);
  }
};

export const remove = (...keys) => {
  try {
    keys.forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    console.warn('Could not clear storage', error.name);
  }
};
