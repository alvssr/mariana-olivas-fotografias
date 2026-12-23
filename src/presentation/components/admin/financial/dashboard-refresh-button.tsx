"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons";
import { Button } from "../../ui/button";
import { AdminIcon } from "../shell/admin-icon";

export function DashboardRefreshButton() {
  return (
    <Button variant="secondary" size="sm" className="min-h-11" onClick={() => window.location.reload()}>
      <AdminIcon icon={faArrowsRotate} />
      Atualizar página
    </Button>
  );
}
