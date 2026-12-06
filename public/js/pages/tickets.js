import { listBookings } from "../api.js";
import { el, formatMoney } from "../ui.js";

const loading = document.querySelector("#tickets-loading");
const errorMessage = document.querySelector("#tickets-error");
const tickets = document.querySelector("#tickets");

async function render() {
  try {
    const bookings = await listBookings();
    loading.hidden = true;
    tickets.replaceChildren(...bookings.map((booking) => el("article", { className: "tier-card" }, [
      el("h2", {}, booking.reference),
      el("p", {}, `${booking.quantity} ticket(s) · ${formatMoney(booking.totalCents)}`),
      el("p", { className: "muted" }, `Status: ${booking.status}`)
    ])));
  } catch (error) {
    loading.hidden = true;
    errorMessage.textContent = error.message || "Could not load your bookings.";
    errorMessage.hidden = false;
  }
}

render();
