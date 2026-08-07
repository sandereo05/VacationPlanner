document.getElementById("join-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const tripId = document.getElementById("trip-id").value.trim();
  if (tripId) {
    window.location.href = `index.html?trip=${encodeURIComponent(tripId)}`;
  }
});

document.getElementById("create-trip").addEventListener("click", () => {
  const tripId = Math.random().toString(36).slice(2, 8).toUpperCase();
  window.location.href = `index.html?trip=${encodeURIComponent(tripId)}`;
});
