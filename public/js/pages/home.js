import { listEvents } from "../api.js";
import { el, formatEventDate, formatMoney } from "../ui.js";

const form = document.querySelector("#filters");
const eventList = document.querySelector("#events");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
const errorMessage = document.querySelector("#error-message");
const citySelect = document.querySelector("#city");
let cityOptionsLoaded = false;

function makeEventCard(event) {
  const prices = event.tiers.map((tier) => tier.priceCents);
  const cheapest = prices.length > 0 ? Math.min(...prices) : undefined;
  const availableSeats = event.tiers.reduce((sum, tier) => sum + tier.capacity - tier.sold, 0);
  const details = el("div", { className: "event-card-content" }, [
    el("p", { className: "eyebrow" }, event.city),
    el("h3", {}, event.title),
    el("p", { className: "event-meta" }, `${event.venue} · ${formatEventDate(event.date)}`),
    el("p", { className: "event-price" }, cheapest === undefined
      ? "Tickets coming soon"
      : `From ${formatMoney(cheapest)}`),
    el("p", { className: "muted" }, availableSeats > 0
      ? `${availableSeats} seats available`
      : "All tickets sold out")
  ]);
  const link = el("a", {
    className: "button button-primary",
    href: `/event.html?id=${encodeURIComponent(event.id)}`
  }, "View event");

  return el("article", { className: "event-card" }, [details, link]);
}

function populateCities(events) {
  const selected = citySelect.value;
  const cities = [...new Set(events.map((event) => event.city))]
    .sort((left, right) => left.localeCompare(right));
  citySelect.replaceChildren(el("option", { value: "" }, "All cities"));
  for (const city of cities) {
    citySelect.append(el("option", { value: city, selected: city === selected }, city));
  }
}

async function renderEvents() {
  errorMessage.hidden = true;
  eventList.replaceChildren();

  try {
    const formData = new FormData(form);
    const events = await listEvents({
      q: formData.get("q"),
      city: formData.get("city"),
      maxPriceCents: formData.get("maxPriceCents") || undefined,
      sortBy: formData.get("sortBy")
    });
    if (!cityOptionsLoaded) {
      populateCities(await listEvents({ sortBy: "date" }));
      cityOptionsLoaded = true;
    }
    resultCount.textContent = `${events.length} ${events.length === 1 ? "event" : "events"}`;
    emptyState.hidden = events.length !== 0;
    for (const event of events) eventList.append(makeEventCard(event));
  } catch (error) {
    emptyState.hidden = true;
    resultCount.textContent = "";
    errorMessage.textContent = error.message || "Could not load events.";
    errorMessage.hidden = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  renderEvents();
});
form.addEventListener("reset", () => {
  setTimeout(renderEvents, 0);
});
renderEvents();
