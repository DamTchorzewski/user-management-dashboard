import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { type HealthResponse } from "@umd/schemas";
import { sql } from "drizzle-orm";
import { SkipThrottle } from "@nestjs/throttler";
import { ZodSerializerDto } from "nestjs-zod";
import { Public } from "../auth/decorators.js";
import { appVersion } from "../config/version.js";
import { DATABASE, type Database } from "../db/database.js";
import { HealthResponseDto } from "./health.dto.js";

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  private readonly startedAt = Date.now();

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOkResponse({ type: HealthResponseDto })
  @ZodSerializerDto(HealthResponseDto)
  async check(): Promise<HealthResponse> {
    return {
      status: (await this.databaseAnswers()) ? "ok" : "degraded",
      version: appVersion,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
    };
  }

  private async databaseAnswers(): Promise<boolean> {
    try {
      await this.db.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  }
}
