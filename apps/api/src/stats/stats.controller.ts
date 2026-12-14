import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { type StatsOverview, statsOverviewSchema } from "@umd/schemas";
import { createZodDto, ZodSerializerDto } from "nestjs-zod";
import { RequirePermissions } from "../auth/decorators.js";
import { StatsService } from "./stats.service.js";

class StatsOverviewDto extends createZodDto(statsOverviewSchema) {}

@ApiTags("stats")
@ApiBearerAuth()
@Controller("stats")
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get("overview")
  @RequirePermissions("audit:read")
  @ApiOkResponse({ type: StatsOverviewDto })
  @ZodSerializerDto(StatsOverviewDto)
  overview(): Promise<StatsOverview> {
    return this.stats.overview();
  }
}
