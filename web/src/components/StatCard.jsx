export function StatCard({ status }) {
  if (!status) return null;

  const isWeekend = status.is_weekend || status.is_rest_day;
  const isOpen = Boolean(status.is_any_window_open || status.lesson_1?.is_open || status.lesson_2?.is_open);

  let text = "Hozir dars oynasi yopiq (16:00 - 18:00)";
  let badgeType = "closed";

  if (isWeekend) {
    text = "Bugun dam olish kuni";
    badgeType = "weekend";
  } else if (isOpen) {
    text = "Dars oynasi ochiq: 18:00 - 16:00 (22 soat)";
    badgeType = "open";
  }

  return (
    <div class={`stat-card stat-${badgeType}`}>
      <div class="stat-indicator-dot" />
      <span class="stat-text">{text}</span>
    </div>
  );
}
