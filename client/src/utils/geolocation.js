// Resolves to { latitude, longitude }, or null when unavailable. Never rejects and never
// hangs: an unanswered permission prompt does not trigger the browser's own timeout.
export const getPosition = ({ timeout = 10000, maximumAge = 30000 } = {}) => new Promise((resolve) => {
  if (!navigator.geolocation) {
    resolve(null);
    return;
  }
  const guard = setTimeout(() => resolve(null), timeout + 1000);
  const finish = (value) => {
    clearTimeout(guard);
    resolve(value);
  };
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => finish({ latitude: coords.latitude, longitude: coords.longitude }),
    () => finish(null),
    { enableHighAccuracy: true, timeout, maximumAge }
  );
});
