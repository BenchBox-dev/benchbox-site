export const SPEC_SEQUENCE = "spec-sequence";
export const SPEC_SEQUENCE_LABEL = "(spec sequence)";
export const SEQUENCE_URL_KEY = "sequence";

export type PowerSequence = typeof SPEC_SEQUENCE | null;

export function parsePowerSequence(raw: string | null | undefined): PowerSequence {
  return raw === SPEC_SEQUENCE ? SPEC_SEQUENCE : null;
}

export function isSpecSequenceCohortKey(key: string): boolean {
  return key.endsWith(`/${SPEC_SEQUENCE}`) || key.endsWith(`-${SPEC_SEQUENCE}`);
}

export function withSpecSequenceLabel(label: string): string {
  return label.endsWith(SPEC_SEQUENCE_LABEL) ? label : `${label} ${SPEC_SEQUENCE_LABEL}`;
}
