// Work in the shopper's local calendar, not in fixed 24-hour increments.
// Local setDate/setHours keep the cutoff at 3 a.m. across DST transitions.
const formatDeliveryDay = new Intl.DateTimeFormat('en-US', {
  weekday: 'long', month: 'short', day: 'numeric',
});

export function getDeliveryEstimate(now) {
  const cutoff = new Date(now);
  cutoff.setHours(3, 0, 0, 0);
  const nextProcessingDay = now.getTime() >= cutoff.getTime();
  if (nextProcessingDay) cutoff.setDate(cutoff.getDate() + 1);

  const first = new Date(cutoff);
  first.setHours(12, 0, 0, 0);
  first.setDate(first.getDate() + 4);
  const last = new Date(first);
  last.setDate(last.getDate() + 3);

  const totalMinutes = Math.ceil((cutoff.getTime() - now.getTime()) / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const countdown = [
    hours > 0 && `${hours} ${hours === 1 ? 'hour' : 'hours'}`,
    minutes > 0 && `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
  ].filter(Boolean).join(' and ');
  return { range: `${formatDeliveryDay.format(first)} – ${formatDeliveryDay.format(last)}`, countdown };
}
