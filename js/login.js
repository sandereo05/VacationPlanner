import { fetchTrip, createTrip } from "./supabase.js";

const form = document.getElementById("join-form");
const input = document.getElementById("trip-id");
const joinButton = form.querySelector("button");
const createButton = document.getElementById("create-trip");
const error = document.getElementById("join-error");

function showError(message) {
  error.textContent = message;
  error.hidden = false;
  input.classList.add("input-error");
  input.focus();
  input.select();
}

function clearError() {
  error.hidden = true;
  input.classList.remove("input-error");
}

// Typing again means the old message no longer applies.
input.addEventListener("input", clearError);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();

  const tripId = input.value.trim().toUpperCase();
  if (!tripId) return;

  joinButton.disabled = true;
  joinButton.textContent = "Checking...";

  try {
    const trip = await fetchTrip(tripId);
    if (!trip) {
      showError(`No trip found with ID "${tripId}". Check the code, or create a new trip below.`);
      return;
    }
    window.location.href = `trip.html?trip=${encodeURIComponent(trip.id)}`;
  } catch (err) {
    console.error(err);
    showError("Could not reach the server. Try again.");
  } finally {
    joinButton.disabled = false;
    joinButton.textContent = "Join";
  }
});

createButton.addEventListener("click", async () => {
  clearError();
  createButton.disabled = true;
  createButton.textContent = "Creating...";

  try {
    const trip = await createTrip();
    window.location.href = `trip.html?trip=${encodeURIComponent(trip.id)}`;
  } catch (err) {
    console.error(err);
    showError("Could not create a trip. Try again.");
    createButton.disabled = false;
    createButton.textContent = "Create new trip";
  }
});
