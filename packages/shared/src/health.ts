export const healthStatus = {
  ok: "ok",
  degraded: "degraded",
  down: "down",
} as const;

export type HealthStatus = (typeof healthStatus)[keyof typeof healthStatus];

export const dependencyState = {
  up: "up",
  down: "down",
} as const;

export type DependencyState = (typeof dependencyState)[keyof typeof dependencyState];

export interface DependencyProbe {
  readonly name: string;
  readonly required: boolean;
  probe(): Promise<void>;
}

export interface DependencyHealth {
  readonly name: string;
  readonly state: DependencyState;
  readonly latencyMs: number;
}

export interface HealthReport {
  readonly service: string;
  readonly status: HealthStatus;
  readonly checkedAt: string;
  readonly dependencies: readonly DependencyHealth[];
}

interface ProbeOutcome extends DependencyHealth {
  readonly required: boolean;
}

export async function collectHealth(
  service: string,
  probes: readonly DependencyProbe[],
): Promise<HealthReport> {
  const outcomes: ProbeOutcome[] = await Promise.all(
    probes.map(async (probe) => {
      const started = Date.now();
      try {
        await probe.probe();
        return {
          name: probe.name,
          state: dependencyState.up,
          latencyMs: Date.now() - started,
          required: probe.required,
        };
      } catch {
        return {
          name: probe.name,
          state: dependencyState.down,
          latencyMs: Date.now() - started,
          required: probe.required,
        };
      }
    }),
  );

  const requiredDown = outcomes.some(
    (outcome) => outcome.required && outcome.state === dependencyState.down,
  );
  const optionalDown = outcomes.some(
    (outcome) => !outcome.required && outcome.state === dependencyState.down,
  );
  let status: HealthStatus = healthStatus.ok;
  if (requiredDown) {
    status = healthStatus.down;
  } else if (optionalDown) {
    status = healthStatus.degraded;
  }

  return {
    service,
    status,
    checkedAt: new Date().toISOString(),
    dependencies: outcomes.map((outcome) => ({
      name: outcome.name,
      state: outcome.state,
      latencyMs: outcome.latencyMs,
    })),
  };
}

export function healthHttpStatus(report: HealthReport): 200 | 503 {
  return report.status === healthStatus.ok ? 200 : 503;
}
