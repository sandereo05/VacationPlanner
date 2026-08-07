const params = new URLSearchParams(window.location.search);
const tripId = params.get("trip") || "DEMO123";
const currentUser = "You";

document.getElementById("trip-id-value").textContent = tripId;
document.getElementById("trip-name").textContent = `Trip ${tripId}`;

const members = ["Alice", "Bob", "Charlie", currentUser];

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

// availability[member] = Set of date keys the member is free
const availability = {
  Alice: new Set([dates[1], dates[2], dates[5], dates[6]].map(dateKey)),
  Bob: new Set([dates[2], dates[3], dates[5]].map(dateKey)),
  Charlie: new Set([dates[5], dates[6], dates[7]].map(dateKey)),
  [currentUser]: new Set(),
};

function initials(name) {
  return name.charAt(0).toUpperCase();
}

function renderMembers() {
  const list = document.getElementById("members-list");
  list.innerHTML = "";
  members.forEach((name) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="avatar">${initials(name)}</span> ${name}`;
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
  members.forEach((name) => {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    nameCell.className = "member-cell";
    nameCell.innerHTML = `<span class="avatar">${initials(name)}</span> ${name}`;
    row.appendChild(nameCell);

    dates.forEach((date) => {
      const key = dateKey(date);
      const cell = document.createElement("td");
      const isFree = availability[name].has(key);
      cell.className = "avail-cell" + (isFree ? " available" : "");

      if (name === currentUser) {
        cell.classList.add("editable");
        cell.addEventListener("click", () => {
          if (availability[currentUser].has(key)) {
            availability[currentUser].delete(key);
          } else {
            availability[currentUser].add(key);
          }
          renderAvailability();
        });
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
    const count = members.filter((name) => availability[name].has(key)).length;
    const cell = document.createElement("td");
    cell.className = "summary-cell";
    cell.textContent = count > 0 ? count : "";
    const intensity = count / members.length;
    cell.style.backgroundColor = `rgba(43, 108, 176, ${intensity})`;
    cell.style.color = intensity > 0.5 ? "#fff" : "inherit";
    summaryRow.appendChild(cell);
  });
  tfoot.appendChild(summaryRow);
  table.appendChild(tfoot);
}

const suggestedTrips = [
  { title: "Lisbon Getaway", date: "Sep 12 - Sep 18", price: "$620", image: "https://images.unsplash.com/photo-1503826161583-61aaad157e30?w=400" },
  { title: "Norwegian Fjords", date: "Aug 30 - Sep 5", price: "$890" },
  { title: "Barcelona Beach Trip", date: "Oct 3 - Oct 9", price: "$540", image: "https://images.unsplash.com/photo-1583422409516-2895a77efded?w=400" },
  { title: "Alps Cabin Weekend", date: "Sep 20 - Sep 22", price: "$310" },
];

function renderSuggestedTrips() {
  const list = document.getElementById("suggested-trips");
  list.innerHTML = "";
  suggestedTrips.forEach((trip) => {
    const li = document.createElement("li");
    li.className = "trip-card";
    li.innerHTML = `
      ${trip.image
        ? `<img class="trip-card-image" src="${trip.image}" alt="${trip.title}">`
        : `<div class="trip-card-image trip-card-noimage">No image</div>`}
      <div class="trip-card-body">
        <h4>${trip.title}</h4>
        <p class="trip-date">${trip.date}</p>
        <p class="trip-price">${trip.price}</p>
      </div>
    `;
    list.appendChild(li);
  });
}

renderMembers();
renderAvailability();
renderSuggestedTrips();
