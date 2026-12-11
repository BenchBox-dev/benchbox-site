export const ORIGIN_NOT_RECORDED = "Origin not recorded";

const SUBMISSION_ORIGINS: Record<string, string> = {
  "maintainer-run": "Submitted by maintainer",
  "community-submission": "Community submission",
  "vendor-supplied": "Vendor submission",
};

export function originLabel(producer: string | null | undefined, trustLabel: string | null | undefined): string {
  if (producer === "ci") return "Produced by CI";
  if (producer === "manual") return SUBMISSION_ORIGINS[trustLabel ?? ""] ?? ORIGIN_NOT_RECORDED;
  return ORIGIN_NOT_RECORDED;
}
