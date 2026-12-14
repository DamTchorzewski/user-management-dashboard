import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { loadEnv } from "../config/env.js";
import { connectionString, createDatabase, DATABASE, type Database } from "./database.js";

/** One pool for the whole API. It connects on the first query, so tests without a database still start. */
@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      useFactory: (): Database => {
        const env = loadEnv();
        return createDatabase(connectionString(env.DATABASE_URL, env.DATABASE_PASSWORD_FILE));
      },
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.$client.end();
  }
}
