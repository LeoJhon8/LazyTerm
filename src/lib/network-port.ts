export const NETWORK_PORT_RANGE = { min: 1, max: 65535, step: 1 } as const;

export function isNetworkPort(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value)
    && value >= NETWORK_PORT_RANGE.min && value <= NETWORK_PORT_RANGE.max;
}
