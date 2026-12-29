/**
 * An error from a host-administration operation, with the HTTP status to report. Free of panel
 * imports, because the privileged Admin Mode helper loads it too.
 */
export class HostOpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
