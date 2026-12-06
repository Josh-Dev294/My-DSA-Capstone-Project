import { DomainError } from "../domain/errors.js";

export function createMockPaymentGateway() {
  const refunds = new Map();
  return Object.freeze({
    async charge({ decline = false } = {}) {
      if (typeof decline !== "boolean") {
        throw new DomainError("Payment decline setting must be a boolean.", "VALIDATION");
      }
      return { success: !decline };
    },
    async refund({ reference, amountCents } = {}) {
      if (typeof reference !== "string" || reference.trim().length === 0 ||
          !Number.isSafeInteger(amountCents) || amountCents < 0) {
        throw new DomainError("Refund requires a reference and whole-cent amount.", "VALIDATION");
      }
      if (refunds.has(reference)) {
        return { success: true, amountCents: refunds.get(reference) };
      }
      refunds.set(reference, amountCents);
      return { success: true, amountCents };
    }
  });
}
