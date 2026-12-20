import { useLayoutEffect, useRef } from 'react';

/** A place in the page for an element that is rendered once (with a portal) and moved between places without its
 * contents starting over, such as the character cards and the ship controls. Only one slot per host at a time. */
export default function CardSlot({ host }: { host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el && host.parentNode !== el) el.appendChild(host); });
  return <div ref={ref} className="space-y-2" />;
}
