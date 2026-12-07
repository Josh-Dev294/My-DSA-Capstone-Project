import { checkIn } from "../api.js";
import { getSessionUser } from "../session.js";

const form = document.querySelector("#checkin-form");
const button = document.querySelector("#checkin-button");
const message = document.querySelector("#checkin-message");

const user = getSessionUser();
if (!user || user.role !== "staff") {
  window.location.href = "/login.html";
}

function show(text, kind = "success") {
  message.textContent = text;
  message.className = `message message-${kind}`;
  message.hidden = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  button.disabled = true;
  button.textContent = "Checking…";
  message.hidden = true;
  try {
    const checkedIn = await checkIn(String(data.get("code")).trim(), String(data.get("eventId")).trim());
    show(`Admitted. Booking ${checkedIn.reference}.`);
  } catch (error) {
    const firstUsedAt = error.body?.error?.firstUsedAt;
    show(
      firstUsedAt
        ? `${error.message} First used at ${new Date(firstUsedAt).toLocaleString("en-NG")}.`
        : error.message || "Check-in failed.",
      "error"
    );
  } finally {
    button.disabled = false;
    button.textContent = "Check in";
  }
});
