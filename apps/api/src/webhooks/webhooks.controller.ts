import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  createWebhookSchema,
  updateWebhookSchema,
  type Webhook,
  type WebhookDelivery,
  webhookDeliveryListSchema,
  webhookDeliverySchema,
  webhookListSchema,
  webhookSchema,
  type WebhookSecret,
  webhookSecretSchema,
} from "@umd/schemas";
import { createZodDto, ZodSerializerDto } from "nestjs-zod";
import { type AuthContext } from "../auth/auth-context.js";
import { CurrentAuth, RequirePermissions } from "../auth/decorators.js";
import { WebhooksService } from "./webhooks.service.js";

class WebhookDto extends createZodDto(webhookSchema) {}
class WebhookListDto extends createZodDto(webhookListSchema) {}
class CreateWebhookDto extends createZodDto(createWebhookSchema) {}
class UpdateWebhookDto extends createZodDto(updateWebhookSchema) {}
class WebhookSecretDto extends createZodDto(webhookSecretSchema) {}
class WebhookDeliveryDto extends createZodDto(webhookDeliverySchema) {}
class WebhookDeliveryListDto extends createZodDto(webhookDeliveryListSchema) {}

@ApiTags("webhooks")
@ApiBearerAuth()
@RequirePermissions("webhooks:manage")
@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get()
  @ApiOkResponse({ type: WebhookListDto })
  @ZodSerializerDto(WebhookListDto)
  list(): Promise<Webhook[]> {
    return this.webhooks.list();
  }

  @Post()
  @ApiCreatedResponse({ type: WebhookSecretDto, description: "The signing secret is shown once." })
  @ZodSerializerDto(WebhookSecretDto)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateWebhookDto): Promise<WebhookSecret> {
    return this.webhooks.create(auth.user.id, body);
  }

  @Patch(":id")
  @ApiOkResponse({ type: WebhookDto })
  @ZodSerializerDto(WebhookDto)
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateWebhookDto): Promise<Webhook> {
    return this.webhooks.update(id, body);
  }

  @Post(":id/rotate-secret")
  @ApiCreatedResponse({
    type: WebhookSecretDto,
    description: "The old secret stops working at once.",
  })
  @ZodSerializerDto(WebhookSecretDto)
  rotateSecret(@Param("id", ParseUUIDPipe) id: string): Promise<WebhookSecret> {
    return this.webhooks.rotateSecret(id);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiNoContentResponse()
  async remove(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    await this.webhooks.remove(id);
  }

  @Get(":id/deliveries")
  @ApiOkResponse({
    type: WebhookDeliveryListDto,
    description: "The last 100 deliveries, newest first.",
  })
  @ZodSerializerDto(WebhookDeliveryListDto)
  deliveries(@Param("id", ParseUUIDPipe) id: string): Promise<WebhookDelivery[]> {
    return this.webhooks.deliveries(id);
  }

  @Post(":id/test")
  @ApiCreatedResponse({ type: WebhookDeliveryDto, description: "A `ping` event, sent now." })
  @ZodSerializerDto(WebhookDeliveryDto)
  test(@Param("id", ParseUUIDPipe) id: string): Promise<WebhookDelivery> {
    return this.webhooks.test(id);
  }

  @Post(":id/deliveries/:deliveryId/redeliver")
  @ApiCreatedResponse({
    type: WebhookDeliveryDto,
    description: "The same payload as a new delivery, sent now.",
  })
  @ZodSerializerDto(WebhookDeliveryDto)
  redeliver(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("deliveryId", ParseUUIDPipe) deliveryId: string,
  ): Promise<WebhookDelivery> {
    return this.webhooks.redeliver(id, deliveryId);
  }
}
