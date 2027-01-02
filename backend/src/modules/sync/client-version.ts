import { BadRequestException } from "@nestjs/common";
import { MIN_SUPPORTED_CLIENT_VERSION, SUPPORTED_PAYLOAD_VERSIONS } from "@app/shared";

const VERSION = /^\d+(\.\d+)*$/;

/** Compares dot-separated numbers, so 2026.9.1 is older than 2026.11.1. */
export function isSupportedClientVersion(version: string, minimum: string = MIN_SUPPORTED_CLIENT_VERSION) {
  if (!VERSION.test(version)) return false;
  const actual = version.split(".").map(Number);
  const required = minimum.split(".").map(Number);
  for (let index = 0; index < Math.max(actual.length, required.length); index += 1) {
    const difference = (actual[index] ?? 0) - (required[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

/** Refuses the request before anything is touched, so the device keeps its proposals. */
export function assertSupportedClient(clientVersion: string) {
  if (isSupportedClientVersion(clientVersion)) return;
  throw new BadRequestException({
    code: "UNSUPPORTED_CLIENT_VERSION",
    message: "This app version is no longer supported. Update it; pending local changes are kept.",
    receivedClientVersion: clientVersion,
    minSupportedClientVersion: MIN_SUPPORTED_CLIENT_VERSION,
    supportedPayloadVersions: SUPPORTED_PAYLOAD_VERSIONS,
    recoveryAction: "refresh_and_recover",
  });
}
