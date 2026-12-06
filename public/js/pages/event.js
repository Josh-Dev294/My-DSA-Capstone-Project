import { createBooking, getEvent, joinWaitlist, pay } from "../api.js";
import { el, formatEventDate, formatMoney } from "../ui.js";

const page = document.querySelector("#event-page");
let countdownTimer;

function createMessage(text, kind = "error") {
  return el("p", {
    className: `message message-${kind}`,
    role: kind === "error" ? "alert" : "status"
  }, text);
}

function renderTier(event, tier) {
  const remaining = Math.max(0, tier.capacity - tier.sold);
  const soldOut = remaining === 0;
  const quantityId = `quantity-${tier.id}`;
  const errorId = `tier-error-${tier.id}`;
  const quantity = el("input", {
    id: quantityId,
    name: `quantity-${tier.id}`,
    type: "number",
    min: 1,
    max: Math.min(10, remaining),
    step: 1,
    value: 1,
    disabled: soldOut,
    "aria-describedby": `${errorId} ${quantityId}-help`
  });
  const help = el("span", { id: `${quantityId}-help`, className: "muted" },
    soldOut ? "No seats remain." : `Up to ${Math.min(10, remaining)} ticket(s) per booking.`);
  const error = el("p", {
    id: errorId,
    className: "field-error",
    role: "alert",
    hidden: true
  });
  const button = el("button", {
    className: "button button-primary",
    type: "button",
    disabled: false,
    onClick: async () => {
      error.hidden = true;
      if (soldOut) {
        button.disabled = true;
        button.textContent = "Joining…";
        try {
          await joinWaitlist({ eventId: event.id, tierId: tier.id });
          button.textContent = "On waitlist";
          button.disabled = true;
        } catch (joinError) {
          error.textContent = joinError.message || "Could not join the waitlist.";
          error.hidden = false;
          button.disabled = false;
          button.textContent = "Join waitlist";
        }
        return;
      }
      const quantityValue = Number(quantity.value);
      if (!Number.isSafeInteger(quantityValue) || quantityValue < 1 ||
          quantityValue > 10 || quantityValue > remaining) {
        error.textContent = `Choose between 1 and ${Math.min(10, remaining)} tickets.`;
        error.hidden = false;
        quantity.focus();
        return;
      }

      button.disabled = true;
      button.textContent = "Starting checkout…";
      try {
        const booking = await createBooking({
          eventId: event.id,
          tierId: tier.id,
          quantity: quantityValue
        });
        button.textContent = "Tickets reserved";
        showCheckout(booking, tier.name);
      } catch (bookingError) {
        error.textContent = bookingError.message || "Could not start checkout.";
        error.hidden = false;
        button.disabled = soldOut;
        button.textContent = "Choose tickets";
      }
    }
  }, soldOut ? "Join waitlist" : "Choose tickets");
  const soldLabel = soldOut
    ? el("strong", { className: "sold-out" }, "Sold out")
    : el("span", { className: "availability" }, `${remaining} available`);

  quantity.addEventListener("input", () => {
    const value = Number(quantity.value);
    if (quantity.value !== "" && (!Number.isSafeInteger(value) || value < 1 ||
        value > Math.min(10, remaining))) {
      quantity.setCustomValidity(`Enter a whole number from 1 to ${Math.min(10, remaining)}.`);
    } else {
      quantity.setCustomValidity("");
    }
  });

  return el("article", { className: `tier-card${soldOut ? " tier-sold-out" : ""}` }, [
    el("div", { className: "tier-heading" }, [
      el("div", {}, [
        el("h3", {}, tier.name),
        soldLabel
      ]),
      el("p", { className: "tier-price" }, formatMoney(tier.priceCents))
    ]),
    el("p", { className: "muted" }, soldOut ? "This ticket tier has sold out." : `${remaining} seat(s) left.`),
    el("div", { className: "tier-controls" }, [
      el("div", { className: "field quantity-field" }, [
        el("label", { htmlFor: quantityId }, `Quantity for ${tier.name}`),
        quantity,
        help
      ]),
      button
    ]),
    error
  ]);
}

function showCheckout(booking, tierName) {
  const checkout = document.querySelector("#checkout");
  checkout.replaceChildren();
  checkout.hidden = false;
  const countdown = el("p", { className: "countdown", role: "status" });
  const message = el("p", { role: "alert", className: "field-error", hidden: true });
  const success = el("p", { role: "status", className: "message message-success", hidden: true });
  const paymentChoice = el("select", { id: "mock-payment-result", name: "mock-payment-result" }, [
    el("option", { value: "approve" }, "Approve mock payment"),
    el("option", { value: "decline" }, "Decline mock payment (test retry)")
  ]);
  const payButton = el("button", {
    className: "button button-primary",
    type: "button",
    onClick: async () => {
      message.hidden = true;
      payButton.disabled = true;
      payButton.textContent = "Processing…";
      try {
        const paidBooking = await pay(booking.reference, {
          simulateDecline: paymentChoice.value === "decline"
        });
        success.textContent = `Payment complete. Booking reference: ${paidBooking.reference}`;
        success.hidden = false;
        countdown.textContent = "Your seats are confirmed with this payment.";
        paymentChoice.disabled = true;
        payButton.hidden = true;
        clearInterval(countdownTimer);
      } catch (error) {
        message.textContent = error.message || "Payment could not be completed.";
        message.hidden = false;
        payButton.disabled = false;
        payButton.textContent = "Try payment again";
      }
    }
  }, "Pay now");

  checkout.append(
    el("h2", { id: "checkout-title" }, "Checkout"),
    el("p", {}, `${booking.quantity} × ${tierName} · Total: ${formatMoney(booking.totalCents)}`),
    el("p", { className: "muted" }, "Demo payment only. No card number is requested or stored."),
    countdown,
    el("div", { className: "field" }, [
      el("label", { htmlFor: "mock-payment-result" }, "Mock payment result"),
      paymentChoice
    ]),
    message,
    success,
    payButton
  );
  checkout.scrollIntoView({ behavior: "smooth", block: "start" });

  const updateCountdown = () => {
    if (!Number.isFinite(booking.holdExpiresAt)) {
      countdown.textContent = "Your seats are reserved. Complete payment to confirm them.";
      return;
    }

    const secondsLeft = Math.max(0, Math.ceil((booking.holdExpiresAt - Date.now()) / 1000));
    const minutes = Math.floor(secondsLeft / 60);
    const seconds = String(secondsLeft % 60).padStart(2, "0");
    countdown.textContent = secondsLeft > 0
      ? `Your seats are held for ${minutes}:${seconds}.`
      : "Your seat hold has expired. Start checkout again to reserve tickets.";
    if (secondsLeft === 0) {
      payButton.disabled = true;
      clearInterval(countdownTimer);
    }
  };
  clearInterval(countdownTimer);
  if (!Number.isFinite(booking.holdExpiresAt)) {
    updateCountdown();
    return;
  }
  updateCountdown();
  countdownTimer = setInterval(updateCountdown, 1000);
}

async function renderEvent() {
  const eventId = new URLSearchParams(window.location.search).get("id");
  if (!eventId) {
    page.replaceChildren(
      el("h1", {}, "Choose an event"),
      el("p", {}, "Open an event from the event list to see its tickets."),
      el("a", { className: "button button-primary", href: "/" }, "Browse events")
    );
    return;
  }

  try {
    const event = await getEvent(eventId);
    document.title = `${event.title} | Event Ticketing`;
    const hero = el("section", { className: "event-hero panel" }, [
      el("p", { className: "eyebrow" }, event.city),
      el("h1", {}, event.title),
      el("p", { className: "event-meta" }, `${event.venue} · ${formatEventDate(event.date)}`)
    ]);
    const tierSection = el("section", { className: "results-section", "aria-labelledby": "tickets-title" }, [
      el("div", { className: "section-heading" }, [
        el("h2", { id: "tickets-title" }, "Choose your tickets"),
        el("p", { className: "muted" }, "Prices are shown in Nigerian naira.")
      ]),
      el("div", { className: "tier-grid" },
        event.tiers.map((tier) => renderTier(event, tier)))
    ]);
    const checkout = el("section", {
      id: "checkout",
      className: "panel checkout-panel",
      "aria-labelledby": "checkout-title",
      hidden: true
    });
    page.replaceChildren(hero, tierSection, checkout);
  } catch (error) {
    page.replaceChildren(
      el("h1", {}, "Event unavailable"),
      createMessage(error.message || "This event could not be found."),
      el("a", { className: "button button-primary", href: "/" }, "Browse events")
    );
  }
}

renderEvent();
