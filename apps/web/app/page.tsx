import ReferralForm from "../src/components/ReferralForm";
import { loadPublicConfig } from "../src/public-config";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,32}$/;

export default async function HomePage({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const token = typeof params.ref === "string" ? params.ref : undefined;

  if (!token || !TOKEN_PATTERN.test(token)) {
    return (
      <main className="referral-shell">
        <section className="referral-card">
          <p className="eyebrow">Referral intake</p>
          <h1>Invalid referral link</h1>
          <p>Please check the link and try again.</p>
        </section>
      </main>
    );
  }

  const publicConfig = await loadPublicConfig();

  return <ReferralForm referralToken={token} publicConfig={publicConfig} />;
}
