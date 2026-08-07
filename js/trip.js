import {
  fetchTrip,
  joinTrip,
  fetchTripMembers,
  fetchAvailability,
  setAvailable,
  clearAvailable,
  fetchSuggestions,
} from "./supabase.js";

const params = new URLSearchParams(window.location.search);
const tripId = (params.get("trip") || "").trim().toUpperCase();

document.getElementById("trip-id-value").textContent = tripId;
document.getElementById("trip-name").textContent = `Trip ${tripId}`;

const DAYS_TO_SHOW = 14;
const dates = Array.from({ length: DAYS_TO_SHOW }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() + i);
  return d;
});

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function formatDate(date) {
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function initials(name) {
  return name.charAt(0).toUpperCase();
}

// Who you are is remembered per trip so a reload keeps your row editable.
const nameStorageKey = `vp:name:${tripId}`;

let members = [];        // [{ id, name }]
let currentUser = null;  // the member row for this browser
const availability = {}; // availability[userId] = Set of "YYYY-MM-DD"

function askForName() {
  const stored = localStorage.getItem(nameStorageKey);
  if (stored) return stored;

  const name = window.prompt("What's your name?");
  const trimmed = name && name.trim();
  if (!trimmed) return null;

  localStorage.setItem(nameStorageKey, trimmed);
  return trimmed;
}

function renderMembers() {
  const list = document.getElementById("members-list");
  list.innerHTML = "";

  if (members.length === 0) {
    list.innerHTML = "<li class='empty'>Nobody has joined yet.</li>";
    return;
  }

  members.forEach((member) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="avatar">${initials(member.name)}</span> ${member.name}`;
    list.appendChild(li);
  });
}

function renderAvailability() {
  const table = document.getElementById("availability-table");
  table.innerHTML = "";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headRow.appendChild(document.createElement("th"));
  dates.forEach((date) => {
    const th = document.createElement("th");
    th.textContent = formatDate(date);
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  members.forEach((member) => {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    nameCell.className = "member-cell";
    nameCell.innerHTML = `<span class="avatar">${initials(member.name)}</span> ${member.name}`;
    row.appendChild(nameCell);

    dates.forEach((date) => {
      const key = dateKey(date);
      const cell = document.createElement("td");
      const isFree = availability[member.id]?.has(key);
      cell.className = "avail-cell" + (isFree ? " available" : "");

      if (currentUser && member.id === currentUser.id) {
        cell.classList.add("editable");
        cell.addEventListener("click", () => toggleDay(key));
      }
      row.appendChild(cell);
    });
    tbody.appendChild(row);
  });
  table.appendChild(tbody);

  const tfoot = document.createElement("tfoot");
  const summaryRow = document.createElement("tr");
  const summaryLabel = document.createElement("td");
  summaryLabel.textContent = "Together";
  summaryRow.appendChild(summaryLabel);

  dates.forEach((date) => {
    const key = dateKey(date);
    const count = members.filter((m) => availability[m.id]?.has(key)).length;
    const cell = document.createElement("td");
    cell.className = "summary-cell";
    cell.textContent = count > 0 ? count : "";
    const intensity = members.length ? count / members.length : 0;
    cell.style.backgroundColor = `rgba(43, 108, 176, ${intensity})`;
    cell.style.color = intensity > 0.5 ? "#fff" : "inherit";
    summaryRow.appendChild(cell);
  });
  tfoot.appendChild(summaryRow);
  table.appendChild(tfoot);
}

// Optimistic: flip the cell right away, roll back if the write fails.
async function toggleDay(key) {
  if (!currentUser) return;

  const mine = availability[currentUser.id];
  const wasFree = mine.has(key);

  if (wasFree) mine.delete(key);
  else mine.add(key);
  renderAvailability();

  try {
    if (wasFree) await clearAvailable(currentUser.id, key);
    else await setAvailable(currentUser.id, key);
  } catch (error) {
    console.error("Could not save availability:", error.message);
    if (wasFree) mine.add(key);
    else mine.delete(key);
    renderAvailability();
  }
}

function formatPrice(price) {
  if (price === null || price === undefined) return "";
  return `$${Number(price).toFixed(0)}`;
}

function formatRange(start, end) {
  if (!start) return "Dates not set";
  const options = { day: "numeric", month: "short" };
  const from = new Date(start).toLocaleDateString(undefined, options);
  if (!end) return from;
  return `${from} - ${new Date(end).toLocaleDateString(undefined, options)}`;
}

function renderSuggestions(suggestions) {
  const list = document.getElementById("suggested-trips");
  list.innerHTML = "";

  if (suggestions.length === 0) {
    list.innerHTML = "<li class='empty'>No trips suggested yet.</li>";
    return;
  }

  suggestions.forEach((trip) => {
    const li = document.createElement("li");
    li.className = "trip-card";
    li.innerHTML = `
      ${trip.image_url
        ? `<img class="trip-card-image" src="${trip.image_url}" alt="${trip.title}">`
        : `<div class="trip-card-image trip-card-noimage">No image</div>`}
      <div class="trip-card-body">
        <h4>${trip.title}</h4>
        <p class="trip-date">${formatRange(trip.start_date, trip.end_date)}</p>
        <p class="trip-price">${formatPrice(trip.price)}</p>
      </div>
    `;
    list.appendChild(li);
  });
}

// A missing trip means a bad link or a typed code, not an error to log.
function showMissingTrip() {
  document.querySelector("main").innerHTML = `
    <section class="trip-missing">
      <h2>Trip not found</h2>
      <p>No trip has the ID <code>${tripId}</code>.</p>
      <a class="button-link" href="login.html">Back to start</a>
    </section>
  `;
}

async function load() {
  try {
    if (!tripId || !(await fetchTrip(tripId))) {
      showMissingTrip();
      return;
    }

    const name = askForName();
    if (name) currentUser = await joinTrip(tripId, name);

    members = await fetchTripMembers(tripId);
    members.forEach((m) => (availability[m.id] = new Set()));

    const rows = await fetchAvailability(tripId);
    rows.forEach((row) => {
      availability[row.user_id]?.add(row.day);
    });

    renderMembers();
    renderAvailability();
    renderSuggestions(await fetchSuggestions(tripId));
  } catch (error) {
    console.error("Could not load trip:", error.message);
    document.getElementById("trip-name").textContent =
      "Could not load trip - is the database set up?";
  }
}

load();
