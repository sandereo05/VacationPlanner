import {
  fetchTrip,
  joinTrip,
  fetchTripMembers,
  fetchAvailability,
  setAvailable,
  clearAvailable,
  fetchSuggestions,
  createSuggestion,
  updateSuggestion,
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
  renderSuggestions();

  try {
    if (wasFree) await clearAvailable(currentUser.id, key);
    else await setAvailable(currentUser.id, key);
  } catch (error) {
    console.error("Could not save availability:", error.message);
    if (wasFree) mine.add(key);
    else mine.delete(key);
    renderAvailability();
    renderSuggestions();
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

// User-entered text goes into innerHTML, so it has to be escaped.
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

// People paste "airbnb.com/rooms/1" as often as a full URL, so add the scheme
// instead of making the browser reject it.
function normalizeUrl(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// Only http(s) links are safe to put in an href.
function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

// Every day from start to end, inclusive.
function daysBetween(start, end) {
  if (!start) return [];
  const days = [];
  const cursor = new Date(start);
  const last = new Date(end || start);
  while (cursor <= last) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function formatDuration(start, end) {
  const nights = Math.max(daysBetween(start, end).length - 1, 0);
  if (!start) return "";
  if (nights === 0) return "1 day";
  return `${nights + 1} days, ${nights} ${nights === 1 ? "night" : "nights"}`;
}

// Members free on every single day of the suggestion.
function membersAvailableFor(suggestion) {
  const days = daysBetween(suggestion.start_date, suggestion.end_date);
  if (days.length === 0) return [];
  return members.filter((m) => days.every((day) => availability[m.id]?.has(day)));
}

function renderAvailableFor(suggestion) {
  const free = membersAvailableFor(suggestion);

  if (!suggestion.start_date) {
    return `<p class="trip-available none">Dates not set</p>`;
  }
  if (free.length === 0) {
    return `<p class="trip-available none">Nobody is free for all of it</p>`;
  }
  return `
    <p class="trip-available">
      ${free.map((m) => `<span class="avatar small" title="${escapeHtml(m.name)}">${escapeHtml(initials(m.name))}</span>`).join("")}
      <span>${free.length} of ${members.length} free for the whole trip</span>
    </p>
  `;
}

let suggestions = [];

function renderSuggestions() {
  const list = document.getElementById("suggested-trips");
  list.innerHTML = "";

  if (suggestions.length === 0) {
    list.innerHTML = "<li class='empty'>No trips suggested yet. Use + to add one.</li>";
    return;
  }

  suggestions.forEach((trip) => {
    const li = document.createElement("li");
    li.className = "trip-card";
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.innerHTML = `
      ${safeUrl(trip.image_url)
        ? `<img class="trip-card-image" src="${escapeHtml(trip.image_url)}" alt="${escapeHtml(trip.title)}">`
        : `<div class="trip-card-image trip-card-noimage">No image</div>`}
      <div class="trip-card-body">
        <h4>${escapeHtml(trip.title)}</h4>
        <p class="trip-date">${escapeHtml(formatRange(trip.start_date, trip.end_date))}</p>
        <p class="trip-price">${escapeHtml(formatPrice(trip.price))}</p>
        ${renderAvailableFor(trip)}
      </div>
    `;

    const open = () => openDetail(trip);
    li.addEventListener("click", open);
    li.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });

    list.appendChild(li);
  });
}

/* ---------- detail popup ---------- */

const detailModal = document.getElementById("detail-modal");
const editModal = document.getElementById("edit-modal");

function renderLinkList(links, kind, heading) {
  const rows = links.filter((link) => link.kind === kind);
  if (rows.length === 0) return "";

  return `
    <div class="detail-links">
      <h4>${heading}</h4>
      <ul>
        ${rows.map((link) => {
          const href = safeUrl(link.url);
          const label = escapeHtml(link.label || link.url);
          return `
            <li>
              ${href
                ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
                : label}
              <span class="link-price">${escapeHtml(formatPrice(link.price))}</span>
            </li>
          `;
        }).join("")}
      </ul>
    </div>
  `;
}

function openDetail(trip) {
  const links = trip.suggestion_links || [];
  const free = membersAvailableFor(trip);

  detailModal.innerHTML = `
    <div class="modal-body">
      <div class="modal-head">
        <h3>${escapeHtml(trip.title)}</h3>
        <button class="icon-button" data-close aria-label="Close">&times;</button>
      </div>

      ${safeUrl(trip.image_url)
        ? `<img class="detail-image" src="${escapeHtml(trip.image_url)}" alt="${escapeHtml(trip.title)}">`
        : ""}

      <dl class="detail-facts">
        <div><dt>Dates</dt><dd>${escapeHtml(formatRange(trip.start_date, trip.end_date))}</dd></div>
        <div><dt>Duration</dt><dd>${escapeHtml(formatDuration(trip.start_date, trip.end_date) || "-")}</dd></div>
        <div><dt>Estimated cost</dt><dd>${escapeHtml(formatPrice(trip.price) || "-")}</dd></div>
      </dl>

      ${trip.description ? `<p class="detail-description">${escapeHtml(trip.description)}</p>` : ""}

      <div class="detail-links">
        <h4>Available for the whole trip</h4>
        ${free.length
          ? `<ul class="detail-people">${free.map((m) => `<li><span class="avatar">${escapeHtml(initials(m.name))}</span>${escapeHtml(m.name)}</li>`).join("")}</ul>`
          : `<p class="empty">${trip.start_date ? "Nobody is free for all of it." : "Dates not set."}</p>`}
      </div>

      ${renderLinkList(links, "ticket", "Plane tickets")}
      ${renderLinkList(links, "stay", "Places to stay")}

      <div class="modal-actions">
        <button class="secondary" data-close>Close</button>
        <button data-edit>Edit</button>
      </div>
    </div>
  `;

  detailModal.querySelectorAll("[data-close]").forEach((button) =>
    button.addEventListener("click", () => detailModal.close())
  );
  detailModal.querySelector("[data-edit]").addEventListener("click", () => {
    detailModal.close();
    openEditor(trip);
  });

  detailModal.showModal();
}

/* ---------- create / edit popup ---------- */

function linkRow(link = {}, kind = "stay") {
  const placeholder = kind === "ticket" ? "norwegian.com/..." : "airbnb.com/...";
  return `
    <div class="link-row">
      <input type="text" class="link-label" placeholder="Label" value="${escapeHtml(link.label || "")}">
      <input type="text" inputmode="url" class="link-url" placeholder="${placeholder}" value="${escapeHtml(link.url || "")}">
      <input type="number" class="link-price" placeholder="Price" min="0" step="1" value="${link.price ?? ""}">
      <button type="button" class="icon-button" data-remove aria-label="Remove">&times;</button>
    </div>
  `;
}

function openEditor(trip = null) {
  const isNew = trip === null;
  const links = trip?.suggestion_links || [];
  const tickets = links.filter((l) => l.kind === "ticket");
  const stays = links.filter((l) => l.kind === "stay");

  editModal.innerHTML = `
    <form class="modal-body" id="suggestion-form">
      <div class="modal-head">
        <h3>${isNew ? "Suggest a trip" : "Edit suggestion"}</h3>
        <button type="button" class="icon-button" data-close aria-label="Close">&times;</button>
      </div>

      <label>Title
        <input type="text" name="title" required value="${escapeHtml(trip?.title || "")}">
      </label>

      <div class="field-row">
        <label>From
          <input type="date" name="start_date" value="${escapeHtml(trip?.start_date || "")}">
        </label>
        <label>To
          <input type="date" name="end_date" value="${escapeHtml(trip?.end_date || "")}">
        </label>
      </div>
      <p class="field-hint" id="duration-hint"></p>

      <label>Estimated cost per person
        <input type="number" name="price" min="0" step="1" value="${trip?.price ?? ""}">
      </label>

      <label>Description
        <textarea name="description" rows="3">${escapeHtml(trip?.description || "")}</textarea>
      </label>

      <label>Picture URL
        <input type="text" inputmode="url" name="image_url" placeholder="example.com/photo.jpg" value="${escapeHtml(trip?.image_url || "")}">
      </label>

      <fieldset>
        <legend>Plane tickets</legend>
        <div id="ticket-rows">${tickets.map((l) => linkRow(l, "ticket")).join("")}</div>
        <button type="button" class="secondary small" data-add="ticket">+ Add ticket</button>
      </fieldset>

      <fieldset>
        <legend>Places to stay</legend>
        <div id="stay-rows">${stays.map((l) => linkRow(l, "stay")).join("")}</div>
        <button type="button" class="secondary small" data-add="stay">+ Add place</button>
      </fieldset>

      <p class="field-hint">Prices on links are just notes - they do not change the estimated cost.</p>
      <p class="form-error" id="suggestion-error" role="alert" hidden></p>

      <div class="modal-actions">
        <button type="button" class="secondary" data-close>Cancel</button>
        <button type="submit">${isNew ? "Add suggestion" : "Save changes"}</button>
      </div>
    </form>
  `;

  const form = editModal.querySelector("#suggestion-form");
  const error = editModal.querySelector("#suggestion-error");
  const hint = editModal.querySelector("#duration-hint");

  function updateHint() {
    const start = form.start_date.value;
    const end = form.end_date.value;
    if (end && start && end < start) {
      hint.textContent = "The end date is before the start date.";
      hint.classList.add("bad");
    } else {
      hint.textContent = start ? formatDuration(start, end) : "";
      hint.classList.remove("bad");
    }
  }
  form.start_date.addEventListener("change", updateHint);
  form.end_date.addEventListener("change", updateHint);
  updateHint();

  editModal.querySelectorAll("[data-close]").forEach((button) =>
    button.addEventListener("click", () => editModal.close())
  );

  editModal.querySelectorAll("[data-add]").forEach((button) =>
    button.addEventListener("click", () => {
      const kind = button.dataset.add;
      const target = kind === "ticket" ? "#ticket-rows" : "#stay-rows";
      editModal.querySelector(target).insertAdjacentHTML("beforeend", linkRow({}, kind));
    })
  );

  // The rows do not exist yet when the modal is built, so delegate.
  editModal.addEventListener("click", (event) => {
    if (event.target.matches("[data-remove]")) event.target.closest(".link-row").remove();
  });

  function collectLinks(containerId, kind) {
    return [...editModal.querySelectorAll(`#${containerId} .link-row`)]
      .map((row) => ({
        kind,
        label: row.querySelector(".link-label").value.trim() || null,
        url: normalizeUrl(row.querySelector(".link-url").value),
        price: row.querySelector(".link-price").value === ""
          ? null
          : Number(row.querySelector(".link-price").value),
      }))
      .filter((link) => link.url);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;

    const fields = {
      title: form.title.value.trim(),
      start_date: form.start_date.value || null,
      end_date: form.end_date.value || null,
      price: form.price.value === "" ? null : Number(form.price.value),
      description: form.description.value.trim() || null,
      image_url: normalizeUrl(form.image_url.value) || null,
    };

    if (fields.end_date && fields.start_date && fields.end_date < fields.start_date) {
      error.textContent = "The end date must be on or after the start date.";
      error.hidden = false;
      return;
    }

    const allLinks = [...collectLinks("ticket-rows", "ticket"), ...collectLinks("stay-rows", "stay")];
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    submit.textContent = "Saving...";

    try {
      if (isNew) await createSuggestion(tripId, fields, allLinks);
      else await updateSuggestion(trip.id, fields, allLinks);

      suggestions = await fetchSuggestions(tripId);
      renderSuggestions();
      editModal.close();
    } catch (err) {
      console.error(err);
      error.textContent = "Could not save. Try again.";
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = isNew ? "Add suggestion" : "Save changes";
    }
  });

  editModal.showModal();
}

document.getElementById("add-suggestion").addEventListener("click", () => openEditor());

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

    suggestions = await fetchSuggestions(tripId);

    renderMembers();
    renderAvailability();
    renderSuggestions();
  } catch (error) {
    console.error("Could not load trip:", error.message);
    document.getElementById("trip-name").textContent =
      "Could not load trip - is the database set up?";
  }
}

load();
