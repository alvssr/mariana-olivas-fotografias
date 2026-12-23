"use client";

import { config, type IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

config.autoAddCss = false;

/** Renders a decorative icon next to an accessible label. */
export function AdminIcon({ icon, className }: { icon: IconDefinition; className?: string }) {
  return <FontAwesomeIcon aria-hidden="true" icon={icon} className={className} />;
}
