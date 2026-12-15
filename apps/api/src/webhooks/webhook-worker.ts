import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { loadEnv } from "../config/env.js";
import { AccessTokensService } from "../tokens/access-tokens.service.js";
import { WebhooksService } from "./webhooks.service.js";

const POLL_MS = 5_000;
const PRUNE_MS = 60 * 60_000;

/** Sends due webhook deliveries every 5 seconds and prunes old logs every hour. Off in tests (they call it). */
@Injectable()
export class WebhookWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("WebhookWorker");
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(
    private readonly webhooks: WebhooksService,
    private readonly tokens: AccessTokensService,
  ) {}

  onModuleInit(): void {
    if (loadEnv().NODE_ENV === "test") return;
    this.timers.push(setInterval(() => void this.tick(), POLL_MS).unref());
    this.timers.push(setInterval(() => void this.prune(), PRUNE_MS).unref());
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while ((await this.webhooks.processDue()) > 0) {
        // Keep going while there is a backlog.
      }
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
    } finally {
      this.running = false;
    }
  }

  async prune(): Promise<void> {
    try {
      await this.webhooks.prune();
      await this.tokens.pruneUses();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
    }
  }
}
