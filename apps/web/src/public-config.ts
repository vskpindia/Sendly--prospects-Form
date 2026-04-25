import { createAppContainer } from "./lib/container";

export async function loadPublicConfig() {
  const { publicConfigProvider } = createAppContainer();
  return publicConfigProvider.getPublicConfig();
}
