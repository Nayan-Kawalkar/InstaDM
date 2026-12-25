// Shared by Claude's tools.
/** A problem Claude should be told about in plain words. */
export class ToolError extends Error {}

export const S = { type: "string" };
export const B = { type: "boolean" };
export const IDS = { type: "array", items: S };
export const account = { ...S, description: "Brand name, username or ID, from list_accounts" };
export const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
export const READ = { readOnlyHint: true, openWorldHint: true };
export const WRITE = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };
