import type { DemoStoreState } from "./demo-api";
import type { PlatformAnnouncement } from "./platform-a6-data";
import type { PlatformUserRecord } from "./platform-admin-data";
import type { PlatformAdminAuditEvent } from "./platform-a4-data";
import { timestampInRange } from "./platform-usage";

export function resolveAnnouncementTargetUsers(
  state: DemoStoreState,
  announcement: PlatformAnnouncement
): PlatformUserRecord[] {
  const users = state.platformAdmin.users.filter(
    (user) => user.accountType === "Platform User"
  );
  if (announcement.audienceType === "all_platform_users") return users;
  if (announcement.audienceType === "selected_users") {
    return users.filter((user) =>
      announcement.targetUserIds.includes(user.id)
    );
  }
  if (announcement.audienceType === "selected_workspaces") {
    return users.filter((user) =>
      announcement.targetWorkspaceIds.includes(user.workspaceId)
    );
  }
  if (announcement.audienceType === "subscription_plan") {
    return announcement.targetPlan
      ? users.filter(
          (user) => user.subscriptionPlan === announcement.targetPlan
        )
      : [];
  }
  return [];
}

export function getAnnouncementAudienceUsers(
  state: DemoStoreState,
  announcement: PlatformAnnouncement
): PlatformUserRecord[] {
  if (
    ["published", "scheduled"].includes(announcement.status) &&
    announcement.resolvedTargetUserIds !== null
  ) {
    const ids = new Set(announcement.resolvedTargetUserIds);
    return state.platformAdmin.users.filter((user) => ids.has(user.id));
  }
  return resolveAnnouncementTargetUsers(state, announcement);
}

export interface AnnouncementNotificationStats {
  created: number;
  read: number;
  unread: number;
}

export function getAnnouncementNotifications(
  state: DemoStoreState,
  announcementId: string
) {
  return state.platformAdmin.users.flatMap((user) =>
    user.notifications
      .filter((notification) => notification.announcementId === announcementId)
      .map((notification) => ({ user, notification }))
  );
}

export function getAnnouncementReadStats(
  state: DemoStoreState,
  announcement: PlatformAnnouncement
): AnnouncementNotificationStats {
  const notifications = getAnnouncementNotifications(state, announcement.id);
  const read = notifications.filter((entry) => entry.notification.read).length;
  return {
    created: notifications.length,
    read,
    unread: notifications.length - read,
  };
}

export interface AnnouncementSummary {
  total: number;
  published: number;
  draft: number;
  scheduled: number;
  archived: number;
  totalTargetedUsers: number;
  inAppNotificationsCreated: number;
  readNotifications: number;
  unreadNotifications: number;
  /** Email delivery is simulated only; no failure tracking exists. */
  failedDeliveries: number | null;
}

export function computeAnnouncementSummary(
  state: DemoStoreState,
  range: { from: Date; to: Date }
): AnnouncementSummary {
  const announcements = state.platformAdmin.announcements.filter(
    (announcement) =>
      timestampInRange(announcement.createdAt, range.from, range.to)
  );
  const notifications = announcements.flatMap((announcement) =>
    getAnnouncementNotifications(state, announcement.id)
  );
  const read = notifications.filter((entry) => entry.notification.read).length;
  return {
    total: announcements.length,
    published: announcements.filter(
      (announcement) => announcement.status === "published"
    ).length,
    draft: announcements.filter(
      (announcement) => announcement.status === "draft"
    ).length,
    scheduled: announcements.filter(
      (announcement) => announcement.status === "scheduled"
    ).length,
    archived: announcements.filter(
      (announcement) => announcement.status === "archived"
    ).length,
    totalTargetedUsers: announcements.reduce(
      (sum, announcement) =>
        sum + getAnnouncementAudienceUsers(state, announcement).length,
      0
    ),
    inAppNotificationsCreated: notifications.length,
    readNotifications: read,
    unreadNotifications: notifications.length - read,
    failedDeliveries: null,
  };
}

export function getAnnouncementAuditEntries(
  state: DemoStoreState,
  announcementId: string
): PlatformAdminAuditEvent[] {
  return state.platformAdmin.auditLog
    .filter(
      (entry) =>
        (entry.kind === "announcement" || entry.kind === "notification") &&
        entry.targetId === announcementId
    )
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}
