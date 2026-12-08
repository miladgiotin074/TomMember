import { Controller, Get, HttpException, HttpStatus } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { healthStatus, type HealthReport } from "@tommember/shared";
import { HealthService } from "./health.service.js";

@ApiTags("health")
@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get("health")
  @ApiOperation({ summary: "Backend, PostgreSQL, and Redis health" })
  @ApiOkResponse({ description: "All required dependencies are reachable" })
  async getHealth(): Promise<HealthReport> {
    const report = await this.health.report();
    if (report.status !== healthStatus.ok) {
      throw new HttpException(report, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }
}
