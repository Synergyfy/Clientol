import {
  getSourceOperationalStatus,
  type PlatformDataSourceRecord,
  type PlatformSourceActivityEvent,
  type PlatformSourceOperationalStatus,
} from "./platform-a4-data";

export interface SourceSummary {
  total: number;
  operational: number;
  degraded: number;
  unavailable: number;
  notConnected: number;
  simulated: number;
  disabled: number;
  recordsRetrieved: number;
  failedRequests: number;
  requestCount: number;
}

export function computeSourceSummary(
  sources: PlatformDataSourceRecord[]
): SourceSummary {
  const counts: Record<PlatformSourceOperationalStatus, number> = {
    operational: 0,
    degraded: 0,
    unavailable: 0,
    not_connected: 0,
    simulated: 0,
    disabled: 0,
  };
  let recordsRetrieved = 0;
  let failedRequests = 0;
  let requestCount = 0;
  sources.forEach((source) => {
    counts[getSourceOperationalStatus(source)] += 1;
    recordsRetrieved += source.recordsRetrieved;
    failedRequests += source.failedRequests;
    requestCount += source.requestCount;
  });
  return {
    total: sources.length,
    operational: counts.operational,
    degraded: counts.degraded,
    unavailable: counts.unavailable,
    notConnected: counts.not_connected,
    simulated: counts.simulated,
    disabled: counts.disabled,
    recordsRetrieved,
    failedRequests,
    requestCount,
  };
}

export function getSourceActivity(
  source: PlatformDataSourceRecord
): PlatformSourceActivityEvent[] {
  return source.activity
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function sourceLastRetrieval(
  source: PlatformDataSourceRecord
): string | null {
  return source.lastSuccessAt;
}
