import { healthStatus, serviceName } from "@tommember/shared";
import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    service: serviceName.miniApp,
    status: healthStatus.ok,
    checkedAt: new Date().toISOString(),
    dependencies: [],
  });
}
