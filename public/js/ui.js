export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  const childList = Array.isArray(children) ? children : [children];

  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;

    if (key === "className") {
      node.className = value;
    } else if (key === "textContent") {
      node.textContent = value;
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in node && !key.startsWith("aria-") && key !== "role") {
      node[key] = value;
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }

  for (const child of childList) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function formatMoney(priceCents) {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new TypeError("Price must be a non-negative whole number of cents.");
  }
  return `₦${(priceCents / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })}`;
}

export function formatEventDate(value, options = {}) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date to be announced";
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "long",
    timeStyle: value.length > 10 ? "short" : undefined,
    ...options
  }).format(date);
}
