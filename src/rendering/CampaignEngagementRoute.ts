const SVG_NS = "http://www.w3.org/2000/svg";

/** Player-visible approach and destination in canonical campaign map offset keys. */
export interface CampaignEngagementRoute {
  readonly originHexKey: string;
  readonly targetHexKey: string;
}

interface HexCenter {
  readonly cx: number;
  readonly cy: number;
}

function makePath(className: string, path: string): SVGPathElement {
  const element = document.createElementNS(SVG_NS, "path");
  element.setAttribute("class", className);
  element.setAttribute("d", path);
  element.setAttribute("vector-effect", "non-scaling-stroke");
  return element;
}

/** Projects a visual arrow between existing map centers without modifying map geometry. */
export function buildCampaignEngagementRoute(
  route: CampaignEngagementRoute,
  origin: HexCenter,
  target: HexCenter
): SVGGElement | null {
  const dx = target.cx - origin.cx;
  const dy = target.cy - origin.cy;
  if (!Number.isFinite(Math.hypot(dx, dy)) || (dx === 0 && dy === 0)) return null;

  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("class", "campaign-engagement-route");
  group.setAttribute("aria-hidden", "true");
  group.setAttribute("pointer-events", "none");
  group.dataset.originHex = route.originHexKey;
  group.dataset.targetHex = route.targetHexKey;

  // Leave the unit portraits exposed at both ends of the approach.
  const at = (progress: number, lateral: number = 0): string =>
    `${origin.cx + dx * progress - dy * lateral} ${origin.cy + dy * progress + dx * lateral}`;
  const shaft = `M ${at(0.26)} L ${at(0.82)}`;
  const tip = `M ${at(0.66, 0.11)} L ${at(0.82)} L ${at(0.66, -0.11)}`;
  const track = makePath("campaign-engagement-route__track", `${shaft} ${tip}`);
  const arrow = makePath("campaign-engagement-route__arrow", `${shaft} ${tip}`);
  const pulse = makePath("campaign-engagement-route__pulse", shaft);
  pulse.setAttribute("pathLength", "100");
  group.append(track, arrow, pulse);
  return group;
}
