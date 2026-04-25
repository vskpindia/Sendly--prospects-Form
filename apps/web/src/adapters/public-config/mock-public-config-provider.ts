import type { PublicConfig, PublicConfigProvider } from "./public-config-provider";
import { mockPublicConfig } from "../../fixtures/mock-adapter-fixtures";

export class MockPublicConfigProvider implements PublicConfigProvider {
  async getPublicConfig(): Promise<PublicConfig> {
    return mockPublicConfig;
  }
}
