import { SupraServiceError, type SupraOperationType } from "./types.ts";

export const ORDER_FINAL_AMOUNT = 34_900;
export const ORDER_FINAL_CURRENCY = "USD";
export const ORDER_INITIAL_CURRENCY = "COP";

export function selectOperationType(operationTypes: SupraOperationType[]): SupraOperationType {
  if (operationTypes.length === 0) {
    throw new SupraServiceError("Quoting is temporarily unavailable.");
  }

  // Supra confirmed any returned type is valid; stable selection keeps this portal deterministic.
  return [...operationTypes].sort((left, right) =>
    left.id.localeCompare(right.id, undefined, { numeric: true }),
  )[0];
}
