export interface PublicConfig {
  companyName: string;
  formIntro: string;
}

export interface PublicConfigProvider {
  getPublicConfig(): Promise<PublicConfig>;
}
