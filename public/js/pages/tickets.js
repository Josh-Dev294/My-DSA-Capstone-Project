import {
  acceptWaitlistOffer,
  cancelBooking,
  listBookings,
  listWaitlistOffers,
  getRefundQuote,
  pay
} from "../api.js";
import { el, formatMoney } from "../ui.js";
import { encodeQR } from "../qr.js";

const loading = document.querySelector("#tickets-loading");
const errorMessage = document.querySelector("#tickets-error");
const tickets = document.querySelector("#tickets");
const offersLoading = document.querySelector("#offers-loading");
const offers = document.querySelector("#offers");
let countdownTimer;
let expiredOffersRefreshScheduled = false;

function renderOffer(offer) {
  const message = el("p", { className: "field-error", role: "alert", hidden: true });
  const acceptButton = el("button", {
    className: "button button-primary",
    type: "button",
    onClick: async () => {
      acceptButton.disabled = true;
      acceptButton.textContent = "Accepting…";
      message.hidden = true;
      try {
        await acceptWaitlistOffer(offer.id);
        await render();
      } catch (error) {
        message.textContent = error.message || "Could not accept this offer.";
        message.hidden = false;
        acceptButton.disabled = false;
        acceptButton.textContent = "Accept offer";
      }
    }
  }, "Accept offer");
  return el("article", {
    className: "tier-card",
    "data-offer-expires-at": String(offer.offerExpiresAt)
  }, [
    el("h3", {}, "A waitlist seat is available"),
    el("p", {}, `${offer.eventTitle || `Event ${offer.eventId}`} · ${offer.tierName || `Ticket tier ${offer.tierId}`}`),
    el("p", { className: "countdown", role: "status" }),
    message,
    acceptButton
  ]);
}

function renderBooking(booking) {
  const message = el("p", { className: "field-error", role: "alert", hidden: true });
  const actions = [];
  if (booking.status === "pending") {
    actions.push(el("button", {
      className: "button button-primary",
      type: "button",
      onClick: async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "Processing…";
        message.hidden = true;
        try {
          await pay(booking.reference);
          await render();
        } catch (error) {
          message.textContent = error.message || "Payment could not be completed.";
          message.hidden = false;
          button.disabled = false;
          button.textContent = "Pay now";
        }
      }
    }, "Pay now"));
  }
  if (booking.status === "pending" || booking.status === "paid") {
    actions.push(el("button", {
      className: "button button-secondary",
      type: "button",
      onClick: async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        message.hidden = true;
        try {
          const quote = await getRefundQuote(booking.reference);
          const refund = formatMoney(quote.amountCents);
          if (!window.confirm(`Cancel this booking? The refund amount will be ${refund}.`)) {
            button.disabled = false;
            return;
          }
          await cancelBooking(booking.reference);
          await render();
        } catch (error) {
          message.textContent = error.message || "Could not cancel this booking.";
          message.hidden = false;
          button.disabled = false;
        }
      }
    }, "Cancel booking"));
  }

  return el("article", { className: "tier-card" }, [
    el("h2", {}, booking.reference),
    el("p", {}, `${booking.quantity} ticket(s) · ${formatMoney(booking.totalCents)}`),
    el("p", { className: "muted" }, `Status: ${booking.status}`),
    booking.refundCents > 0
      ? el("p", {}, `Refunded: ${formatMoney(booking.refundCents)}`)
      : null,
    booking.status === "paid" && booking.ticketCode
      ? el("img", {
          className: "ticket-qr",
          src: encodeQR(booking.ticketCode),
          alt: `QR code for booking ${booking.reference}`,
          width: 180,
          height: 180
        })
      : null,
    el("div", { className: "tier-controls" }, actions),
    message
  ]);
}

async function render() {
  clearInterval(countdownTimer);
  try {
    const [bookings, activeOffers] = await Promise.all([
      listBookings(),
      listWaitlistOffers()
    ]);
    loading.hidden = true;
    offersLoading.hidden = true;
    tickets.replaceChildren(...bookings.map(renderBooking));
    offers.replaceChildren(...activeOffers.map(renderOffer));
    renderCountdowns();
    if (activeOffers.length > 0) countdownTimer = setInterval(renderCountdowns, 1000);
  } catch (error) {
    loading.hidden = true;
    offersLoading.hidden = true;
    errorMessage.textContent = error.message || "Could not load your bookings.";
    errorMessage.hidden = false;
  }
}

function renderCountdowns() {
  for (const card of offers.children) {
    const countdown = card.querySelector(".countdown");
    const button = card.querySelector("button");
    if (!countdown || !button) continue;
    const offer = card.dataset.offerExpiresAt;
    if (!offer) continue;
    const secondsLeft = Math.max(0, Math.ceil((Number(offer) - Date.now()) / 1000));
    countdown.textContent = secondsLeft > 0
      ? `Offer expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}.`
      : "This offer has expired.";
    if (secondsLeft === 0) {
      button.disabled = true;
      if (!expiredOffersRefreshScheduled) {
        expiredOffersRefreshScheduled = true;
        clearInterval(countdownTimer);
        render().finally(() => {
          expiredOffersRefreshScheduled = false;
        });
      }
    }
  }
}

render();
