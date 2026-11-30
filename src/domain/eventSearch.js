import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

function requireSummaries(summaries) {
  if (!Array.isArray(summaries)) {
    throw new DomainError("Event summaries must be an array.", "VALIDATION");
  }
}

function requireIsoDate(value, label) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new DomainError(`${label} must be a valid ISO date string.`, "VALIDATION");
  }

  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new DomainError(`${label} must be a valid ISO date string.`, "VALIDATION");
  }
}

function dateBound(value, label, inclusiveEnd) {
  if (value === undefined) {
    return undefined;
  }

  requireIsoDate(value, label);
  if (inclusiveEnd && value.length === 10) {
    const date = new Date(`${value}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.getTime();
  }
  return Date.parse(value);
}

function tiersFor(summary) {
  if (summary.tiers === undefined) {
    return [];
  }
  if (!Array.isArray(summary.tiers)) {
    throw new DomainError("Event tiers must be an array.", "VALIDATION");
  }
  return summary.tiers;
}

function tierPrice(tier) {
  if (!Number.isSafeInteger(tier.priceCents) || tier.priceCents < 0) {
    throw new DomainError("Tier price must be a non-negative whole number of cents.", "VALIDATION");
  }
  return tier.priceCents;
}

function cheapestPrice(summary) {
  const tiers = tiersFor(summary);
  if (tiers.length === 0) {
    return undefined;
  }
  return Math.min(...tiers.map(tierPrice));
}

function seatsAvailable(summary) {
  return tiersFor(summary).reduce((total, tier) => {
    const seatsLeft = tier.seatsLeft ?? tier.capacity - tier.sold;
    if (!Number.isSafeInteger(seatsLeft) || seatsLeft < 0) {
      throw new DomainError("Tier availability must be a non-negative whole number.", "VALIDATION");
    }
    return total + seatsLeft;
  }, 0);
}

function compareText(left, right) {
  const leftText = String(left ?? "");
  const rightText = String(right ?? "");
  const leftFolded = leftText.toLocaleLowerCase();
  const rightFolded = rightText.toLocaleLowerCase();
  if (leftFolded < rightFolded) return -1;
  if (leftFolded > rightFolded) return 1;
  if (leftText < rightText) return -1;
  if (leftText > rightText) return 1;
  return 0;
}

function compareTitleAndId(left, right) {
  return compareText(left.title, right.title) || compareText(left.id, right.id);
}

export function filterEvents(summaries, {
  q,
  city,
  from,
  to,
  maxPriceCents,
  onlyAvailable
} = {}) {
  requireSummaries(summaries);
  const fromTime = dateBound(from, "From date", false);
  const toTime = dateBound(to, "To date", true);
  const toIsDateOnly = typeof to === "string" && to.length === 10;
  if (maxPriceCents !== undefined &&
      (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)) {
    throw new DomainError("Maximum price must be a non-negative whole number of cents.", "VALIDATION");
  }

  const query = q === undefined ? undefined : String(q).toLocaleLowerCase();
  const targetCity = city === undefined ? undefined : String(city).toLocaleLowerCase();

  return summaries.filter((summary) => {
    if (query !== undefined) {
      const title = String(summary.title ?? "").toLocaleLowerCase();
      const venue = String(summary.venue ?? "").toLocaleLowerCase();
      if (!title.includes(query) && !venue.includes(query)) {
        return false;
      }
    }

    if (targetCity !== undefined &&
        String(summary.city ?? "").toLocaleLowerCase() !== targetCity) {
      return false;
    }

    if (fromTime !== undefined || toTime !== undefined) {
      requireIsoDate(summary.date, "Event date");
      const eventTime = Date.parse(summary.date);
      if (fromTime !== undefined && eventTime < fromTime) {
        return false;
      }
      if (toTime !== undefined &&
          (toIsDateOnly ? eventTime >= toTime : eventTime > toTime)) {
        return false;
      }
    }

    if (maxPriceCents !== undefined) {
      const price = cheapestPrice(summary);
      if (price === undefined || price > maxPriceCents) {
        return false;
      }
    }

    if (onlyAvailable && seatsAvailable(summary) === 0) {
      return false;
    }
    return true;
  });
}

export function sortEvents(summaries, sortBy) {
  requireSummaries(summaries);
  if (!["date", "price", "availability"].includes(sortBy)) {
    throw new DomainError(`Unknown event sort option: ${sortBy}.`, "VALIDATION");
  }

  return mergeSort(summaries, (left, right) => {
    let result = 0;

    if (sortBy === "date") {
      requireIsoDate(left.date, "Event date");
      requireIsoDate(right.date, "Event date");
      result = left.date.slice(0, 10).localeCompare(right.date.slice(0, 10));
    } else if (sortBy === "price") {
      const leftPrice = cheapestPrice(left);
      const rightPrice = cheapestPrice(right);
      if (leftPrice === undefined && rightPrice !== undefined) return 1;
      if (leftPrice !== undefined && rightPrice === undefined) return -1;
      if (leftPrice !== undefined && rightPrice !== undefined) {
        result = leftPrice - rightPrice;
      }
    } else {
      result = seatsAvailable(right) - seatsAvailable(left);
    }

    return result || compareTitleAndId(left, right);
  });
}

export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
