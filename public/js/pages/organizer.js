import { addTicketTier, createEvent, publishEvent } from "../api.js";
import { getSessionUser } from "../session.js";

const eventForm = document.querySelector("#event-form");
const tierSection = document.querySelector("#tier-section");
const tierForm = document.querySelector("#tier-form");
const publishButton = document.querySelector("#publish-button");
const message = document.querySelector("#organizer-message");
let activeEventId = null;

const user = getSessionUser();
if (!user || user.role !== "organizer") {
  window.location.href = "/login.html";
}

function showMessage(text, kind = "success") {
  message.textContent = text;
  message.className = `message message-${kind}`;
  message.hidden = false;
}

eventForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(eventForm);
  try {
    const created = await createEvent({
      title: data.get("title"),
      city: data.get("city"),
      venue: data.get("venue"),
      date: new Date(String(data.get("date"))).toISOString()
    });
    activeEventId = created.id;
    document.querySelector("#active-event").textContent = `Event: ${created.title}`;
    tierSection.hidden = false;
    publishButton.disabled = true;
    showMessage("Event created. Add at least one ticket tier.");
  } catch (error) {
    showMessage(error.message || "Could not create the event.", "error");
  }
});

tierForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeEventId) return;
  const data = new FormData(tierForm);
  try {
    await addTicketTier(activeEventId, {
      name: data.get("name"),
      priceCents: Number(data.get("priceCents")),
      capacity: Number(data.get("capacity"))
    });
    publishButton.disabled = false;
    showMessage("Ticket tier added.");
  } catch (error) {
    showMessage(error.message || "Could not add the ticket tier.", "error");
  }
});

publishButton.addEventListener("click", async () => {
  if (!activeEventId) return;
  try {
    await publishEvent(activeEventId);
    publishButton.disabled = true;
    showMessage("Event published.");
  } catch (error) {
    showMessage(error.message || "Could not publish the event.", "error");
  }
});
