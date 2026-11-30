import { DomainError } from "../domain/errors.js";

export function createMockPaymentGateway() {
  return Object.freeze({
    async charge({ decline = false } = {}) {
      if (typeof decline !== "boolean") {
        throw new DomainError("Payment decline setting must be a boolean.", "VALIDATION");
      }
      return { success: !decline };
    }
  });
}
