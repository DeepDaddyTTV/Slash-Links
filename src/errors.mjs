// The message of a UserError is safe to show to visitors. Any other error is a server fault.
export class UserError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export class ConfigError extends Error {}
