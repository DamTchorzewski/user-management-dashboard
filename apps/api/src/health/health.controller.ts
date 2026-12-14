import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { type HealthResponse } from "@umd/schemas";
import { ZodSerializerDto } from "nestjs-zod";
import { appVersion } from "../config/version.js";
import { HealthResponseDto } from "./health.dto.js";

@ApiTags("health")
@Controller("health")
export class HealthController {
  private readonly startedAt = Date.now();

  @Get()
  @ApiOkResponse({ type: HealthResponseDto })
  @ZodSerializerDto(HealthResponseDto)
  check(): HealthResponse {
    return {
      status: "ok",
      version: appVersion,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
    };
  }
}
