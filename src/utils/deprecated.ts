/**
 * Hidden commands still run. The notice goes to stderr so --json stays clean.
 */
export function warnDeprecated(from: string, to: string): void {
  process.stderr.write(`${from} is deprecated. Use ${to}.\n`);
}
