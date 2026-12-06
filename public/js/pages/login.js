import { login, signup } from "../api.js";
import { setSession } from "../session.js";

const form = document.querySelector("#auth-form");
const mode = document.querySelector("#mode");
const roleField = document.querySelector("#role-field");
const submitButton = document.querySelector("#submit-button");
const message = document.querySelector("#auth-message");

mode.addEventListener("change", () => {
  const signingUp = mode.value === "signup";
  roleField.hidden = !signingUp;
  submitButton.textContent = signingUp ? "Sign up" : "Login";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.hidden = true;
  submitButton.disabled = true;
  submitButton.textContent = mode.value === "signup" ? "Signing up…" : "Logging in…";
  const data = new FormData(form);
  try {
    const result = mode.value === "signup"
      ? await signup(data.get("email"), data.get("password"), data.get("role"))
      : await login(data.get("email"), data.get("password"));
    setSession(result.token, result.user);
    window.location.href = result.user.role === "organizer"
      ? "/organizer.html"
      : result.user.role === "staff"
        ? "/"
        : "/tickets.html";
  } catch (error) {
    message.textContent = error.message || "Authentication failed.";
    message.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = mode.value === "signup" ? "Sign up" : "Login";
  }
});
