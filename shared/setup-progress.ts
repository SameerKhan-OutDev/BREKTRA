export const linkedInSteps = ["workspace", "app", "product", "callback", "credentials", "authorize", "finish"] as const;
export const linkedInStatuses = ["active", "skipped", "completed"] as const;
export const searchStatuses = ["started", "local", "existing", "complete"] as const;
type Progress = {
  linkedin: { status: typeof linkedInStatuses[number]; step: typeof linkedInSteps[number]; admin?: boolean };
  search: typeof searchStatuses[number];
};
export type SetupGuide = keyof Progress;
export type GuideProgress<T extends SetupGuide> = Progress[T];
